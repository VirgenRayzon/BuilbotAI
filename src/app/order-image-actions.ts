'use server';

import { z } from 'zod';
import { getOrderActor } from '@/lib/server/order-auth';
import type { Order, OrderItem } from '@/lib/types';
import {
  isPlaceholderOrMissingImage,
  getEcommerceFallbackImage,
} from '@/lib/order-image-resolver';
import { inventoryItemPath, inventoryCategorySlug } from '@/lib/inventory-paths';
import { PRODUCT_ID_PATTERN } from '@/lib/product-identity';

const resolveOrderImagesSchema = z.object({
  idToken: z.string().min(1),
  orderIds: z.array(z.string().min(1).max(128)).max(20),
});

export interface ResolveOrderImagesResult {
  success: boolean;
  images: Record<string, string>;
  error?: string;
}

/**
 * Bounds concurrent promises to a max concurrency limit.
 */
async function mapConcurrent<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let currentIndex = 0;

  async function worker() {
    while (currentIndex < items.length) {
      const idx = currentIndex++;
      results[idx] = await fn(items[idx]);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

/**
 * Server action to resolve authentic product images for displayed orders
 * without scanning or loading the entire inventory catalog.
 * Accepts at most 20 order IDs. Verifies ownership / staff authorization.
 * Keys returned: `${orderId}:${itemIndex}`.
 */
export async function resolveOrderImages(
  rawInput: z.infer<typeof resolveOrderImagesSchema>
): Promise<ResolveOrderImagesResult> {
  const parsed = resolveOrderImagesSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      images: {},
      error: 'Invalid order image request: must provide at most 20 order IDs.',
    };
  }

  const { idToken, orderIds } = parsed.data;
  if (orderIds.length === 0) {
    return { success: true, images: {} };
  }

  try {
    const { firestore, decoded, isStaff } = await getOrderActor(idToken);

    // 1. Fetch requested orders and enforce ownership
    const orderSnaps = await Promise.all(
      orderIds.map((id) => firestore.collection('orders').doc(id).get())
    );

    const validOrders: Array<{ orderId: string; order: Order }> = [];

    for (let i = 0; i < orderSnaps.length; i++) {
      const snap = orderSnaps[i];
      if (!snap.exists) continue;
      const orderData = snap.data() as Order;
      // Staff can inspect any order; customer can only inspect their own active orders
      if (!isStaff && (orderData.userId !== decoded.uid || orderData.isArchived)) {
        continue;
      }
      validOrders.push({ orderId: snap.id, order: orderData });
    }

    // 2. Scan items in valid orders, identify missing images
    const images: Record<string, string> = {};

    interface NeededLookup {
      key: string;
      orderId: string;
      itemIndex: number;
      item: OrderItem;
      orderItems: OrderItem[];
    }

    const lookups: NeededLookup[] = [];

    for (const { orderId, order } of validOrders) {
      const items = Array.isArray(order.items) ? order.items : [];
      for (let idx = 0; idx < items.length; idx++) {
        const item = items[idx];
        const key = `${orderId}:${idx}`;

        // If snapshot has valid image, use it directly
        if (!isPlaceholderOrMissingImage(item.imageUrl)) {
          images[key] = item.imageUrl!;
          continue;
        }

        lookups.push({
          key,
          orderId,
          itemIndex: idx,
          item,
          orderItems: items,
        });
      }
    }

    if (lookups.length === 0) {
      return { success: true, images };
    }

    // 3. Resolve missing product images with deduplicated lookups bounded to concurrency 10
    const resolvedProductCache = new Map<string, string | null>();

    async function resolveSingleProductImage(item: OrderItem): Promise<string | null> {
      const category = (item.category || '').trim().toLowerCase();

      // Check productId mapping first (e.g. PRD-000123)
      if (item.productId && PRODUCT_ID_PATTERN.test(item.productId)) {
        const cacheKey = `prd:${item.productId}`;
        if (resolvedProductCache.has(cacheKey)) return resolvedProductCache.get(cacheKey)!;

        try {
          const mappingSnap = await firestore.doc(`productIds/${item.productId}`).get();
          if (mappingSnap.exists) {
            const path = mappingSnap.get('path');
            if (typeof path === 'string' && path.startsWith('inventory/')) {
              const partSnap = await firestore.doc(path).get();
              if (partSnap.exists) {
                const img = partSnap.get('imageUrl') || (partSnap.get('images')?.[0] as string | undefined);
                if (img && !isPlaceholderOrMissingImage(img)) {
                  resolvedProductCache.set(cacheKey, img);
                  return img;
                }
              }
            }
          }
        } catch {
          /* continue to fallback */
        }
        resolvedProductCache.set(cacheKey, null);
      }

      // Check direct category + item.id
      if (item.id && category && !item.id.includes('/') && !item.id.startsWith('custom-rig-')) {
        const cacheKey = `id:${category}:${item.id}`;
        if (resolvedProductCache.has(cacheKey)) return resolvedProductCache.get(cacheKey)!;

        try {
          const catSlug = inventoryCategorySlug(category);
          const partSnap = await firestore.doc(inventoryItemPath(catSlug, item.id)).get();
          if (partSnap.exists) {
            const img = partSnap.get('imageUrl') || (partSnap.get('images')?.[0] as string | undefined);
            if (img && !isPlaceholderOrMissingImage(img)) {
              resolvedProductCache.set(cacheKey, img);
              return img;
            }
          }
        } catch {
          /* continue to fallback */
        }
        resolvedProductCache.set(cacheKey, null);
      }

      // Exact name fallback within category (bounded to limit 2 to ensure unambiguous match)
      if (item.name && category) {
        const cacheKey = `name:${category}:${item.name.trim().toLowerCase()}`;
        if (resolvedProductCache.has(cacheKey)) return resolvedProductCache.get(cacheKey)!;

        try {
          const catSlug = inventoryCategorySlug(category);
          const querySnap = await firestore
            .collection(`inventory/${catSlug}/items`)
            .where('name', '==', item.name.trim())
            .limit(2)
            .get();

          if (querySnap.size === 1) {
            const docSnap = querySnap.docs[0];
            const img = docSnap.get('imageUrl') || (docSnap.get('images')?.[0] as string | undefined);
            if (img && !isPlaceholderOrMissingImage(img)) {
              resolvedProductCache.set(cacheKey, img);
              return img;
            }
          }
        } catch {
          /* continue to fallback */
        }
        resolvedProductCache.set(cacheKey, null);
      }

      return null;
    }

    // Execute lookups with bounded concurrency of 10
    await mapConcurrent(lookups, 10, async (lookup) => {
      const { key, item, orderItems } = lookup;
      const category = (item.category || '').toLowerCase();

      // Check if item is integrated GPU: shares image with order's CPU
      const isIntegratedGpu =
        item.id === 'included-integrated-gpu' ||
        (category === 'gpu' &&
          (item.price === 0 ||
            item.name.toLowerCase().includes('integrated') ||
            item.name.toLowerCase().includes('uhd graphics') ||
            item.name.toLowerCase().includes('radeon graphics')));

      if (isIntegratedGpu) {
        const cpuItem = orderItems.find(
          (i) => (i.category || '').toLowerCase() === 'cpu' && i !== item
        );
        if (cpuItem) {
          if (!isPlaceholderOrMissingImage(cpuItem.imageUrl)) {
            images[key] = cpuItem.imageUrl!;
            return;
          }
          const cpuResolved = await resolveSingleProductImage(cpuItem);
          if (cpuResolved) {
            images[key] = cpuResolved;
            return;
          }
        }
      }

      const resolved = await resolveSingleProductImage(item);
      if (resolved) {
        images[key] = resolved;
      } else {
        images[key] = getEcommerceFallbackImage(item.category);
      }
    });

    return { success: true, images };
  } catch (error) {
    console.error('Failed to resolve order item images:', error);
    return {
      success: false,
      images: {},
      error: error instanceof Error ? error.message : 'Unable to resolve order images.',
    };
  }
}


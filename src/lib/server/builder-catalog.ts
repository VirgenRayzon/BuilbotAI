import { getAdminFirestore } from '@/firebase/server-init';
import type { Part } from '@/lib/types';
import { INVENTORY_CATEGORY_SLUGS, inventoryItemsPath } from '@/lib/inventory-paths';

let catalogCache: Part[] | null = null;
let catalogCacheTime = 0;
let currentGeneration = 0;
let inFlightPromise: Promise<Part[]> | null = null;
const CATALOG_CACHE_TTL = 10 * 60 * 1000;

function serializeDate(value: unknown): string | undefined {
  if (!value) return undefined;
  if (typeof value === 'object' && 'toDate' in value && typeof (value as { toDate?: () => unknown }).toDate === 'function') {
    const date: unknown = (value as { toDate: () => unknown }).toDate();
    return date instanceof Date ? date.toISOString() : undefined;
  }
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string' || typeof value === 'number') return new Date(value).toISOString();
  return undefined;
}

/**
 * Fetches the unified builder catalog with in-flight request deduplication and generation guard.
 * Simultaneous cold requests share a single fetch. An invalidation incrementing currentGeneration
 * prevents an in-flight fetch from overwriting the cache with pre-invalidation data.
 */
export async function getBuilderCatalog(): Promise<Part[]> {
  const now = Date.now();
  const hasGalleryShape = catalogCache?.every((part) => Array.isArray(part.images));
  const hasIdentityShape = catalogCache?.every(
    (part) =>
      Object.hasOwn(part, 'productId') && Object.hasOwn(part, 'sku') && Object.hasOwn(part, 'qrToken')
  );

  if (catalogCache && hasGalleryShape && hasIdentityShape && now - catalogCacheTime < CATALOG_CACHE_TTL) {
    return catalogCache;
  }

  if (inFlightPromise) {
    return inFlightPromise;
  }

  const fetchGeneration = currentGeneration;

  inFlightPromise = (async () => {
    try {
      const db = getAdminFirestore();
      const snapshots = await Promise.all(
        INVENTORY_CATEGORY_SLUGS.map((slug) =>
          db.collection(inventoryItemsPath(slug)).where('isArchived', '==', false).get()
        )
      );

      const fetchedParts: Part[] = [];
      snapshots
        .flatMap((snapshot) => snapshot.docs)
        .forEach((document) => {
          const data = document.data();
          fetchedParts.push({
            id: document.id,
            productId: typeof data.productId === 'string' ? data.productId : undefined,
            sku: typeof data.sku === 'string' ? data.sku : undefined,
            qrToken: typeof data.qrToken === 'string' ? data.qrToken : undefined,
            name: data.name || '',
            category: data.category as Part['category'],
            brand: data.brand || '',
            price: Number(data.price) || 0,
            usdSrp: data.usdSrp ? Number(data.usdSrp) : undefined,
            stock: Number(data.stock) || 0,
            imageUrl: data.imageUrl || '',
            images: Array.isArray(data.images)
              ? data.images.filter((image): image is string => typeof image === 'string' && image.length > 0)
              : [],
            specifications: data.specifications || {},
            wattage: data.wattage !== undefined ? Number(data.wattage) : undefined,
            performanceTier: data.performanceTier !== undefined ? Number(data.performanceTier) : undefined,
            performanceScore: data.performanceScore !== undefined ? Number(data.performanceScore) : undefined,
            socket: data.socket || undefined,
            ramType: data.ramType || undefined,
            dimensions: data.dimensions || undefined,
            description: data.description || undefined,
            packageType: data.packageType || undefined,
            createdAt: serializeDate(data.createdAt),
            isArchived: data.isArchived || false,
          });
        });

      // Generation guard: only commit to cache if no invalidation happened during the fetch!
      if (fetchGeneration === currentGeneration) {
        catalogCache = fetchedParts;
        catalogCacheTime = Date.now();
      }
      return fetchedParts;
    } finally {
      if (fetchGeneration === currentGeneration) {
        inFlightPromise = null;
      }
    }
  })();

  return inFlightPromise;
}

export function clearBuilderCatalogCache() {
  currentGeneration += 1;
  catalogCache = null;
  catalogCacheTime = 0;
  inFlightPromise = null;
}

export function getBuilderCatalogCacheInfo() {
  return {
    cached: Boolean(catalogCache),
    generation: currentGeneration,
    ageMs: catalogCacheTime ? Date.now() - catalogCacheTime : null,
    inFlight: Boolean(inFlightPromise),
  };
}

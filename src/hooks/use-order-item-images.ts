'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import type { Order, OrderItem } from '@/lib/types';
import {
  isPlaceholderOrMissingImage,
  getEcommerceFallbackImage,
} from '@/lib/order-image-resolver';
import { resolveOrderImages } from '@/app/order-image-actions';
import { useAuth } from '@/firebase';

// Session cache to prevent redundant fetches across tab changes or re-renders
const sessionImageCache = new Map<string, string>();

export function clearOrderImageCache() {
  sessionImageCache.clear();
}

export function useOrderItemImages(
  orders: Order[],
  explicitIdToken?: string | null
) {
  const auth = useAuth();
  const [images, setImages] = useState<Record<string, string>>(() => {
    // Initial hydration from snapshot images and session cache
    const initial: Record<string, string> = {};
    for (const order of orders.slice(0, 20)) {
      if (!order?.items) continue;
      order.items.forEach((item, idx) => {
        const key = `${order.id}:${idx}`;
        if (!isPlaceholderOrMissingImage(item.imageUrl)) {
          initial[key] = item.imageUrl!;
        } else if (sessionImageCache.has(key)) {
          initial[key] = sessionImageCache.get(key)!;
        }
      }
      );
    }
    return initial;
  });

  const [loading, setLoading] = useState(false);
  const activeRequestRef = useRef<number>(0);

  // Clear cache on sign-out
  useEffect(() => {
    if (!auth) return;
    const unsubscribe = auth.onAuthStateChanged((user) => {
      if (!user) {
        clearOrderImageCache();
        setImages({});
      }
    });
    return () => unsubscribe();
  }, [auth]);

  useEffect(() => {
    const displayedOrders = orders.slice(0, 20);
    if (displayedOrders.length === 0) {
      return;
    }

    // 1. Immediately populate from snapshots and existing session cache
    const nextImages: Record<string, string> = {};
    const ordersNeedingResolution = new Set<string>();

    for (const order of displayedOrders) {
      if (!order?.items) continue;
      order.items.forEach((item, idx) => {
        const key = `${order.id}:${idx}`;
        if (!isPlaceholderOrMissingImage(item.imageUrl)) {
          nextImages[key] = item.imageUrl!;
          sessionImageCache.set(key, item.imageUrl!);
        } else if (sessionImageCache.has(key)) {
          nextImages[key] = sessionImageCache.get(key)!;
        } else {
          ordersNeedingResolution.add(order.id);
        }
      });
    }

    setImages((prev) => ({ ...prev, ...nextImages }));

    if (ordersNeedingResolution.size === 0) {
      return;
    }

    // 2. Resolve missing images via server action
    const requestId = ++activeRequestRef.current;
    setLoading(true);

    async function fetchMissingImages() {
      try {
        let token = explicitIdToken;
        if (!token && auth?.currentUser) {
          token = await auth.currentUser.getIdToken();
        }

        if (!token) {
          setLoading(false);
          return;
        }

        const res = await resolveOrderImages({
          idToken: token,
          orderIds: Array.from(ordersNeedingResolution),
        });

        // Discard if a newer request has started
        if (activeRequestRef.current !== requestId) return;

        if (res.success && res.images) {
          for (const [key, url] of Object.entries(res.images)) {
            sessionImageCache.set(key, url);
          }
          setImages((prev) => ({ ...prev, ...res.images }));
        }
      } catch (err) {
        console.warn('Failed to resolve missing order item images:', err);
      } finally {
        if (activeRequestRef.current === requestId) {
          setLoading(false);
        }
      }
    }

    fetchMissingImages();
  }, [orders, explicitIdToken, auth]);

  const getImage = useCallback(
    (orderId: string, itemIndex: number, item?: OrderItem | null): string => {
      const key = `${orderId}:${itemIndex}`;
      if (images[key]) return images[key];
      if (sessionImageCache.has(key)) return sessionImageCache.get(key)!;
      if (item?.imageUrl && !isPlaceholderOrMissingImage(item.imageUrl)) {
        return item.imageUrl;
      }
      return getEcommerceFallbackImage(item?.category);
    },
    [images]
  );

  return {
    images,
    loading,
    getImage,
  };
}


import * as admin from 'firebase-admin';
import { getAdminFirestore } from '@/firebase/server-init';
import { getOrderActor } from '@/lib/server/order-auth';
import type { Order, OrderFulfillmentStage } from '@/lib/types';
import type { OrderQueueStage } from '@/lib/order-query-fields';

export interface OrderCountsResult {
  asOf: string;
  pendingOrdersCount: number;
  completedOrdersCount: number;
  cancelledOrdersCount: number;
  stageCounts: {
    orderPlaced: number;
    assembling: number;
    outForDelivery: number;
    delivered: number;
    cancelled: number;
  };
  totalActive: number;
  totalArchived: number;
  expiredOnlineHoldsCount: number;
}

export interface OrderCursor {
  orderId: string;
  createdAtSeconds?: number;
  createdAtNanos?: number;
  createdAtIso?: string;
}

export interface ListOrderPageOptions {
  idToken: string;
  filter?: {
    isArchived?: boolean;
    stage?: 'all' | OrderFulfillmentStage | 'cancelled';
  };
  cursor?: OrderCursor | null;
  pageSize?: number;
}

export interface ListOrderPageResult {
  orders: Order[];
  nextCursor: OrderCursor | null;
  hasMore: boolean;
}

export function serializeFirestoreData<T>(data: T): T {
  if (data === null || data === undefined) return data;
  if (typeof data === 'object') {
    if ('toDate' in data && typeof (data as any).toDate === 'function') {
      const d = (data as any).toDate() as Date;
      return {
        seconds: Math.floor(d.getTime() / 1000),
        nanoseconds: (d.getTime() % 1000) * 1_000_000,
      } as unknown as T;
    }
    if (Array.isArray(data)) {
      return data.map((item) => serializeFirestoreData(item)) as unknown as T;
    }
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data)) {
      result[key] = serializeFirestoreData(value);
    }
    return result as T;
  }
  return data;
}

/**
 * Computes exact operational totals independently of loaded UI order pages
 * using server-side Firestore aggregation counts over indexed normalized fields.
 */
export async function getOrderCounts(idToken: string): Promise<OrderCountsResult> {
  const actor = await getOrderActor(idToken);
  if (!actor.isStaff) {
    throw new Error('Unauthorized: Staff access required to view order metrics.');
  }

  const firestore = getAdminFirestore();
  const ordersRef = firestore.collection('orders');
  const nowIso = new Date().toISOString();

  const [
    orderPlacedSnap,
    assemblingSnap,
    outForDeliverySnap,
    deliveredSnap,
    cancelledSnap,
    totalActiveSnap,
    totalArchivedSnap,
    expiredHoldsSnap,
  ] = await Promise.all([
    ordersRef.where('isArchived', '==', false).where('queueStage', '==', 'order_placed').count().get(),
    ordersRef.where('isArchived', '==', false).where('queueStage', '==', 'assembling_testing').count().get(),
    ordersRef.where('isArchived', '==', false).where('queueStage', '==', 'out_for_delivery').count().get(),
    ordersRef.where('isArchived', '==', false).where('queueStage', '==', 'delivered').count().get(),
    ordersRef.where('isArchived', '==', false).where('queueStage', '==', 'cancelled').count().get(),
    ordersRef.where('isArchived', '==', false).count().get(),
    ordersRef.where('isArchived', '==', true).count().get(),
    ordersRef.where('isArchived', '==', false).where('holdExpiresAt', '<=', nowIso).count().get(),
  ]);

  const orderPlaced = orderPlacedSnap.data().count;
  const assembling = assemblingSnap.data().count;
  const outForDelivery = outForDeliverySnap.data().count;
  const delivered = deliveredSnap.data().count;
  const cancelled = cancelledSnap.data().count;

  return {
    asOf: new Date().toISOString(),
    pendingOrdersCount: orderPlaced,
    completedOrdersCount: delivered,
    cancelledOrdersCount: cancelled,
    stageCounts: {
      orderPlaced,
      assembling,
      outForDelivery,
      delivered,
      cancelled,
    },
    totalActive: totalActiveSnap.data().count,
    totalArchived: totalArchivedSnap.data().count,
    expiredOnlineHoldsCount: expiredHoldsSnap.data().count,
  };
}

/**
 * Fetches a bounded cursor-paginated page of orders matching the given filter.
 * Indexed by (isArchived, queueStage, createdAt DESC, __name__ DESC).
 */
export async function listOrderPage(options: ListOrderPageOptions): Promise<ListOrderPageResult> {
  const actor = await getOrderActor(options.idToken);
  if (!actor.isStaff) {
    throw new Error('Unauthorized: Staff access required to list orders.');
  }

  const firestore = getAdminFirestore();
  const isArchived = Boolean(options.filter?.isArchived);
  const stage = options.filter?.stage;
  const pageSize = Math.min(Math.max(1, options.pageSize || 50), 100);

  let queryRef: admin.firestore.Query = firestore.collection('orders').where('isArchived', '==', isArchived);

  if (stage && stage !== 'all') {
    queryRef = queryRef.where('queueStage', '==', stage);
  }

  queryRef = queryRef
    .orderBy('createdAt', 'desc')
    .orderBy(admin.firestore.FieldPath.documentId(), 'desc')
    .limit(pageSize + 1);

  if (options.cursor?.orderId) {
    const cursorDoc = await firestore.collection('orders').doc(options.cursor.orderId).get();
    if (cursorDoc.exists) {
      queryRef = queryRef.startAfter(cursorDoc);
    }
  }

  const snapshot = await queryRef.get();
  const hasMore = snapshot.docs.length > pageSize;
  const pageDocs = hasMore ? snapshot.docs.slice(0, pageSize) : snapshot.docs;

  const orders: Order[] = pageDocs.map((docSnap) => {
    const raw = docSnap.data() as Order;
    const serialized = serializeFirestoreData(raw);
    return {
      ...serialized,
      id: docSnap.id,
    };
  });

  let nextCursor: OrderCursor | null = null;
  if (pageDocs.length > 0) {
    const lastDoc = pageDocs[pageDocs.length - 1];
    const lastData = lastDoc.data();
    const rawCreated = lastData?.createdAt;
    let seconds = 0;
    let nanos = 0;
    if (rawCreated?.seconds) {
      seconds = rawCreated.seconds;
      nanos = rawCreated.nanoseconds || 0;
    } else if (rawCreated?.toDate) {
      const d = rawCreated.toDate();
      seconds = Math.floor(d.getTime() / 1000);
      nanos = (d.getTime() % 1000) * 1_000_000;
    } else if (rawCreated) {
      const d = new Date(rawCreated);
      if (!isNaN(d.getTime())) {
        seconds = Math.floor(d.getTime() / 1000);
        nanos = (d.getTime() % 1000) * 1_000_000;
      }
    }
    nextCursor = {
      orderId: lastDoc.id,
      createdAtSeconds: seconds,
      createdAtNanos: nanos,
      createdAtIso: new Date(seconds * 1000).toISOString(),
    };
  }

  return {
    orders,
    nextCursor: hasMore ? nextCursor : null,
    hasMore,
  };
}

/**
 * Dedicated staff query for business analytics and multi-sheet exports.
 * Loads up to maxLimit historical orders without tying UI pagination limits to reports.
 */
export async function fetchAllOrdersForStaff(idToken: string, maxLimit: number = 2000): Promise<Order[]> {
  const actor = await getOrderActor(idToken);
  if (!actor.isStaff) {
    throw new Error('Unauthorized: Staff access required.');
  }
  const firestore = getAdminFirestore();
  const snap = await firestore
    .collection('orders')
    .orderBy('createdAt', 'desc')
    .limit(maxLimit)
    .get();

  return snap.docs.map((docSnap) => ({
    ...serializeFirestoreData(docSnap.data() as Order),
    id: docSnap.id,
  }));
}


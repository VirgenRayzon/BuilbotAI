import type { Order, OrderFulfillmentStage } from '@/lib/types';
import {
  getOrderCreatedDate,
  isOrderPendingWithNoProgression,
  ORDER_EXPIRATION_DURATION_MS,
} from '@/lib/order-expiration';
import { getOrderFulfillmentStage } from '@/lib/order-workflow';

export type OrderQueueStage = OrderFulfillmentStage | 'cancelled';

export interface OrderQueryFields {
  holdExpiresAt: string | null;
  queueStage: OrderQueueStage;
  isArchived: boolean;
  querySchemaVersion: 1;
}

/**
 * Derives normalized, indexed database query fields from final order state.
 *
 * Rules:
 * 1. `holdExpiresAt` is non-null ONLY while an order is an unpaid online hold.
 *    The deadline is strictly original createdAt + 1 hour. It is NEVER extended
 *    by status edits, retried payments, or updates.
 * 2. When an order is paid, confirmed, cancelled, converted to COD, or advanced,
 *    `holdExpiresAt` becomes null immediately.
 * 3. `queueStage` classifies the operational stage, including a 'cancelled' bucket.
 * 4. `isArchived` is materialized as a strict boolean.
 * 5. `querySchemaVersion: 1` identifies documents normalized under this schema.
 */
export function deriveOrderQueryFields(order: Partial<Order>): OrderQueryFields {
  const isArchived = Boolean(order.isArchived);
  const status = (order.status || '').toLowerCase();

  // 1. Queue stage
  let queueStage: OrderQueueStage;
  if (status === 'cancelled') {
    queueStage = 'cancelled';
  } else {
    queueStage = getOrderFulfillmentStage(order as Pick<Order, 'status' | 'fulfillmentStage'>);
  }

  // 2. Hold expiration
  let holdExpiresAt: string | null = null;
  if (!isArchived && isOrderPendingWithNoProgression(order)) {
    const createdDate = getOrderCreatedDate(order.createdAt);
    if (createdDate) {
      holdExpiresAt = new Date(createdDate.getTime() + ORDER_EXPIRATION_DURATION_MS).toISOString();
    }
  }

  return {
    holdExpiresAt,
    queueStage,
    isArchived,
    querySchemaVersion: 1,
  };
}


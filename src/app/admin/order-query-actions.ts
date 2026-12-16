'use server';

import { z } from 'zod';
import { listAdminOrdersPage, serializeFirestoreData } from '@/lib/server/admin-order-queries';
import {
  getOrderCounts,
  listOrderPage,
  fetchAllOrdersForStaff,
  type OrderCountsResult,
  type ListOrderPageResult,
  type OrderCursor,
} from '@/lib/server/order-queries';
import type { Order } from '@/lib/types';

export async function fetchAdminOrdersPageAction(input: {
  idToken: string;
  options: unknown;
}) {
  const result = await listAdminOrdersPage(input.idToken, input.options);
  return serializeFirestoreData(result);
}

const orderCountsSchema = z.object({
  idToken: z.string().min(1, 'Staff ID token is required'),
});

const listOrderPageSchema = z.object({
  idToken: z.string().min(1, 'Staff ID token is required'),
  filter: z
    .object({
      isArchived: z.boolean().optional(),
      stage: z
        .enum([
          'all',
          'order_placed',
          'assembling_testing',
          'out_for_delivery',
          'delivered',
          'cancelled',
        ])
        .optional(),
    })
    .optional(),
  cursor: z
    .object({
      orderId: z.string(),
      createdAtSeconds: z.number().optional(),
      createdAtNanos: z.number().optional(),
      createdAtIso: z.string().optional(),
    })
    .nullable()
    .optional(),
  pageSize: z.number().int().min(1).max(100).optional(),
});

export async function fetchOrderCountsAction(input: {
  idToken: string;
}): Promise<{ success: boolean; data?: OrderCountsResult; error?: string }> {
  try {
    const parsed = orderCountsSchema.parse(input);
    const data = await getOrderCounts(parsed.idToken);
    return { success: true, data };
  } catch (error) {
    console.error('[OrderQueries] Failed to fetch order counts:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to fetch operational counts.',
    };
  }
}

export async function fetchOrderPageAction(input: {
  idToken: string;
  filter?: {
    isArchived?: boolean;
    stage?: 'all' | 'order_placed' | 'assembling_testing' | 'out_for_delivery' | 'delivered' | 'cancelled';
  };
  cursor?: OrderCursor | null;
  pageSize?: number;
}): Promise<{ success: boolean; data?: ListOrderPageResult; error?: string }> {
  try {
    const parsed = listOrderPageSchema.parse(input);
    const data = await listOrderPage(parsed);
    return { success: true, data };
  } catch (error) {
    console.error('[OrderQueries] Failed to fetch order page:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to fetch order page.',
    };
  }
}

export async function fetchAllOrdersForStaffAction(input: {
  idToken: string;
  maxLimit?: number;
}): Promise<{ success: boolean; data?: Order[]; error?: string }> {
  try {
    const parsed = orderCountsSchema.parse(input);
    const data = await fetchAllOrdersForStaff(parsed.idToken, input.maxLimit);
    return { success: true, data };
  } catch (error) {
    console.error('[OrderQueries] Failed to fetch staff orders for export/analytics:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to fetch staff orders.',
    };
  }
}

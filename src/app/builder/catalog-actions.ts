"use server";

import { z } from 'zod';
import {
  getBuilderCatalogPage,
  resolveBuilderPartsByIds,
  type BuilderPageQueryOptions,
  type BuilderPageResult,
} from '@/lib/server/builder-catalog-pages';
import type { Part } from '@/lib/types';

const builderPageQuerySchema = z.object({
  category: z.string().optional(),
  brands: z.array(z.string()).optional(),
  searchQuery: z.string().optional(),
  hideIncompatible: z.boolean().optional(),
  build: z.any().optional(),
  sortBy: z.enum(['Date Added', 'Name', 'Price']).optional(),
  sortDirection: z.enum(['asc', 'desc']).optional(),
  cursor: z.string().nullable().optional(),
  pageSize: z.number().int().min(1).max(100).optional(),
});

export async function fetchBuilderCatalogPageAction(
  options: BuilderPageQueryOptions
): Promise<{ success: boolean; data?: BuilderPageResult; error?: string }> {
  try {
    const parsed = builderPageQuerySchema.parse(options);
    const data = await getBuilderCatalogPage(parsed);
    return { success: true, data };
  } catch (error) {
    console.error('[BuilderCatalog] Failed to fetch catalog page:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to fetch catalog page.',
    };
  }
}

export async function resolveBuilderPartsAction(
  partIds: string[]
): Promise<{ success: boolean; data?: Part[]; error?: string }> {
  try {
    const parsed = z.array(z.string()).max(50).parse(partIds);
    const data = await resolveBuilderPartsByIds(parsed);
    return { success: true, data };
  } catch (error) {
    console.error('[BuilderCatalog] Failed to resolve parts by ids:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to resolve parts.',
    };
  }
}


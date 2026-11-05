import type { Part, Build, ComponentData } from '@/lib/types';
import { getBuilderCatalog } from './builder-catalog';
import { checkCompatibility } from '@/lib/compatibility';

export type BuilderBuildInput = Record<string, ComponentData | ComponentData[] | null> | Build;

function toCompatibilityBuild(build: BuilderBuildInput): Record<string, ComponentData | ComponentData[] | null> {
  const record: Record<string, ComponentData | ComponentData[] | null> = {};
  for (const [key, value] of Object.entries(build)) {
    if (key === 'summary' || key === 'estimatedWattage') continue;
    record[key] = value as ComponentData | ComponentData[] | null;
    if (key === 'cpu') record['CPU'] = value as ComponentData | null;
    if (key === 'motherboard') record['Motherboard'] = value as ComponentData | null;
    if (key === 'ram') record['RAM'] = value as ComponentData | ComponentData[] | null;
    if (key === 'storage') record['Storage'] = value as ComponentData | ComponentData[] | null;
    if (key === 'psu') record['PSU'] = value as ComponentData | null;
    if (key === 'case') record['Case'] = value as ComponentData | null;
    if (key === 'cooler') record['Cooler'] = value as ComponentData | null;
    if (key === 'gpu') record['GPU'] = value as ComponentData | null;
  }
  return record;
}

export interface CompactBuilderCard {
  id: string;
  productId?: string;
  sku?: string;
  name: string;
  category: Part['category'];
  brand: string;
  price: number;
  usdSrp?: number;
  stock: number;
  imageUrl: string;
  specifications: Record<string, unknown>;
  wattage?: number;
  performanceTier?: number;
  performanceScore?: number;
  socket?: string;
  ramType?: string;
  packageType?: string;
  isArchived?: boolean;
}

export interface BuilderPageQueryOptions {
  category?: string;
  brands?: string[];
  searchQuery?: string;
  hideIncompatible?: boolean;
  build?: BuilderBuildInput | null;
  sortBy?: 'Date Added' | 'Name' | 'Price';
  sortDirection?: 'asc' | 'desc';
  cursor?: string | null;
  pageSize?: number;
}

export interface BuilderPageResult {
  parts: CompactBuilderCard[];
  nextCursor: string | null;
  hasMore: boolean;
  totalFilteredCount: number;
  availableBrands: string[];
}

export function toCompactBuilderCard(part: Part): CompactBuilderCard {
  return {
    id: part.id,
    productId: part.productId,
    sku: part.sku,
    name: part.name,
    category: part.category,
    brand: part.brand || '',
    price: part.price,
    usdSrp: part.usdSrp,
    stock: part.stock,
    imageUrl: part.imageUrl,
    specifications: part.specifications || {},
    wattage: part.wattage,
    performanceTier: part.performanceTier,
    performanceScore: part.performanceScore,
    socket: part.socket,
    ramType: part.ramType,
    packageType: part.packageType,
    isArchived: part.isArchived,
  };
}

/**
 * Serves bounded, indexed builder catalog pages without loading the entire catalog into client bundles.
 */
export async function getBuilderCatalogPage(
  options: BuilderPageQueryOptions = {}
): Promise<BuilderPageResult> {
  const catalog = await getBuilderCatalog();
  const pageSize = Math.min(Math.max(1, options.pageSize || 24), 100);
  const searchLower = (options.searchQuery || '').trim().toLowerCase();
  const selectedCategory = options.category && options.category !== 'All' ? options.category.toLowerCase() : null;
  const selectedBrands = options.brands && options.brands.length > 0 ? new Set(options.brands) : null;
  const sortBy = options.sortBy || 'Date Added';
  const sortDirection = options.sortDirection || 'desc';

  // 1. Available brands matching category and search filter
  const brandsSet = new Set<string>();
  for (const part of catalog) {
    if (part.isArchived) continue;
    if (selectedCategory && part.category.toLowerCase() !== selectedCategory) continue;
    if (searchLower) {
      const match =
        part.name.toLowerCase().includes(searchLower) ||
        (part.brand && part.brand.toLowerCase().includes(searchLower)) ||
        part.category.toLowerCase().includes(searchLower);
      if (!match) continue;
    }
    if (part.brand) brandsSet.add(part.brand);
  }
  const availableBrands = Array.from(brandsSet).sort();
  const compatBuild = options.build ? toCompatibilityBuild(options.build) : null;

  // 2. Filter parts
  const filtered = catalog.filter((part) => {
    if (part.isArchived) return false;
    if (selectedCategory && part.category.toLowerCase() !== selectedCategory) return false;
    if (selectedBrands && (!part.brand || !selectedBrands.has(part.brand))) return false;
    if (searchLower) {
      const match =
        part.name.toLowerCase().includes(searchLower) ||
        (part.brand && part.brand.toLowerCase().includes(searchLower)) ||
        part.category.toLowerCase().includes(searchLower);
      if (!match) return false;
    }
    if (options.hideIncompatible && compatBuild) {
      const comp = checkCompatibility(part, compatBuild);
      if (!comp.compatible) return false;
    }
    return true;
  });

  // 3. Sort parts
  filtered.sort((a, b) => {
    // 3A. In-stock priority
    const aInStock = (a.stock || 0) > 0;
    const bInStock = (b.stock || 0) > 0;
    if (aInStock !== bInStock) return aInStock ? -1 : 1;

    // 3B. Compatibility priority (if build is present)
    if (compatBuild) {
      const compA = checkCompatibility(a, compatBuild).compatible;
      const compB = checkCompatibility(b, compatBuild).compatible;
      if (compA !== compB) return compA ? -1 : 1;
    }

    // 3C. Custom sort
    let compare = 0;
    if (sortBy === 'Name') {
      compare = (a.name || '').localeCompare(b.name || '');
    } else if (sortBy === 'Price') {
      compare = (a.price || 0) - (b.price || 0);
    } else {
      const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      compare = dateA - dateB;
    }

    return sortDirection === 'asc' ? compare : -compare;
  });

  const totalFilteredCount = filtered.length;

  // 4. Cursor pagination
  let startIndex = 0;
  if (options.cursor) {
    const cursorIndex = filtered.findIndex((part) => part.id === options.cursor);
    if (cursorIndex !== -1) {
      startIndex = cursorIndex + 1;
    }
  }

  const pageSlice = filtered.slice(startIndex, startIndex + pageSize);
  const hasMore = startIndex + pageSize < filtered.length;
  const nextCursor = hasMore && pageSlice.length > 0 ? pageSlice[pageSlice.length - 1].id : null;

  return {
    parts: pageSlice.map(toCompactBuilderCard),
    nextCursor,
    hasMore,
    totalFilteredCount,
    availableBrands,
  };
}

/**
 * Resolves specific products on-demand outside the visible page (e.g. for saved builds, favorites, or prebuilts).
 */
export async function resolveBuilderPartsByIds(partIds: string[]): Promise<Part[]> {
  if (!partIds || partIds.length === 0) return [];
  const catalog = await getBuilderCatalog();
  const idSet = new Set(partIds);
  return catalog.filter((part) => idSet.has(part.id));
}

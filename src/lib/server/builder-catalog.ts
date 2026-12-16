import { getAdminFirestore } from '@/firebase/server-init';
import type { Part } from '@/lib/types';
import { INVENTORY_CATEGORY_SLUGS, inventoryItemsPath } from '@/lib/inventory-paths';
import { getCatalogMeta } from './catalog-meta-store';
import { createBuilderCatalogReader } from './builder-catalog-reader';

let currentGeneration = 0;
let lastLoadedAt: number | null = null;
let activeInFlightCount = 0;

const defaultBuilderCatalogReader = createBuilderCatalogReader({
  loader: fetchBuilderCatalog,
  readVersion: async () => {
    const meta = await getCatalogMeta();
    return meta.catalogVersion;
  },
});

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

async function fetchBuilderCatalog(): Promise<Part[]> {
  const db = getAdminFirestore();
  const snapshots = await Promise.all(INVENTORY_CATEGORY_SLUGS.map(slug =>
    db.collection(inventoryItemsPath(slug)).where('isArchived', '==', false).get()
  ));
  const fetchedParts: Part[] = [];
  snapshots.flatMap(snapshot => snapshot.docs).forEach(document => {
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
      images: Array.isArray(data.images) ? data.images.filter((image): image is string => typeof image === 'string' && image.length > 0) : [],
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
  return fetchedParts;
}

export async function getBuilderCatalog(): Promise<Part[]> {
  activeInFlightCount += 1;
  try {
    const parts = await defaultBuilderCatalogReader.getBuilderCatalog();
    lastLoadedAt = Date.now();
    return parts;
  } finally {
    activeInFlightCount = Math.max(0, activeInFlightCount - 1);
  }
}

export function clearBuilderCatalogCache() {
  currentGeneration += 1;
  lastLoadedAt = null;
  defaultBuilderCatalogReader.clearBuilderCatalogCache();
}

export function getBuilderCatalogCacheInfo() {
  const cached = defaultBuilderCatalogReader.getCache().getCachedVersion() !== null;
  return {
    cached,
    generation: currentGeneration,
    ageMs: cached && lastLoadedAt !== null ? Date.now() - lastLoadedAt : null,
    inFlight: activeInFlightCount > 0,
  };
}

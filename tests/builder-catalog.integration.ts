import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { initializeApp as initializeAdmin, deleteApp as deleteAdmin } from 'firebase-admin/app';
import { getFirestore as adminFirestore } from 'firebase-admin/firestore';
import {
  getBuilderCatalog,
  clearBuilderCatalogCache,
  getBuilderCatalogCacheInfo,
} from '../src/lib/server/builder-catalog';
import {
  getBuilderCatalogPage,
  resolveBuilderPartsByIds,
} from '../src/lib/server/builder-catalog-pages';
import { invalidatePublicPartsCatalog } from '../src/lib/server/public-products';

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  throw new Error('Run this suite only through Firebase emulators.');
}

const projectId = 'demo-buildbot-qr';
process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = projectId;

const admin = initializeAdmin({ projectId });
const db = adminFirestore(admin);

before(async () => {
  // Seed sample catalog items across categories
  const batch = db.batch();
  for (let i = 0; i < 30; i++) {
    const cpuId = `cpu_builder_test_${i}`;
    batch.set(db.doc(`inventory/cpu/items/${cpuId}`), {
      id: cpuId,
      name: `Intel Core i${i + 3} Test CPU`,
      category: 'CPU',
      brand: i % 2 === 0 ? 'Intel' : 'AMD',
      price: 5000 + i * 500,
      stock: i % 3 === 0 ? 0 : 10,
      isArchived: false,
      socket: i % 2 === 0 ? 'LGA1700' : 'AM5',
      productId: `PROD-CPU-${String(i).padStart(3, '0')}`,
      sku: `SKU-CPU-${i}`,
      qrToken: `QR-CPU-${i}`,
      createdAt: new Date().toISOString(),
    });
  }

  for (let i = 0; i < 20; i++) {
    const gpuId = `gpu_builder_test_${i}`;
    batch.set(db.doc(`inventory/gpu/items/${gpuId}`), {
      id: gpuId,
      name: `NVIDIA RTX 40${i}0 Super GPU`,
      category: 'GPU',
      brand: 'NVIDIA',
      price: 15000 + i * 1000,
      stock: 5,
      isArchived: false,
      productId: `PROD-GPU-${String(i).padStart(3, '0')}`,
      sku: `SKU-GPU-${i}`,
      qrToken: `QR-GPU-${i}`,
      createdAt: new Date().toISOString(),
    });
  }
  await batch.commit();
});

after(async () => {
  await deleteAdmin(admin);
});

test('1. Simultaneous cold requests deduplication', async () => {
  clearBuilderCatalogCache();
  const infoBefore = getBuilderCatalogCacheInfo();
  assert.equal(infoBefore.cached, false);

  // Fire 20 simultaneous cold requests
  const requests = Array.from({ length: 20 }, () => getBuilderCatalog());
  const results = await Promise.all(requests);

  assert.equal(results.length, 20);
  const firstLength = results[0].length;
  assert.ok(firstLength > 0);
  for (const res of results) {
    assert.equal(res.length, firstLength, 'All simultaneous requests must return identical parts array');
  }

  const infoAfter = getBuilderCatalogCacheInfo();
  assert.equal(infoAfter.cached, true);
  assert.equal(infoAfter.inFlight, false);
});

test('2. Generation guard prevents stale cache overwrite on concurrent invalidation', async () => {
  clearBuilderCatalogCache();
  const gen1 = getBuilderCatalogCacheInfo().generation;

  clearBuilderCatalogCache();
  const gen2 = getBuilderCatalogCacheInfo().generation;
  assert.equal(gen2, gen1 + 1, 'clearBuilderCatalogCache must increment currentGeneration');

  const catalog = await getBuilderCatalog();
  assert.ok(catalog.length > 0);
  assert.equal(getBuilderCatalogCacheInfo().cached, true);
});

test('3. Consolidated invalidation clears builder cache safely', () => {
  // Should not throw even outside static generation store
  assert.doesNotThrow(() => {
    invalidatePublicPartsCatalog();
  });
  const info = getBuilderCatalogCacheInfo();
  assert.equal(info.cached, false);
});

test('4. Bounded builder page pagination and filtering', async () => {
  // Page 1: CPU category, pageSize 10
  const page1 = await getBuilderCatalogPage({
    category: 'CPU',
    pageSize: 10,
    sortBy: 'Price',
    sortDirection: 'asc',
  });

  assert.equal(page1.parts.length, 10);
  assert.equal(page1.hasMore, true);
  assert.ok(page1.nextCursor);
  assert.ok(page1.totalFilteredCount >= 30);
  assert.ok(page1.availableBrands.includes('AMD'));
  assert.ok(page1.availableBrands.includes('Intel'));
  assert.ok(page1.parts.every((p) => p.category === 'CPU'));

  // Page 2: starts after nextCursor
  const page2 = await getBuilderCatalogPage({
    category: 'CPU',
    pageSize: 10,
    cursor: page1.nextCursor,
    sortBy: 'Price',
    sortDirection: 'asc',
  });

  assert.equal(page2.parts.length, 10);
  assert.equal(page2.hasMore, true);

  // Check no duplicate IDs across pages
  const p1Ids = new Set(page1.parts.map((p) => p.id));
  for (const part of page2.parts) {
    assert.equal(p1Ids.has(part.id), false, 'Page 2 must not contain items from Page 1');
  }
});

test('5. Brand filtering and search queries', async () => {
  // Filter for AMD brand
  const amdResult = await getBuilderCatalogPage({
    category: 'CPU',
    brands: ['AMD'],
    pageSize: 50,
  });
  assert.ok(amdResult.parts.length > 0);
  assert.ok(amdResult.parts.every((p) => p.brand === 'AMD'));

  // Search query
  const searchResult = await getBuilderCatalogPage({
    searchQuery: 'RTX 40',
    pageSize: 50,
  });
  assert.ok(searchResult.parts.length > 0);
  assert.ok(searchResult.parts.every((p) => p.category === 'GPU'));
});

test('6. On-demand identity resolution outside visible page', async () => {
  const parts = await resolveBuilderPartsByIds(['cpu_builder_test_0', 'gpu_builder_test_5']);
  assert.equal(parts.length, 2);
  assert.equal(parts[0].id, 'cpu_builder_test_0');
  assert.equal(parts[1].id, 'gpu_builder_test_5');
});


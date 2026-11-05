import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { initializeApp as initializeAdmin, deleteApp as deleteAdmin } from 'firebase-admin/app';
import { getFirestore as adminFirestore, Timestamp } from 'firebase-admin/firestore';
import { runExpiredOrdersSweep } from '../src/lib/server/order-expiration-sweep';
import { runOrderQueryFieldsBackfill } from '../execution/backfill_order_query_fields';
import { deriveOrderQueryFields } from '../src/lib/order-query-fields';
import type { Order } from '../src/lib/types';

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  throw new Error('Run this suite only through Firebase emulators.');
}

const projectId = 'demo-buildbot-qr';
process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = projectId;

const admin = initializeAdmin({ projectId });
const db = adminFirestore(admin);

before(async () => {
  // Clear any existing sweepCheckpoints
  try {
    await db.doc('sweepCheckpoints/order_expiration').delete();
  } catch {
    /* ignore */
  }
});

after(async () => {
  await deleteAdmin(admin);
});

test('1. Starvation prevention: 100 pending COD orders do NOT block expired online hold sweep', async () => {
  const batch = db.batch();
  const pastDate = new Date(Date.now() - 2 * 60 * 60 * 1000); // 2 hours ago
  const pastIso = pastDate.toISOString();
  const pastTimestamp = Timestamp.fromDate(pastDate);

  // 100 COD orders with status pending and holdExpiresAt: null
  for (let i = 0; i < 100; i++) {
    const docId = `cod_order_${String(i).padStart(3, '0')}`;
    const orderRef = db.collection('orders').doc(docId);
    const orderData: Partial<Order> = {
      id: docId,
      userId: 'test_user_cod',
      userEmail: 'user_cod@test.com',
      status: 'pending',
      paymentMethod: 'cod',
      paymentStatus: 'pending',
      fulfillmentStage: 'order_placed',
      items: [],
      totalPrice: 1500,
      createdAt: pastTimestamp,
      updatedAt: pastTimestamp,
      isArchived: false,
      holdExpiresAt: null,
      queueStage: 'order_placed',
      querySchemaVersion: 1,
    };
    batch.set(orderRef, orderData);
  }

  // 1 Expired Online Order (sorted after all the COD orders alphabetically: z_expired_online)
  const expiredId = 'z_expired_online_001';
  const expiredRef = db.collection('orders').doc(expiredId);
  const oneHourAgo = new Date(pastDate.getTime() + 60 * 60 * 1000).toISOString();
  const expiredOrderData: Partial<Order> = {
    id: expiredId,
    userId: 'test_user_online',
    userEmail: 'user_online@test.com',
    status: 'pending',
    paymentMethod: 'gcash_simulated',
    paymentStatus: 'pending',
    fulfillmentStage: 'order_placed',
    items: [],
    totalPrice: 2500,
    createdAt: pastTimestamp,
    updatedAt: pastTimestamp,
    isArchived: false,
    holdExpiresAt: oneHourAgo, // Expired hold!
    queueStage: 'order_placed',
    querySchemaVersion: 1,
  };
  batch.set(expiredRef, expiredOrderData);

  await batch.commit();

  // Run sweep with batchSize 50. If it were scanning all pending orders, it would scan 50 COD orders and cancel 0!
  // With indexed holdExpiresAt query, it scans ONLY the 1 expired hold and cancels it in batch 1!
  const result = await runExpiredOrdersSweep('system_cron', 50, 5);

  assert.equal(result.success, true);
  assert.equal(result.cancelledCount, 1, 'Must cancel the 1 expired online order');
  assert.equal(result.scannedCount, 1, 'Must read ONLY the 1 expired online order, ignoring 100 COD orders');

  const checkExpiredSnap = await expiredRef.get();
  assert.equal(checkExpiredSnap.get('status'), 'cancelled');
  assert.equal(checkExpiredSnap.get('holdExpiresAt'), null, 'holdExpiresAt cleared upon cancellation');
  assert.equal(checkExpiredSnap.get('queueStage'), 'cancelled');
});

test('2. Resumable pagination across equal-deadline timestamps', async () => {
  // Clear checkpoint
  await db.doc('sweepCheckpoints/order_expiration').delete();

  const equalExpiry = new Date(Date.now() - 30 * 60 * 1000).toISOString(); // 30 mins ago
  const createdAtTimestamp = Timestamp.fromDate(new Date(Date.now() - 90 * 60 * 1000));

  const batch = db.batch();
  const ids = ['equal_exp_a', 'equal_exp_b', 'equal_exp_c', 'equal_exp_d', 'equal_exp_e'];
  for (const id of ids) {
    batch.set(db.collection('orders').doc(id), {
      id,
      userId: 'test_user_equal',
      userEmail: 'equal@test.com',
      status: 'pending',
      paymentMethod: 'gcash_simulated',
      paymentStatus: 'pending',
      fulfillmentStage: 'order_placed',
      items: [],
      totalPrice: 1000,
      createdAt: createdAtTimestamp,
      updatedAt: createdAtTimestamp,
      isArchived: false,
      holdExpiresAt: equalExpiry,
      queueStage: 'order_placed',
      querySchemaVersion: 1,
    });
  }
  await batch.commit();

  // Run sweep with batchSize 2, maxBatches 1 -> processes first 2 orders and checkpoints
  const run1 = await runExpiredOrdersSweep('system_cron', 2, 1);
  assert.equal(run1.success, true);
  assert.equal(run1.scannedCount, 2);
  assert.equal(run1.cancelledCount, 2);
  assert.equal(run1.hasMore, true);

  const checkpointSnap1 = await db.doc('sweepCheckpoints/order_expiration').get();
  assert.equal(checkpointSnap1.exists, true);
  assert.equal(checkpointSnap1.get('cursorExpiresAt'), equalExpiry);
  assert.equal(checkpointSnap1.get('cursorDocId'), 'equal_exp_b');

  // Run sweep with batchSize 2, maxBatches 2 -> resumes and processes remaining 3 orders
  const run2 = await runExpiredOrdersSweep('system_cron', 2, 2);
  assert.equal(run2.success, true);
  assert.equal(run2.cancelledCount, 3);
  assert.equal(run2.hasMore, false);

  for (const id of ids) {
    const snap = await db.collection('orders').doc(id).get();
    assert.equal(snap.get('status'), 'cancelled');
  }
});

test('3. Worker lease acquisition: concurrent execution is safely skipped', async () => {
  // Pre-acquire lease for worker_other with active expiry
  await db.doc('sweepCheckpoints/order_expiration').set({
    leaseOwner: 'worker_other',
    leaseExpiresAtMs: Date.now() + 60_000,
    updatedAt: Timestamp.now(),
  });

  const run = await runExpiredOrdersSweep('worker_concurrent', 50, 1);
  assert.equal(run.success, true);
  assert.equal(run.scannedCount, 0);
  assert.equal(run.cancelledCount, 0);
  assert.match(run.error || '', /lease currently held/i);

  // Clear lease
  await db.doc('sweepCheckpoints/order_expiration').set({
    leaseOwner: null,
    leaseExpiresAtMs: 0,
    updatedAt: Timestamp.now(),
  });
});

test('4. Poisoned/failing document skip: sweep does not stall forever', async () => {
  const badId = 'poisoned_order_doc';
  await db.doc(`orders/${badId}`).set({
    id: badId,
    userId: 'poison_user',
    status: 'pending',
    paymentMethod: 'gcash_simulated',
    paymentStatus: 'pending',
    holdExpiresAt: new Date(Date.now() - 3600_000).toISOString(),
  });

  // Record badId in failedDocIds
  await db.doc('sweepCheckpoints/order_expiration').set({
    failedDocIds: [badId],
    leaseOwner: null,
    leaseExpiresAtMs: 0,
  });

  const run = await runExpiredOrdersSweep('system_cron', 50, 1);
  assert.equal(run.success, true);
  // It scanned the doc but skipped calling cancellation because it was in failedDocIds
  assert.equal(run.cancelledCount, 0);

  // Clean up
  await db.doc(`orders/${badId}`).delete();
  await db.doc('sweepCheckpoints/order_expiration').delete();
});

test('5. Backfill script idempotence & migration verification', async () => {
  // Create an unmigrated legacy order
  const legacyId = 'legacy_order_unmigrated';
  const legacyDate = new Date(Date.now() - 10 * 60 * 1000); // 10 mins ago
  await db.doc(`orders/${legacyId}`).set({
    id: legacyId,
    userId: 'legacy_user',
    userEmail: 'legacy@test.com',
    status: 'pending',
    paymentMethod: 'maya_simulated',
    paymentStatus: 'pending',
    fulfillmentStage: 'order_placed',
    totalPrice: 3200,
    createdAt: legacyDate.toISOString(),
  });

  const summary = await runOrderQueryFieldsBackfill({ commit: true, batchSize: 50 });
  assert.ok(summary.totalScanned > 0);
  assert.ok(summary.updated > 0);

  const migratedSnap = await db.doc(`orders/${legacyId}`).get();
  assert.equal(migratedSnap.get('querySchemaVersion'), 1);
  assert.equal(migratedSnap.get('queueStage'), 'order_placed');
  assert.equal(migratedSnap.get('isArchived'), false);
  assert.ok(typeof migratedSnap.get('holdExpiresAt') === 'string');

  // Idempotence: running it again updates 0 documents
  const summary2 = await runOrderQueryFieldsBackfill({ commit: true, batchSize: 50 });
  assert.equal(summary2.needsUpdate, 0);
  assert.equal(summary2.updated, 0);
});


import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { initializeApp as initializeAdmin, deleteApp as deleteAdmin } from 'firebase-admin/app';
import { getFirestore as adminFirestore, Timestamp } from 'firebase-admin/firestore';
import { getAuth as adminAuth } from 'firebase-admin/auth';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from 'firebase/auth';
import { getOrderCounts, listOrderPage } from '../src/lib/server/order-queries';
import { deriveOrderQueryFields } from '../src/lib/order-query-fields';
import type { Order, OrderFulfillmentStage } from '../src/lib/types';

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  throw new Error('Run this suite only through Firebase emulators.');
}

const projectId = 'demo-buildbot-qr';
process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = projectId;

const admin = initializeAdmin({ projectId });
const db = adminFirestore(admin);
const authAdmin = adminAuth(admin);

const clientApp = initializeApp({ projectId, apiKey: 'fake-api-key', authDomain: 'localhost' }, 'query-test-client');
const clientAuth = getAuth(clientApp);
connectAuthEmulator(clientAuth, 'http://127.0.0.1:9098', { disableWarnings: true });

let tokenStaff: string;
let tokenCustomer: string;

before(async () => {
  // Setup test users
  const users = [
    {
      uid: 'query_staff_uid',
      email: 'staff@query.test',
      claims: { isManager: true },
      profile: { email: 'staff@query.test', isManager: true, isSuperAdmin: false },
    },
    {
      uid: 'query_cust_uid',
      email: 'customer@query.test',
      claims: {},
      profile: { email: 'customer@query.test', isManager: false, isSuperAdmin: false },
    },
  ];

  for (const u of users) {
    try {
      await authAdmin.deleteUser(u.uid);
    } catch {
      /* ignore */
    }
    await authAdmin.createUser({ uid: u.uid, email: u.email, password: 'password123' });
    if (Object.keys(u.claims).length > 0) {
      await authAdmin.setCustomUserClaims(u.uid, u.claims);
    }
    await db.doc(`users/${u.uid}`).set(u.profile);
  }

  const credStaff = await signInWithEmailAndPassword(clientAuth, 'staff@query.test', 'password123');
  tokenStaff = await credStaff.user.getIdToken(true);

  const credCust = await signInWithEmailAndPassword(clientAuth, 'customer@query.test', 'password123');
  tokenCustomer = await credCust.user.getIdToken(true);
});

after(async () => {
  await deleteApp(clientApp);
  await deleteAdmin(admin);
});

test('1. Unauthorized access is rejected for customer tokens', async () => {
  await assert.rejects(
    async () => {
      await getOrderCounts(tokenCustomer);
    },
    /Unauthorized/i,
    'Non-staff tokens must be rejected from viewing operational counts'
  );

  await assert.rejects(
    async () => {
      await listOrderPage({ idToken: tokenCustomer });
    },
    /Unauthorized/i,
    'Non-staff tokens must be rejected from paginating orders'
  );
});

test('2. Server count aggregations match complete database independent of loaded pages', async () => {
  // Clear any existing test orders for clean count verification
  const existingOrders = await db.collection('orders').get();
  const deleteBatch = db.batch();
  existingOrders.docs.forEach((doc) => deleteBatch.delete(doc.ref));
  await deleteBatch.commit();

  // Populate 120 active orders with mixed stages + 20 archived orders
  // 40 order_placed, 30 assembling_testing, 20 out_for_delivery, 15 delivered, 15 cancelled = 120 total
  const stages: Array<{ stage: OrderFulfillmentStage | 'cancelled'; count: number }> = [
    { stage: 'order_placed', count: 40 },
    { stage: 'assembling_testing', count: 30 },
    { stage: 'out_for_delivery', count: 20 },
    { stage: 'delivered', count: 15 },
    { stage: 'cancelled', count: 15 },
  ];

  const nowMs = Date.now();
  let orderIndex = 0;

  for (const s of stages) {
    const chunkBatch = db.batch();
    for (let i = 0; i < s.count; i++) {
      const id = `order_active_${String(orderIndex++).padStart(3, '0')}`;
      const createdAt = Timestamp.fromDate(new Date(nowMs - orderIndex * 60_000));
      const status = s.stage === 'cancelled' ? 'cancelled' : 'pending';
      const fulfillmentStage = s.stage === 'cancelled' ? 'order_placed' : s.stage;

      const orderData: Partial<Order> = {
        id,
        userId: 'cust_mix',
        userEmail: 'cust_mix@test.com',
        status,
        fulfillmentStage,
        totalPrice: 2000,
        createdAt,
        updatedAt: createdAt,
        isArchived: false,
        queueStage: s.stage,
        holdExpiresAt: null,
        querySchemaVersion: 1,
      };
      chunkBatch.set(db.collection('orders').doc(id), orderData);
    }
    await chunkBatch.commit();
  }

  // Add 20 archived orders
  const archiveBatch = db.batch();
  for (let i = 0; i < 20; i++) {
    const id = `order_archived_${String(i).padStart(3, '0')}`;
    const createdAt = Timestamp.fromDate(new Date(nowMs - (200 + i) * 60_000));
    archiveBatch.set(db.collection('orders').doc(id), {
      id,
      userId: 'cust_archived',
      userEmail: 'archived@test.com',
      status: 'pending',
      fulfillmentStage: 'delivered',
      totalPrice: 1500,
      createdAt,
      updatedAt: createdAt,
      isArchived: true,
      queueStage: 'delivered',
      holdExpiresAt: null,
      querySchemaVersion: 1,
    });
  }
  await archiveBatch.commit();

  // Test getOrderCounts
  const counts = await getOrderCounts(tokenStaff);
  assert.equal(counts.stageCounts.orderPlaced, 40);
  assert.equal(counts.stageCounts.assembling, 30);
  assert.equal(counts.stageCounts.outForDelivery, 20);
  assert.equal(counts.stageCounts.delivered, 15);
  assert.equal(counts.stageCounts.cancelled, 15);
  assert.equal(counts.pendingOrdersCount, 40);
  assert.equal(counts.completedOrdersCount, 15);
  assert.equal(counts.cancelledOrdersCount, 15);
  assert.equal(counts.totalActive, 120);
  assert.equal(counts.totalArchived, 20);
  assert.ok(counts.asOf);
});

test('3. Bounded cursor pagination traverses entire backlog without duplication', async () => {
  // Page 1: pageSize 50
  const page1 = await listOrderPage({
    idToken: tokenStaff,
    filter: { isArchived: false },
    pageSize: 50,
  });
  assert.equal(page1.orders.length, 50);
  assert.equal(page1.hasMore, true);
  assert.ok(page1.nextCursor?.orderId);

  // Page 2: pageSize 50
  const page2 = await listOrderPage({
    idToken: tokenStaff,
    filter: { isArchived: false },
    cursor: page1.nextCursor,
    pageSize: 50,
  });
  assert.equal(page2.orders.length, 50);
  assert.equal(page2.hasMore, true);
  assert.ok(page2.nextCursor?.orderId);

  // Page 3: pageSize 50 (should return remaining 20 orders)
  const page3 = await listOrderPage({
    idToken: tokenStaff,
    filter: { isArchived: false },
    cursor: page2.nextCursor,
    pageSize: 50,
  });
  assert.equal(page3.orders.length, 20);
  assert.equal(page3.hasMore, false);
  assert.equal(page3.nextCursor, null);

  // Verify uniqueness of all 120 orders across the 3 pages
  const allIds = [
    ...page1.orders.map((o) => o.id),
    ...page2.orders.map((o) => o.id),
    ...page3.orders.map((o) => o.id),
  ];
  assert.equal(allIds.length, 120);
  const uniqueIds = new Set(allIds);
  assert.equal(uniqueIds.size, 120, 'No order ID must be duplicated across pages');
});

test('4. Filtered cursor pagination by queueStage', async () => {
  // Filter for assembling_testing (total 30 orders in fixture)
  const p1 = await listOrderPage({
    idToken: tokenStaff,
    filter: { isArchived: false, stage: 'assembling_testing' },
    pageSize: 20,
  });
  assert.equal(p1.orders.length, 20);
  assert.equal(p1.hasMore, true);
  assert.ok(p1.orders.every((o) => o.queueStage === 'assembling_testing'));

  const p2 = await listOrderPage({
    idToken: tokenStaff,
    filter: { isArchived: false, stage: 'assembling_testing' },
    cursor: p1.nextCursor,
    pageSize: 20,
  });
  assert.equal(p2.orders.length, 10);
  assert.equal(p2.hasMore, false);
  assert.ok(p2.orders.every((o) => o.queueStage === 'assembling_testing'));

  const stageIds = [...p1.orders.map((o) => o.id), ...p2.orders.map((o) => o.id)];
  assert.equal(stageIds.length, 30);
  assert.equal(new Set(stageIds).size, 30);
});

test('5. Stale cursor resilience does not throw or hang', async () => {
  const result = await listOrderPage({
    idToken: tokenStaff,
    filter: { isArchived: false },
    cursor: { orderId: 'non_existent_stale_order_id' },
    pageSize: 10,
  });
  assert.equal(result.orders.length, 10);
  assert.ok(result.hasMore);
});


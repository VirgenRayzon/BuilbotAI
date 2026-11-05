import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { initializeApp as initializeAdmin, deleteApp as deleteAdmin } from 'firebase-admin/app';
import { getFirestore as adminFirestore } from 'firebase-admin/firestore';
import { getAuth as adminAuth } from 'firebase-admin/auth';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword } from 'firebase/auth';
import { resolveOrderImages } from '../src/app/order-image-actions';

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  throw new Error('Run this suite only through Firebase emulators.');
}

const projectId = 'demo-buildbot-qr';
process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = projectId;

const admin = initializeAdmin({ projectId });
const db = adminFirestore(admin);
const authAdmin = adminAuth(admin);

const clientApp = initializeApp({ projectId, apiKey: 'fake-api-key', authDomain: 'localhost' }, 'img-test-client');
const clientAuth = getAuth(clientApp);
connectAuthEmulator(clientAuth, 'http://127.0.0.1:9098', { disableWarnings: true });

let tokenCustA: string;
let tokenCustB: string;
let tokenStaff: string;

before(async () => {
  // Setup users
  const users = [
    { uid: 'img_cust_a', email: 'cust-a@img.test', claims: {}, profile: { email: 'cust-a@img.test', isManager: false, isSuperAdmin: false } },
    { uid: 'img_cust_b', email: 'cust-b@img.test', claims: {}, profile: { email: 'cust-b@img.test', isManager: false, isSuperAdmin: false } },
    { uid: 'img_staff', email: 'staff@img.test', claims: { isManager: true }, profile: { email: 'staff@img.test', isManager: true, isSuperAdmin: false } },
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

  const credA = await signInWithEmailAndPassword(clientAuth, 'cust-a@img.test', 'password123');
  tokenCustA = await credA.user.getIdToken(true);

  const credB = await signInWithEmailAndPassword(clientAuth, 'cust-b@img.test', 'password123');
  tokenCustB = await credB.user.getIdToken(true);

  const credStaff = await signInWithEmailAndPassword(clientAuth, 'staff@img.test', 'password123');
  tokenStaff = await credStaff.user.getIdToken(true);

  // Setup catalog parts
  await db.doc('inventory/cpu/items/cpu_img_test').set({
    name: 'Core Master CPU',
    category: 'CPU',
    price: 15000,
    imageUrl: 'https://cdn.example.com/cpu.png',
    productId: 'PRD-888001',
    isArchived: false,
  });
  await db.doc('productIds/PRD-888001').set({
    kind: 'part',
    path: 'inventory/cpu/items/cpu_img_test',
  });

  // Cooler with same doc id to verify category segregation
  await db.doc('inventory/cooler/items/cpu_img_test').set({
    name: 'Cooler Variant',
    category: 'Cooler',
    price: 3000,
    imageUrl: 'https://cdn.example.com/cooler.png',
    productId: 'PRD-888002',
    isArchived: false,
  });

  // Setup order fixtures for Customer A
  // Order 1: Snapshot image already valid
  await db.doc('orders/order_img_1').set({
    id: 'order_img_1',
    userId: 'img_cust_a',
    status: 'order_placed',
    isArchived: false,
    items: [
      {
        id: 'some_id',
        name: 'Item With Snapshot',
        category: 'ram',
        imageUrl: 'https://cdn.example.com/snapshot.png',
        price: 4000,
        quantity: 1,
      },
    ],
  });

  // Order 2: Missing image, has productId PRD-888001
  await db.doc('orders/order_img_2').set({
    id: 'order_img_2',
    userId: 'img_cust_a',
    status: 'order_placed',
    isArchived: false,
    items: [
      {
        id: 'old_cpu_id',
        productId: 'PRD-888001',
        name: 'Core Master CPU',
        category: 'cpu',
        imageUrl: '',
        price: 15000,
        quantity: 1,
      },
    ],
  });

  // Order 3: Missing image, has category cooler and id cpu_img_test
  await db.doc('orders/order_img_3').set({
    id: 'order_img_3',
    userId: 'img_cust_a',
    status: 'order_placed',
    isArchived: false,
    items: [
      {
        id: 'cpu_img_test',
        name: 'Cooler Variant',
        category: 'cooler',
        imageUrl: '/placeholder-part.png',
        price: 3000,
        quantity: 1,
      },
    ],
  });

  // Order 4: Integrated GPU shares CPU image
  await db.doc('orders/order_img_4').set({
    id: 'order_img_4',
    userId: 'img_cust_a',
    status: 'order_placed',
    isArchived: false,
    items: [
      {
        id: 'cpu_img_test',
        name: 'Core Master CPU',
        category: 'cpu',
        imageUrl: 'https://cdn.example.com/cpu.png',
        price: 15000,
        quantity: 1,
      },
      {
        id: 'included-integrated-gpu',
        name: 'AMD Radeon Graphics',
        category: 'gpu',
        imageUrl: '',
        price: 0,
        quantity: 1,
      },
    ],
  });

  // Order 5: Deleted / Unknown part
  await db.doc('orders/order_img_5').set({
    id: 'order_img_5',
    userId: 'img_cust_a',
    status: 'order_placed',
    isArchived: false,
    items: [
      {
        id: 'deleted_ssd',
        name: 'Legacy Unknown SSD',
        category: 'storage',
        imageUrl: '',
        price: 2000,
        quantity: 1,
      },
    ],
  });

  // Order 6: Belongs to Customer B
  await db.doc('orders/order_img_b').set({
    id: 'order_img_b',
    userId: 'img_cust_b',
    status: 'order_placed',
    isArchived: false,
    items: [
      {
        id: 'cpu_img_test',
        productId: 'PRD-888001',
        name: 'Core Master CPU',
        category: 'cpu',
        imageUrl: '',
        price: 15000,
        quantity: 1,
      },
    ],
  });
});

after(async () => {
  await deleteApp(clientApp);
  await deleteAdmin(admin);
});

test('Snapshot image is used directly without inventory lookup', async () => {
  const res = await resolveOrderImages({
    idToken: tokenCustA,
    orderIds: ['order_img_1'],
  });

  assert.equal(res.success, true);
  assert.equal(res.images['order_img_1:0'], 'https://cdn.example.com/snapshot.png');
});

test('Missing image is resolved via productId registry', async () => {
  const res = await resolveOrderImages({
    idToken: tokenCustA,
    orderIds: ['order_img_2'],
  });

  assert.equal(res.success, true);
  assert.equal(res.images['order_img_2:0'], 'https://cdn.example.com/cpu.png');
});

test('Category segregation: cooler with same doc ID as cpu resolves to cooler image', async () => {
  const res = await resolveOrderImages({
    idToken: tokenCustA,
    orderIds: ['order_img_3'],
  });

  assert.equal(res.success, true);
  assert.equal(res.images['order_img_3:0'], 'https://cdn.example.com/cooler.png');
});

test('Integrated GPU shares image with order CPU', async () => {
  const res = await resolveOrderImages({
    idToken: tokenCustA,
    orderIds: ['order_img_4'],
  });

  assert.equal(res.success, true);
  assert.equal(res.images['order_img_4:0'], 'https://cdn.example.com/cpu.png');
  assert.equal(res.images['order_img_4:1'], 'https://cdn.example.com/cpu.png');
});

test('Deleted / unknown product gracefully falls back to category placeholder', async () => {
  const res = await resolveOrderImages({
    idToken: tokenCustA,
    orderIds: ['order_img_5'],
  });

  assert.equal(res.success, true);
  assert.equal(res.images['order_img_5:0'], '/placeholders/components/storage.jpg');
});

test('Ownership isolation: customer A cannot resolve images for Customer B order', async () => {
  const res = await resolveOrderImages({
    idToken: tokenCustA,
    orderIds: ['order_img_b'],
  });

  assert.equal(res.success, true);
  // Unauthorized order is omitted from result map
  assert.equal(res.images['order_img_b:0'], undefined);
});

test('Staff authorization: verified staff can resolve images for any order', async () => {
  const res = await resolveOrderImages({
    idToken: tokenStaff,
    orderIds: ['order_img_b'],
  });

  assert.equal(res.success, true);
  assert.equal(res.images['order_img_b:0'], 'https://cdn.example.com/cpu.png');
});

test('Bound ceiling: more than 20 order IDs is rejected', async () => {
  const dummyIds = Array.from({ length: 21 }, (_, i) => `order_dummy_${i}`);
  const res = await resolveOrderImages({
    idToken: tokenCustA,
    orderIds: dummyIds,
  });

  assert.equal(res.success, false);
  assert.match(res.error || '', /at most 20/i);
});


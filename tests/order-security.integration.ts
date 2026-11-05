import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, after, test } from 'node:test';
import { initializeApp as initializeAdmin, deleteApp as deleteAdmin } from 'firebase-admin/app';
import { getFirestore as adminFirestore } from 'firebase-admin/firestore';
import { getAuth as adminAuth } from 'firebase-admin/auth';
import { initializeApp, deleteApp, type FirebaseApp } from 'firebase/app';
import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDoc,
  terminate,
  type Firestore,
} from 'firebase/firestore';
import { getAuth, connectAuthEmulator, signInWithEmailAndPassword, type Auth } from 'firebase/auth';
import {
  createCheckoutOrder,
  updateReservationStatus,
  updateOrderPaymentStatusByStaff,
} from '../src/app/checkout-actions';

if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) {
  throw new Error('Run this suite only through Firebase emulators (ports 8088 and 9098).');
}

const projectId = 'demo-buildbot-qr';
process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = projectId;

const admin = initializeAdmin({ projectId });
const db = adminFirestore(admin);
const adminAuthInstance = adminAuth(admin);

// Helper to create client app connection
function createClientContext(appName: string): { app: FirebaseApp; auth: Auth; firestore: Firestore } {
  const app = initializeApp({ projectId, apiKey: 'fake-api-key', authDomain: 'localhost' }, appName);
  const clientAuth = getAuth(app);
  connectAuthEmulator(clientAuth, 'http://127.0.0.1:9098', { disableWarnings: true });
  const clientFs = getFirestore(app);
  connectFirestoreEmulator(clientFs, '127.0.0.1', 8088);
  return { app, auth: clientAuth, firestore: clientFs };
}

const clients: FirebaseApp[] = [];
const firestores: Firestore[] = [];

let anonFs: Firestore;
let custAFs: Firestore;
let custBFs: Firestore;
let mgrActiveFs: Firestore;
let adminSuperFs: Firestore;
let mgrRevokedFs: Firestore;
let mgrNoProfileFs: Firestore;
let mgrDisagreeFs: Firestore;

let tokenCustA: string;
let tokenCustB: string;
let tokenMgrActive: string;
let tokenAdminSuper: string;

async function assertPermissionDenied(promise: Promise<unknown>, label: string) {
  await assert.rejects(
    promise,
    (err: any) => {
      const isDenied = err?.code === 'permission-denied' || /permission/i.test(err?.message || '');
      if (!isDenied) {
        console.error(`Expected permission-denied for "${label}", but received:`, err);
      }
      return isDenied;
    },
    `Expected "${label}" to be denied by security rules.`
  );
}

before(async () => {
  // 1. Unauthenticated client
  const anon = createClientContext('client-anon');
  clients.push(anon.app);
  firestores.push(anon.firestore);
  anonFs = anon.firestore;

  // 2. Setup user identities in Auth & Firestore
  interface UserSetup {
    uid: string;
    email: string;
    claims: Record<string, boolean>;
    profile: Record<string, unknown> | null;
  }

  const users: Record<string, UserSetup> = {
    custA: {
      uid: 'sec_cust_a',
      email: 'customer-a@order-sec.test',
      claims: {},
      profile: { email: 'customer-a@order-sec.test', name: 'Customer A', isManager: false, isSuperAdmin: false },
    },
    custB: {
      uid: 'sec_cust_b',
      email: 'customer-b@order-sec.test',
      claims: {},
      profile: { email: 'customer-b@order-sec.test', name: 'Customer B', isManager: false, isSuperAdmin: false },
    },
    mgrActive: {
      uid: 'sec_mgr_active',
      email: 'manager-active@order-sec.test',
      claims: { isManager: true },
      profile: { email: 'manager-active@order-sec.test', name: 'Active Manager', isManager: true, isSuperAdmin: false },
    },
    adminSuper: {
      uid: 'sec_admin_super',
      email: 'admin-super@order-sec.test',
      claims: { isSuperAdmin: true },
      profile: { email: 'admin-super@order-sec.test', name: 'Super Admin', isManager: false, isSuperAdmin: true },
    },
    mgrRevoked: {
      uid: 'sec_mgr_revoked',
      email: 'manager-revoked@order-sec.test',
      claims: { isManager: true }, // Stale ID token claim!
      profile: { email: 'manager-revoked@order-sec.test', name: 'Revoked Manager', isManager: false, isSuperAdmin: false }, // Profile revoked!
    },
    mgrNoProfile: {
      uid: 'sec_mgr_noprofile',
      email: 'manager-noprofile@order-sec.test',
      claims: { isManager: true },
      profile: null, // No Firestore document!
    },
    mgrDisagree: {
      uid: 'sec_mgr_disagree',
      email: 'manager-disagree@order-sec.test',
      claims: { isManager: false }, // Claim is false
      profile: { email: 'manager-disagree@order-sec.test', name: 'Disagree Manager', isManager: true, isSuperAdmin: false }, // Profile says true
    },
  };

  const tokens: Record<string, string> = {};
  const contexts: Record<string, { app: FirebaseApp; auth: Auth; firestore: Firestore }> = {};

  for (const [key, u] of Object.entries(users)) {
    try {
      await adminAuthInstance.deleteUser(u.uid);
    } catch {
      /* ignore if not exists */
    }
    await adminAuthInstance.createUser({ uid: u.uid, email: u.email, password: 'password123' });
    if (Object.keys(u.claims).length > 0) {
      await adminAuthInstance.setCustomUserClaims(u.uid, u.claims);
    }
    if (u.profile) {
      await db.doc(`users/${u.uid}`).set(u.profile);
    } else {
      await db.doc(`users/${u.uid}`).delete();
    }

    const ctx = createClientContext(`client-${key}`);
    clients.push(ctx.app);
    firestores.push(ctx.firestore);
    contexts[key] = ctx;

    const cred = await signInWithEmailAndPassword(ctx.auth, u.email, 'password123');
    tokens[key] = await cred.user.getIdToken(true);
  }

  custAFs = contexts.custA.firestore;
  custBFs = contexts.custB.firestore;
  mgrActiveFs = contexts.mgrActive.firestore;
  adminSuperFs = contexts.adminSuper.firestore;
  mgrRevokedFs = contexts.mgrRevoked.firestore;
  mgrNoProfileFs = contexts.mgrNoProfile.firestore;
  mgrDisagreeFs = contexts.mgrDisagree.firestore;

  tokenCustA = tokens.custA;
  tokenCustB = tokens.custB;
  tokenMgrActive = tokens.mgrActive;
  tokenAdminSuper = tokens.adminSuper;

  // 3. Create initial fixtures with Admin SDK
  // Stock part
  await db.doc('inventory/cpu/items/cpu_sec_test').set({
    name: 'Security Test CPU',
    category: 'CPU',
    brand: 'TestBrand',
    price: 10000,
    stock: 5,
    specifications: { Socket: 'AM5' },
    isArchived: false,
    popularity: 0,
  });

  // Order A
  await db.doc('orders/order_sec_a').set({
    id: 'order_sec_a',
    orderNumber: 'ORD-SEC-001',
    userId: 'sec_cust_a',
    userEmail: 'customer-a@order-sec.test',
    status: 'pending_payment',
    paymentStatus: 'unpaid',
    paymentMethod: 'gcash_simulated',
    totalPrice: 10000,
    items: [
      {
        id: 'item_1',
        productId: 'PRD-999001',
        name: 'Security Test CPU',
        category: 'cpu',
        price: 10000,
        quantity: 1,
      },
    ],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  await db.doc('orders/order_sec_a/activity/act_1').set({
    eventId: 'act_1',
    message: 'Order created',
    timestamp: new Date().toISOString(),
  });
  await db.doc('orders/order_sec_a/assembly/rig_1').set({
    rigId: 'rig_1',
    status: 'queued',
    timestamp: new Date().toISOString(),
  });

  // Order B
  await db.doc('orders/order_sec_b').set({
    id: 'order_sec_b',
    orderNumber: 'ORD-SEC-002',
    userId: 'sec_cust_b',
    userEmail: 'customer-b@order-sec.test',
    status: 'order_placed',
    paymentStatus: 'paid',
    paymentMethod: 'cod',
    totalPrice: 10000,
    items: [
      {
        id: 'item_2',
        productId: 'PRD-999001',
        name: 'Security Test CPU',
        category: 'cpu',
        price: 10000,
        quantity: 1,
      },
    ],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
});

after(async () => {
  for (const fs of firestores) {
    try {
      await terminate(fs);
    } catch {
      /* ignore */
    }
  }
  for (const app of clients) {
    try {
      await deleteApp(app);
    } catch {
      /* ignore */
    }
  }
  await deleteAdmin(admin);
});

// ============================================================================
// SUITE 1: DIRECT CLIENT WRITES MUST BE REJECTED
// ============================================================================

test('Direct client create: anonymous client cannot create order', async () => {
  await assertPermissionDenied(
    setDoc(doc(anonFs, 'orders/hack_anon'), {
      userId: 'sec_cust_a',
      totalPrice: 1,
      status: 'pending_payment',
    }),
    'Anonymous direct order creation'
  );
});

test('Direct client create: authenticated customer cannot forge order document', async () => {
  await assertPermissionDenied(
    setDoc(doc(custAFs, 'orders/hack_cust_a'), {
      userId: 'sec_cust_a',
      totalPrice: 1,
      status: 'order_placed',
      paymentStatus: 'paid',
    }),
    'Customer direct order creation'
  );
});

test('Direct client create: active manager cannot create order directly via client SDK', async () => {
  await assertPermissionDenied(
    setDoc(doc(mgrActiveFs, 'orders/hack_mgr'), {
      userId: 'sec_cust_a',
      totalPrice: 1,
      status: 'order_placed',
    }),
    'Manager direct order creation'
  );
});

test('Direct client update: customer cannot directly update order status or cancel via client SDK', async () => {
  await assertPermissionDenied(
    updateDoc(doc(custAFs, 'orders/order_sec_a'), {
      status: 'cancelled',
      updatedAt: new Date().toISOString(),
    }),
    'Customer direct cancellation via client SDK'
  );
});

test('Direct client update: customer cannot forge order total or payment status', async () => {
  await assertPermissionDenied(
    updateDoc(doc(custAFs, 'orders/order_sec_a'), {
      totalPrice: 50,
      paymentStatus: 'paid',
    }),
    'Customer direct price/payment tampering'
  );
});

test('Direct client update: staff cannot directly update order status or payment via client SDK', async () => {
  await assertPermissionDenied(
    updateDoc(doc(mgrActiveFs, 'orders/order_sec_a'), {
      paymentStatus: 'paid',
    }),
    'Manager direct payment status update'
  );
});

test('Direct client delete: customer cannot delete an order', async () => {
  await assertPermissionDenied(
    deleteDoc(doc(custAFs, 'orders/order_sec_a')),
    'Customer direct order deletion'
  );
});

test('Direct client delete: super-admin cannot delete an order via client SDK', async () => {
  await assertPermissionDenied(
    deleteDoc(doc(adminSuperFs, 'orders/order_sec_a')),
    'Super Admin direct order deletion'
  );
});

test('Direct client subcollection write: customer and staff cannot write directly to activity', async () => {
  await assertPermissionDenied(
    setDoc(doc(custAFs, 'orders/order_sec_a/activity/act_hack'), {
      message: 'Tampered activity',
    }),
    'Customer direct activity write'
  );
  await assertPermissionDenied(
    setDoc(doc(mgrActiveFs, 'orders/order_sec_a/activity/act_hack_mgr'), {
      message: 'Staff direct activity write',
    }),
    'Staff direct activity write'
  );
});

test('Direct client subcollection write: customer and staff cannot write directly to assembly', async () => {
  await assertPermissionDenied(
    setDoc(doc(custAFs, 'orders/order_sec_a/assembly/rig_hack'), {
      status: 'tampered',
    }),
    'Customer direct assembly write'
  );
  await assertPermissionDenied(
    setDoc(doc(mgrActiveFs, 'orders/order_sec_a/assembly/rig_hack_mgr'), {
      status: 'tampered',
    }),
    'Staff direct assembly write'
  );
});

// ============================================================================
// SUITE 2: CLIENT READ AUTHORIZATION
// ============================================================================

test('Read authorization: anonymous client cannot read orders', async () => {
  await assertPermissionDenied(getDoc(doc(anonFs, 'orders/order_sec_a')), 'Anonymous read of Order A');
});

test('Read authorization: customer can read their own order and subcollections', async () => {
  const orderSnap = await getDoc(doc(custAFs, 'orders/order_sec_a'));
  assert.equal(orderSnap.exists(), true);
  assert.equal(orderSnap.data()?.orderNumber, 'ORD-SEC-001');

  const actSnap = await getDoc(doc(custAFs, 'orders/order_sec_a/activity/act_1'));
  assert.equal(actSnap.exists(), true);

  const rigSnap = await getDoc(doc(custAFs, 'orders/order_sec_a/assembly/rig_1'));
  assert.equal(rigSnap.exists(), true);
});

test('Read authorization: customer CANNOT read another customer order or subcollections', async () => {
  await assertPermissionDenied(
    getDoc(doc(custAFs, 'orders/order_sec_b')),
    'Customer A reading Customer B order'
  );
  await assertPermissionDenied(
    getDoc(doc(custAFs, 'orders/order_sec_b/activity/act_1')),
    'Customer A reading Customer B activity'
  );
  await assertPermissionDenied(
    getDoc(doc(custAFs, 'orders/order_sec_b/assembly/rig_1')),
    'Customer A reading Customer B assembly'
  );
});

test('Read authorization: verified active staff can read any order and subcollections', async () => {
  const orderASnap = await getDoc(doc(mgrActiveFs, 'orders/order_sec_a'));
  assert.equal(orderASnap.exists(), true);

  const orderBSnap = await getDoc(doc(mgrActiveFs, 'orders/order_sec_b'));
  assert.equal(orderBSnap.exists(), true);

  const actSnap = await getDoc(doc(mgrActiveFs, 'orders/order_sec_a/activity/act_1'));
  assert.equal(actSnap.exists(), true);

  const rigSnap = await getDoc(doc(mgrActiveFs, 'orders/order_sec_a/assembly/rig_1'));
  assert.equal(rigSnap.exists(), true);
});

// ============================================================================
// SUITE 3: STALE ROLE & CLAIMS-PROFILE DISAGREEMENT MUST BE REJECTED
// ============================================================================

test('Stale role: revoked staff with unexpired token cannot read orders', async () => {
  await assertPermissionDenied(
    getDoc(doc(mgrRevokedFs, 'orders/order_sec_a')),
    'Revoked manager reading Order A'
  );
});

test('Stale role: staff with missing profile document cannot read orders', async () => {
  await assertPermissionDenied(
    getDoc(doc(mgrNoProfileFs, 'orders/order_sec_a')),
    'Manager with missing profile reading Order A'
  );
});

test('Stale role: staff with claim/profile disagreement cannot read orders', async () => {
  await assertPermissionDenied(
    getDoc(doc(mgrDisagreeFs, 'orders/order_sec_a')),
    'Disagreeing staff reading Order A'
  );
});

// ============================================================================
// SUITE 4: VALID SERVER ACTIONS REMAIN AUTHORIZED AND TRANSACTIONAL
// ============================================================================

test('Server checkout & transactional cancellation works correctly', async () => {
  // 1. Legitimate server checkout creates an order and decrements stock
  const checkoutResult = await createCheckoutOrder({
    idToken: tokenCustA,
    operationId: randomUUID().replace(/-/g, ''),
    shippingAddress: {
      fullName: 'Customer A',
      phone: '09123456789',
      email: 'customer-a@order-sec.test',
      region: 'NCR',
      city: 'Manila',
      barangay: 'Barangay 1',
      streetAddress: '123 Test St',
      postalCode: '1000',
    },
    shippingMethod: 'standard_courier',
    paymentMethod: 'gcash_simulated',
    cartItems: [
      {
        id: 'cpu_sec_test',
        kind: 'part',
        name: 'Security Test CPU',
        category: 'CPU',
        price: 10000,
        quantity: 1,
      },
    ],
  });

  if (!checkoutResult.success) {
    console.error('Checkout error:', checkoutResult.error);
  }
  assert.equal(checkoutResult.success, true);
  assert.ok(checkoutResult.orderId);
  const createdOrderId = checkoutResult.orderId;

  // Check stock decreased from 5 to 4
  const partSnapAfterCheckout = await db.doc('inventory/cpu/items/cpu_sec_test').get();
  assert.equal(partSnapAfterCheckout.data()?.stock, 4);

  // 2. Legitimate server cancellation restores stock back to 5
  const createdSnap = await db.doc(`orders/${createdOrderId}`).get();
  const revision = (createdSnap.get('workflowRevision') as number | undefined) ?? 0;
  const cancelOp = {
    operationId: randomUUID(),
    expectedRevision: revision,
  };
  const cancelResult = await updateReservationStatus(
    createdOrderId,
    'cancelled',
    tokenCustA,
    cancelOp
  );
  if (!cancelResult.success) {
    console.error('Cancel error:', cancelResult.error);
  }
  assert.equal(cancelResult.success, true);

  const partSnapAfterCancel = await db.doc('inventory/cpu/items/cpu_sec_test').get();
  assert.equal(partSnapAfterCancel.data()?.stock, 5);

  // 3. Repeated cancellation is idempotent and does not restore duplicate stock
  const repeatedCancel = await updateReservationStatus(
    createdOrderId,
    'cancelled',
    tokenCustA,
    cancelOp
  );
  assert.equal(repeatedCancel.success, true);

  const partSnapAfterRepeat = await db.doc('inventory/cpu/items/cpu_sec_test').get();
  assert.equal(partSnapAfterRepeat.data()?.stock, 5);
});


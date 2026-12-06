import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampCartQuantity,
  isCartItemInStock,
  reconcileSelectedIds,
  mergeGuestAndUserCartState,
  removeOrderedItemsFromCart,
  type CartItemLike,
} from './cart-state';

const makeItem = (overrides: Partial<CartItemLike> & { id: string }): CartItemLike => ({
  kind: 'part',
  name: 'Sample Part',
  price: 5000,
  quantity: 1,
  ...overrides,
});

test('clampCartQuantity respects stock limit and max cap of 99', () => {
  assert.equal(clampCartQuantity(5), 5);
  assert.equal(clampCartQuantity(150), 99);
  assert.equal(clampCartQuantity(0), 1);
  assert.equal(clampCartQuantity(5, 3), 3);
  assert.equal(clampCartQuantity(2, 10), 2);
  assert.equal(clampCartQuantity(3, 0), 1);
});

test('isCartItemInStock treats undefined stock as in stock and <= 0 as out of stock', () => {
  assert.equal(isCartItemInStock({}), true);
  assert.equal(isCartItemInStock({ stock: 2 }), true);
  assert.equal(isCartItemInStock({ stock: 0 }), false);
  assert.equal(isCartItemInStock({ stock: -1 }), false);
});

test('reconcileSelectedIds removes missing IDs and out-of-stock items', () => {
  const cart = [
    makeItem({ id: 'part-1', stock: 4 }),
    makeItem({ id: 'part-2', stock: 0 }),
    makeItem({ id: 'part-3' }),
  ];

  assert.deepEqual(
    reconcileSelectedIds(cart, ['part-1', 'part-2', 'part-3', 'missing-id']),
    ['part-1', 'part-3']
  );
});

test('mergeGuestAndUserCartState merges duplicate parts up to stock, preserves custom builds, unions selections, and keeps user voucher priority', () => {
  const guestCart = [
    makeItem({ id: 'part-1', quantity: 3, stock: 4 }),
    makeItem({ id: 'part-guest', quantity: 1, stock: 2 }),
    makeItem({ id: 'custom-1', kind: 'custom-build', quantity: 1 }),
  ];
  const userCart = [
    makeItem({ id: 'part-1', quantity: 2, stock: 4 }),
    makeItem({ id: 'custom-1', kind: 'custom-build', quantity: 1 }),
  ];

  const merged = mergeGuestAndUserCartState({
    guestCart,
    guestSelectedIds: ['part-1', 'part-guest'],
    guestVoucherCode: 'STUDENT500',
    userCart,
    userSelectedIds: ['custom-1'],
    userVoucherCode: 'BUILDBOT1000',
  });

  const part1 = merged.cart.find((item) => item.id === 'part-1');
  const partGuest = merged.cart.find((item) => item.id === 'part-guest');
  const customBuilds = merged.cart.filter((item) => item.id === 'custom-1');

  assert.equal(part1?.quantity, 4); // 2 + 3 clamped to stock=4
  assert.equal(partGuest?.quantity, 1);
  assert.equal(customBuilds.length, 2);
  assert.deepEqual(new Set(merged.selectedIds), new Set(['part-1', 'part-guest', 'custom-1']));
  assert.equal(merged.appliedVoucherCode, 'BUILDBOT1000');
});

test('mergeGuestAndUserCartState inherits guest voucher when user has none', () => {
  const merged = mergeGuestAndUserCartState({
    guestCart: [makeItem({ id: 'part-1', quantity: 1 })],
    guestSelectedIds: ['part-1'],
    guestVoucherCode: 'STUDENT500',
    userCart: [],
    userSelectedIds: [],
    userVoucherCode: null,
  });

  assert.equal(merged.appliedVoucherCode, 'STUDENT500');
  assert.deepEqual(merged.selectedIds, ['part-1']);
});

test('removeOrderedItemsFromCart removes only ordered IDs and preserves unselected cart items', () => {
  const cart = [
    makeItem({ id: 'part-1' }),
    makeItem({ id: 'part-2' }),
    makeItem({ id: 'part-3' }),
  ];

  const result = removeOrderedItemsFromCart(cart, ['part-1', 'part-3'], ['part-1']);

  assert.deepEqual(
    result.cart.map((item) => item.id),
    ['part-2', 'part-3']
  );
  assert.deepEqual(result.selectedIds, ['part-3']);
});

export interface CartItemLike {
  id: string;
  productId?: string;
  kind: 'custom-build' | 'prebuilt' | 'part';
  name: string;
  price: number;
  originalPrice?: number;
  stock?: number;
  quantity: number;
}

export interface GuestMergeInput<T extends CartItemLike> {
  guestCart: T[];
  guestSelectedIds: string[];
  guestVoucherCode: string | null;
  userCart: T[];
  userSelectedIds: string[];
  userVoucherCode: string | null;
}

export interface GuestMergeResult<T extends CartItemLike> {
  cart: T[];
  selectedIds: string[];
  appliedVoucherCode: string | null;
}

export const MAX_CART_ITEM_QUANTITY = 99;

/**
 * Clamp a desired cart quantity against known stock and the global 99-unit ceiling.
 */
export function clampCartQuantity(quantity: number, stock?: number): number {
  const normalized = Number.isFinite(quantity) ? Math.floor(quantity) : 1;
  const maxByStock =
    typeof stock === 'number' && Number.isFinite(stock)
      ? Math.max(1, Math.min(MAX_CART_ITEM_QUANTITY, Math.floor(stock)))
      : MAX_CART_ITEM_QUANTITY;
  return Math.max(1, Math.min(maxByStock, normalized));
}

/**
 * Treat items with undefined stock as available; explicit stock <= 0 is out of stock.
 */
export function isCartItemInStock(item: Pick<CartItemLike, 'stock'>): boolean {
  if (typeof item.stock !== 'number' || !Number.isFinite(item.stock)) {
    return true;
  }
  return item.stock > 0;
}

/**
 * Keep only selected IDs that still exist in the cart and are currently in stock.
 */
export function reconcileSelectedIds<T extends CartItemLike>(
  cart: T[],
  selectedIds: string[]
): string[] {
  const inStockById = new Map<string, boolean>();
  for (const item of cart) {
    inStockById.set(item.id, isCartItemInStock(item));
  }

  const seen = new Set<string>();
  const reconciled: string[] = [];
  for (const id of selectedIds) {
    if (!seen.has(id) && inStockById.get(id)) {
      seen.add(id);
      reconciled.push(id);
    }
  }
  return reconciled;
}

/**
 * Merge guest cart items, selections, and voucher code into the signed-in user's scope.
 */
export function mergeGuestAndUserCartState<T extends CartItemLike>(
  input: GuestMergeInput<T>
): GuestMergeResult<T> {
  const mergedCart = input.userCart.map((item) => ({ ...item }));

  for (const guestItem of input.guestCart) {
    if (guestItem.kind !== 'custom-build') {
      const existingIndex = mergedCart.findIndex(
        (item) => item.id === guestItem.id && item.kind === guestItem.kind
      );
      if (existingIndex > -1) {
        const existing = mergedCart[existingIndex];
        const effectiveStock =
          typeof guestItem.stock === 'number' ? guestItem.stock : existing.stock;
        mergedCart[existingIndex] = {
          ...existing,
          stock: effectiveStock,
          originalPrice: guestItem.originalPrice ?? existing.originalPrice,
          quantity: clampCartQuantity(
            existing.quantity + guestItem.quantity,
            effectiveStock
          ),
        };
        continue;
      }
    }

    mergedCart.push({
      ...guestItem,
      quantity: clampCartQuantity(guestItem.quantity, guestItem.stock),
    });
  }

  const mergedSelectedIds = reconcileSelectedIds(mergedCart, [
    ...input.userSelectedIds,
    ...input.guestSelectedIds,
  ]);

  return {
    cart: mergedCart,
    selectedIds: mergedSelectedIds,
    appliedVoucherCode: input.userVoucherCode || input.guestVoucherCode || null,
  };
}

/**
 * Remove only the ordered item IDs after checkout, leaving unchecked items intact.
 */
export function removeOrderedItemsFromCart<T extends CartItemLike>(
  cart: T[],
  selectedIds: string[],
  orderedItemIds: string[]
): { cart: T[]; selectedIds: string[] } {
  const orderedSet = new Set(orderedItemIds);
  const remainingCart = cart.filter((item) => !orderedSet.has(item.id));
  const remainingSelectedIds = reconcileSelectedIds(
    remainingCart,
    selectedIds.filter((id) => !orderedSet.has(id))
  );

  return {
    cart: remainingCart,
    selectedIds: remainingSelectedIds,
  };
}

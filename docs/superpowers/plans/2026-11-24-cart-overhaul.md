# Cart Page Overhaul Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the slide-over cart drawer with a dedicated `/cart` page supporting selective checkout, voucher carry-over to `/checkout`, guest-to-user cart merging, isolated `Buy Now` checkout, and on-page add-to-cart toast notifications.

**Architecture:** Extract deterministic cart selection, quantity/stock clamping, selective removal, and guest-to-user merge logic into a pure tested module (`src/lib/cart-state.ts`). Wire that module into `EcommerceContext` alongside scoped `localStorage`/`sessionStorage` persistence, build a modular `/cart` route (`src/app/cart/`), remove `CartDrawer`, and connect `HeaderCartButton`, catalog callers, and `useCheckoutController`.

**Tech Stack:** Next.js 15 App Router, React 19, TypeScript strict mode, Mantine UI v8, Tailwind CSS v3, `node:test` + `tsx`.

**Spec:** [2026-11-24-cart-overhaul-design.md](file:///c:/Users/User-4090/Antigravity/BuilbotAI/docs/superpowers/specs/2026-11-24-cart-overhaul-design.md)

## Global Constraints

- TypeScript strict mode with zero `any`; `npm run typecheck` and `npm run lint` must pass with zero errors/warnings.
- Mantine UI v8 primitives + Tailwind CSS v3 with strict light & dark mode (`bg-white/85 dark:bg-[#111722]`, `border-slate-200 dark:border-white/10`, `text-slate-900 dark:text-slate-100`).
- Keep every component under 300 lines; encapsulate business logic in custom hooks (`useCartController`, `useCheckoutController`).
- Compact surfaces (`p-3` inner toolbars/sub-surfaces), `< 640px` single-column mobile layout, minimum `44px` (`h-11` / `min-h-11`) interactive touch targets, zero neon gradient bars, zero cyberpunk copywriting.

## Review Focus

- **Guest-to-user cart merge with duplicate `part`/`prebuilt` items:** Merging `"guest"` cart into `"user:<uid>"` sums quantities up to `Math.min(stock ?? 99, 99)`, keeps `custom-build` entries distinct, unions `selectedCartItemIds`, and preserves user's `appliedVoucherCode` if set (falling back to guest's).
- **Out-of-stock item (`stock === 0`) handling:** Excluded from `selectedCartItemIds` by reconciliation so out-of-stock items cannot be selected or checked out.
- **Selective order cleanup (`placeMockOrder`):** Removing ordered items deletes only ordered IDs from `cart` and `selectedCartItemIds`, keeping unchecked cart items intact.
- **`Buy Now` isolation:** Checking out via `buyNowItem` never mutates existing `cart` quantities or `selectedCartItemIds`, and leaves them untouched after order completion.
- **Unchecked items dropping below voucher `minSubtotal`:** Voucher discount evaluates to `₱0` while keeping `appliedVoucherCode` intact so re-checking items restores the discount.

---

### Task 1: Pure Cart State, Stock Clamping & Guest Merge Helpers

**Files:**
- Create: `src/lib/cart-state.ts`
- Test: `src/lib/cart-state.test.ts`

**Interfaces:**
- Produces: `CartItemLike`, `GuestMergeInput`, `GuestMergeResult`, `clampCartQuantity`, `isCartItemInStock`, `reconcileSelectedIds`, `mergeGuestAndUserCartState`, `removeOrderedItemsFromCart`.

- [ ] **Step 1: Write failing unit tests in `src/lib/cart-state.test.ts`**
  Cover `clampCartQuantity` (respecting `stock` and max `99`), `isCartItemInStock` (`stock === undefined` -> `true`, `stock > 0` -> `true`, `stock <= 0` -> `false`), `reconcileSelectedIds` (drops missing and `stock === 0` IDs), `mergeGuestAndUserCartState` (merges duplicate non-`custom-build` items capped at `stock`, keeps `custom-build` distinct, unions selected IDs, inherits voucher only when user has none), and `removeOrderedItemsFromCart` (removes only ordered IDs).
- [ ] **Step 2: Run tests to verify they fail**
  Run: `npx tsx --test src/lib/cart-state.test.ts`
- [ ] **Step 3: Implement `src/lib/cart-state.ts`**
  Implement pure, zero-side-effect helpers matching the exported signatures.
- [ ] **Step 4: Run tests to verify they pass**
  Run: `npx tsx --test src/lib/cart-state.test.ts`

---

### Task 2: `EcommerceContext` Selection, Voucher, Guest Merge & `Buy Now` Isolation

**Files:**
- Modify: `src/context/ecommerce-context.tsx`

**Interfaces:**
- Consumes: `src/lib/cart-state.ts`, `ToastAction` from `@/components/ui/toast`.
- Produces on `useEcommerce()`: `selectedCartItemIds`, `selectedCartItems`, `selectedCartCount`, `selectedSubtotal`, `isAllSelected`, `isPartiallySelected`, `toggleCartItemSelection`, `selectAllCartItems`, `removeSelectedFromCart`, `appliedVoucherCode`, `setAppliedVoucherCode`, `buyNowItem`, `clearBuyNowItem`, updated `addToCart`, `buyNow`, `updateQuantity`, `removeFromCart`, `clearCart`, `placeMockOrder` (removing `isCartOpen` / `setIsCartOpen`).

- [ ] **Step 1: Extend `EcommerceCartItem` and context interface** with optional `originalPrice?: number`, `stock?: number`, selection/voucher/buyNow fields, and remove `isCartOpen` / `setIsCartOpen`.
- [ ] **Step 2: Implement scoped storage hydration + guest-to-user merge** using `mergeGuestAndUserCartState` (`buildbot_ecommerce_cart_selection_v1:<scope>`, `buildbot_ecommerce_voucher_v1:<scope>`, and `sessionStorage` `buildbot_ecommerce_buy_now_v1:<scope>`), defaulting newly migrated non-empty carts without a selection key to all in-stock items selected.
- [ ] **Step 3: Update `addToCart`, `buyNow`, `updateQuantity`, `removeFromCart`, `clearCart`, `placeMockOrder`, and Firestore backfill** (backfilling missing `stock` on `part` items alongside `imageUrl`, clamping quantities via `clampCartQuantity`, firing `View Cart` `ToastAction` on `addToCart`, isolating `buyNowItem`, and removing only ordered IDs in `placeMockOrder`).

---

### Task 3: Dedicated `/cart` Route & Modular UI Components

**Files:**
- Create: `src/app/cart/hooks/use-cart-controller.ts`
- Create: `src/app/cart/components/cart-toolbar.tsx`
- Create: `src/app/cart/components/cart-item-row.tsx`
- Create: `src/app/cart/components/cart-order-summary.tsx`
- Create: `src/app/cart/components/cart-empty-state.tsx`
- Create: `src/app/cart/page.tsx`

**Interfaces:**
- Consumes: `useEcommerce()`, `SUPPORTED_VOUCHERS`, `calculateAuthoritativeOrderTotals`, `formatCurrency`, `getOptimizedStorageUrl`, `OptimizedImage`.

- [ ] **Step 1: Create `useCartController`** handling `clearBuyNowItem` on mount, custom-build component collapse state, `SUPPORTED_VOUCHERS` validation & apply/remove, `calculateAuthoritativeOrderTotals` for `selectedCartItems`, and `handleProceedToCheckout` (`/signin?returnTo=/checkout` for guests, `/checkout` for signed-in users).
- [ ] **Step 2: Create `CartToolbar`, `CartItemRow`, `CartOrderSummary`, and `CartEmptyState`** matching the screenshot layout and BuildbotAI Mantine/Tailwind dual-theme & `44px` touch-target constraints, each well under 300 lines.
- [ ] **Step 3: Create `src/app/cart/page.tsx`** assembling the header, empty state, and `lg:grid-cols-12` two-column cart layout.

---

### Task 4: Navigation, Drawer Removal, Catalog Callers & Checkout Integration

**Files:**
- Delete: `src/components/ecommerce/cart-drawer.tsx`
- Modify: `src/components/ecommerce/header-cart-button.tsx`
- Modify: `src/components/app-layout.tsx`
- Modify: `src/components/public-parts-catalog.tsx`
- Modify: `src/components/public-part-page.tsx`
- Modify: `src/components/prebuilt-system-card.tsx`
- Modify: `src/app/pre-builts/[id]/components/prebuilt-action-card.tsx`
- Modify: `src/components/build/build-action-footer.tsx`
- Modify: `src/app/checkout/hooks/use-checkout-controller.ts`
- Modify: `src/app/checkout/page.tsx`

- [ ] **Step 1: Update `HeaderCartButton` and `AppLayout`** (`Link` to `/cart`, remove `<CartDrawer />`, add `/cart` to `isPublicCatalog`), and remove `cart-drawer.tsx`.
- [ ] **Step 2: Update `addToCart` / `buyNow` callers** across parts, prebuilts, and builder footer (drop `openDrawer` args, pass `stock` from `PrebuiltSystemCard` and `productId` on `PrebuiltActionCard`).
- [ ] **Step 3: Update `useCheckoutController` and `src/app/checkout/page.tsx`** to check out `buyNowItem ? [buyNowItem] : selectedCartItems`, sync `appliedVoucher` with `EcommerceContext.appliedVoucherCode`, replace `"Cart Drawer (N)"` with `<Link href="/cart">Back to Cart (N)</Link>`, and handle `cart.length > 0 && displayItems.length === 0`.
- [ ] **Step 4: Run full verification** (`npx tsx --test src/lib/cart-state.test.ts`, `npm run typecheck`, `npm run lint`, and live dev server check on `http://localhost:9002/cart` & `/checkout`).

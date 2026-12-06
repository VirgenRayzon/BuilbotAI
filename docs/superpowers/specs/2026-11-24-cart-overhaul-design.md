# Cart Page Overhaul — Design Specification

**Date:** 2026-11-24  
**Status:** Ready for Approval (Builder Check Completed)  
**Target Route:** `/cart` (`src/app/cart/page.tsx`)

---

## 1. Intent & Why

Replace the slide-over side-panel cart ([cart-drawer.tsx](file:///c:/Users/User-4090/Antigravity/BuilbotAI/src/components/ecommerce/cart-drawer.tsx)) with a dedicated `/cart` page modeled after the user's e-commerce cart reference screenshot, adapted cleanly to BuildbotAI's Mantine UI v8 design system (strict light/dark mode, mobile-first responsiveness, Philippine Peso formatting, and custom PC build controls).

Specifically:
- Give customers a full-page cart workspace where they can select all or specific items to check out (`SELECT ALL`, per-item checkboxes, bulk `DELETE`), adjust quantities within live stock limits, see discounted vs. original pricing and low-stock warnings, inspect custom PC build components and assembly options, and apply promo vouchers before proceeding.
- Ensure **only selected items** are processed on `/checkout` and cleared upon order placement—leaving unselected items safely in the cart.
- Persist any voucher applied on `/cart` so it carries over seamlessly into `/checkout`.
- Support seamless guest-to-signed-in checkout: guests can browse and manage `/cart`, click **Proceed to Checkout**, sign in via `/signin?returnTo=/checkout`, and have their guest cart, selections, and voucher merged into their signed-in account.
- Keep `"Add to Cart"` interactions non-disruptive: customers stay on the current page and see a toast notification with a direct link to `/cart` instead of a drawer sliding over the viewport.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
1. **Dedicated `/cart` Route (`src/app/cart/page.tsx`) with Two-Column Reference Layout:**
   - **Left Column (`lg:col-span-8`):**
     - **Selection Toolbar (`CartToolbar`):** Top card with `Select All (N item(s))` checkbox (supporting indeterminate state when partially selected) on the left and a bulk `Delete` action with trash icon on the right (disabled when 0 items are selected).
     - **Store Item Group (`CartItemGroup` / `CartItemRow`):** Grouped under a single `Fulfilled by Netcodex Computer Center` header with a group-level checkbox (matching the screenshot's grouped card hierarchy) and item rows separated by dividers:
       - Per-item selection checkbox (`min-h-11 min-w-11` touch target; disabled if `stock === 0`).
       - Thumbnail (`OptimizedImage`).
       - Item name (linked to `/parts/${item.productId || item.id}` for `part` when `productId` or ID is available, `/pre-builts/${item.productId || item.id}` for `prebuilt`, and plain text for `custom-build`) + variant/category/tier/SKU metadata + low-stock indicator (`N item(s) left` when `stock > 0 && stock <= 5`, or `Out of stock` when `stock <= 0`).
       - Custom PC build controls preserved from the existing cart: `Pro Rig Assembly, BIOS Update & 24h Burn-In Stress Test (FREE)` checkbox (`toggleAssemblyOption`) and collapsible `View N Included Components` list.
       - Price column (`formatCurrency(item.price)`, plus strikethrough `originalPrice` and highlighted discounted price when `originalPrice > item.price`) and per-item trash delete button (`removeFromCart`).
       - Quantity stepper (`- [qty] +` calling `updateQuantity`, capping `+` at `item.stock` when `stock` is defined, or `99` otherwise).
   - **Right Column (`lg:col-span-4 lg:sticky lg:top-24`):**
     - **Order Summary (`CartOrderSummary`):**
       - `Order Summary` heading.
       - `Subtotal (N items)` calculated strictly from **selected** items.
       - `Shipping Fee` row displaying `Calculated at checkout` (with a compact note that FREE In-Store Pickup is available at checkout).
       - `Promotion` / `Voucher Discount` row (`-₱...`) when an active voucher applies to the selected subtotal.
       - Voucher input (`Enter Voucher Code`) + `Apply` button validating against `SUPPORTED_VOUCHERS`, plus active voucher badge and `Remove` action.
       - Divider, `Total` (`Subtotal` after voucher discount), and `12% PH VAT included, where applicable`.
       - Primary CTA button: `Proceed to Checkout (N)` (disabled when 0 items are selected; if signed out, redirects to `/signin?returnTo=/checkout`; if signed in, navigates to `/checkout`).
   - **Empty Cart State (`CartEmptyState`):** Clean `Paper` card when `cart.length === 0` with CTAs to `/builder`, `/pre-builts`, and `/parts`.
2. **Scoped Cart Selection, Voucher State, Guest Merge & `Buy Now` Isolation (`EcommerceContext`):**
   - Persist `selectedCartItemIds` (`buildbot_ecommerce_cart_selection_v1:<scope>`) and `appliedVoucherCode` (`buildbot_ecommerce_voucher_v1:<scope>`) per user/guest scope alongside `cart`.
   - Default newly added items (`addToCart`) to selected (when `stock !== 0`); automatically prune deleted/ordered/out-of-stock IDs from `selectedCartItemIds`.
   - **Guest-to-User Merge on Sign-In:** When `storageScope` transitions from `"guest"` to `"user:<uid>"`, merge any `"guest"` cart items into `"user:<uid>"` (combining matching non-`custom-build` items capped by `stock ?? 99`), merge `"guest"` `selectedCartItemIds`, carry over `"guest"` `appliedVoucherCode` if the user scope has none, and clear the `"guest"` storage keys.
   - **Isolated `buyNowItem` (Builder Call):** Store a transient `buyNowItem` state (persisted in `sessionStorage` per scope) when clicking `Buy Now`, without mutating `cart` quantities or `selectedCartItemIds`—even if the same `part` or `prebuilt` is already in `cart`.
   - Update `placeMockOrder` so checkout from `buyNowItem` clears only `buyNowItem`, while checkout from `cart` removes **only** the ordered item IDs (`payload.items`) from `cart` and `selectedCartItemIds` and clears `appliedVoucherCode`.
3. **Catalog Stock & Discount Metadata Population:**
   - Extend `EcommerceCartItem` with optional `originalPrice?: number` and `stock?: number`.
   - Update `addToCart` / `buyNow` callers in `src/components/public-parts-catalog.tsx`, `src/components/public-part-page.tsx`, `src/components/prebuilt-system-card.tsx`, and `src/app/pre-builts/[id]/components/prebuilt-action-card.tsx` (and `src/components/build/build-action-footer.tsx` where parts/stock apply) to include `productId`, `stock`, and `originalPrice` when discounted.
   - Enhance `EcommerceContext` Firestore backfill to also refresh missing `stock` / `productId` on existing stored cart items where resolvable.
4. **Drawer Removal & On-Page Toast Flow:**
   - Remove `<CartDrawer />` from `AppLayout` (`src/components/app-layout.tsx`), delete `src/components/ecommerce/cart-drawer.tsx`, and add `/cart` to `isPublicCatalog` in `src/components/app-layout.tsx`.
   - Update `HeaderCartButton` (`src/components/ecommerce/header-cart-button.tsx`) to link directly to `/cart`.
   - Update `addToCart` in `EcommerceContext` so it stays on the current page and shows a toast notification with a `View Cart` action button linking to `/cart`.
5. **Checkout Integration (`src/app/checkout/`):**
   - Update `useCheckoutController` (`src/app/checkout/hooks/use-checkout-controller.ts`) to check out `buyNowItem ? [buyNowItem] : selectedCartItems` (when not in `retryOrder` mode), and sync `appliedVoucher` with `EcommerceContext.appliedVoucherCode` (unless `retryOrder` is active).
   - Update `src/app/checkout/page.tsx` to replace the `"Cart Drawer (N)"` button with a link back to `/cart` (`Back to Cart (N)`), and distinguish an empty cart from having cart items with none selected (`No Items Selected for Checkout` + `Return to Cart`).

### Non-Goals
- Adding shipping/fulfillment method selectors inside `/cart` (fulfillment remains on `/checkout` per [2026-11-24-checkout-overhaul-design.md](file:///c:/Users/User-4090/Antigravity/BuilbotAI/docs/superpowers/specs/2026-11-24-checkout-overhaul-design.md)).
- Changing `SUPPORTED_VOUCHERS` rules, backend checkout server actions (`src/app/checkout-actions.ts`), or Firestore order schemas.
- Splitting the cart across multiple third-party sellers (BuildbotAI is a single storefront: Netcodex Computer Center).

### Anti-Goals
- No slide-over `CartDrawer` remaining mounted or auto-opening on `addToCart`.
- No clearing unselected items from `cart` when checking out selected items or clicking `Buy Now`.
- No components over 300 lines, no hardcoded single-theme colors, no neon gradient bars (`h-1 bg-gradient-to-r`), and no cyberpunk copywriting.

---

## 3. Constraints

- **UI Framework:** Mantine UI v8 (`Paper`, `Checkbox`, `Button`, `TextInput`, `Badge`, `Collapse`, `Divider`, `Group`, `Stack`, `Text`, `Title`, `ThemeIcon`) + Tailwind CSS v3.
- **Strict Light & Dark Mode:** Dual-theme surfaces (`bg-white/85 dark:bg-[#111722]`, `border-slate-200 dark:border-white/10`, `text-slate-900 dark:text-slate-100`).
- **Compact Surfaces & Mobile-First:** Inner bordered toolbars/sub-surfaces use `p-3` (`12px`); `< 640px` stacks to 1 column (`grid-cols-1 lg:grid-cols-12`); minimum interactive touch target height/size `44px` (`h-11` / `min-h-11`).
- **Code Architecture:** Zero business logic in UI components—encapsulate `/cart` view state and handlers in `src/app/cart/hooks/use-cart-controller.ts`, and keep each component under 300 lines.
- **Verification:** `npm run typecheck` and `npm run lint` must pass with zero errors/warnings.

---

## 4. Approaches Considered

- **Approach A (Chosen): Context-Owned Selection, Guest Merge, `Buy Now` Isolation & Voucher State + Modular `/cart` Route**
  - Store scoped, persisted `selectedCartItemIds` and `appliedVoucherCode` (plus isolated `buyNowItem` and guest-to-user merge) in `EcommerceContext`, build `/cart` with modular components + `useCartController`, populate `stock`/`originalPrice`/`productId` from catalog callers, and wire `useCheckoutController` to `buyNowItem ?? selectedCartItems` and `appliedVoucherCode`.
  - **Why:** Keeps cart selection, refresh/cross-tab persistence, guest-to-user handoff, `Buy Now` isolation, and `/cart` ↔ `/checkout` voucher sync single-sourced with zero stale handoffs.
- **Approach B (Rejected): Local `/cart` State + `sessionStorage` Handoff**
  - Would keep `EcommerceContext` smaller, **but** refreshing `/cart`, navigating back from `/checkout`, guest-to-user sign-in merges, and `Buy Now` isolation introduce fragile synchronization bugs.

---

## 5. Architecture & Component Design

### 5.1 `EcommerceContext` ([src/context/ecommerce-context.tsx](file:///c:/Users/User-4090/Antigravity/BuilbotAI/src/context/ecommerce-context.tsx))
- **Extended `EcommerceCartItem`:** Add optional `originalPrice?: number` and `stock?: number`.
- **New Scoped State & Storage:**
  - `selectedCartItemIds: string[]` (`buildbot_ecommerce_cart_selection_v1:${scope}`). On initial load when no selection key exists yet for a non-empty cart, select all in-stock items by default.
  - `appliedVoucherCode: string | null` (`buildbot_ecommerce_voucher_v1:${scope}`).
  - `buyNowItem: EcommerceCartItem | null` (stored in `sessionStorage` under `buildbot_ecommerce_buy_now_v1:${scope}` so page refreshes on `/checkout` keep the `Buy Now` checkout active; cleared when navigating to `/cart` or completing the order).
- **Guest-to-Signed-In Merge:**
  - Detect transition from `"guest"` to `"user:${uid}"` (either via `previousScopeRef.current === "guest"` or reading pending `"guest"` storage on user hydration).
  - Merge guest `cart` items into user `cart` (summing quantities for matching non-`custom-build` items up to `stock ?? 99`), union guest `selectedCartItemIds`, carry over guest `appliedVoucherCode` when the user scope has none, carry over `buyNowItem` if present in guest `sessionStorage`, and remove `"guest"` storage keys afterward.
- **Derived Values & Actions:**
  - `selectedCartItems`, `selectedCartCount`, `selectedSubtotal`, `isAllSelected`, `isPartiallySelected`.
  - `toggleCartItemSelection(id)`, `selectAllCartItems(selected)`, `removeSelectedFromCart()`.
  - `appliedVoucherCode`, `setAppliedVoucherCode(code)`.
  - `buyNowItem`, `clearBuyNowItem()`.
- **Updated Methods:**
  - `addToCart(item)`: Adds/increments item clamped to `item.stock ?? 99`, adds its ID to `selectedCartItemIds` (if in stock), never opens a drawer or navigates, and fires a toast notification with a `<ToastAction altText="View Cart" onClick={() => router.push('/cart')}>View Cart</ToastAction>`.
  - `buyNow(item)`: Sets `buyNowItem` directly (without modifying `cart` or `selectedCartItemIds`), clears `activeReceiptOrder`, and calls `router.push("/checkout")`.
  - `updateQuantity(id, quantity)`: Removes if `<= 0`; otherwise clamps to `Math.min(item.stock ?? 99, 99, quantity)` (and at least `1` when `stock > 0`).
  - `placeMockOrder(payload)`: If `buyNowItem` was checked out (matching `payload.items`), clears `buyNowItem` without altering `cart`, `selectedCartItemIds`, or `appliedVoucherCode` unless a voucher was used on `buyNowItem`; otherwise removes ordered item IDs (`payload.items`) from `cart` and `selectedCartItemIds` and resets `appliedVoucherCode` to `null`.
  - Remove `isCartOpen` / `setIsCartOpen`.

### 5.2 Dedicated `/cart` Route (`src/app/cart/`)
- **`src/app/cart/hooks/use-cart-controller.ts`:**
  - Clears any stale `buyNowItem` on mount so returning to `/cart` resumes selected-cart mode.
  - Encapsulates `useEcommerce()`, `useSiteSettings()`, `useUserProfile()`, `useToast()`, `useRouter()`.
  - Manages `expandedItems`, `voucherInput`, voucher validation via `SUPPORTED_VOUCHERS`, and `pricing` computed with `calculateAuthoritativeOrderTotals({ items: selectedCartItems, shippingMethod: "store_pickup", voucherCode: appliedVoucherCode })`.
  - `handleProceedToCheckout()`: Guards `selectedCartItems.length > 0`; if `!authUser`, redirects to `/signin?returnTo=/checkout`; otherwise clears `activeReceiptOrder` and pushes `/checkout`.
- **`src/app/cart/page.tsx`:**
  - Responsive header (`Shopping Cart` + item count badge + `Continue Shopping` link) and `grid-cols-1 lg:grid-cols-12 gap-6 items-start`.
  - Renders `CartEmptyState` when `cart.length === 0`, or left column (`CartToolbar` + `CartItemGroup`) and right sticky column (`CartOrderSummary`).
- **`src/app/cart/components/cart-toolbar.tsx`:**
  - `Paper` (`p-3`) with `Checkbox` (`SELECT ALL (${cartCount} ${cartCount === 1 ? "ITEM" : "ITEMS"})`, `indeterminate={isPartiallySelected}`) and `Button` (`DELETE`, disabled when `selectedCartItems.length === 0`).
- **`src/app/cart/components/cart-item-row.tsx`:**
  - Renders inside the `Fulfilled by Netcodex Computer Center` `Paper` card: checkbox (disabled if `stock === 0`), `OptimizedImage` thumbnail, title link (`/parts/${item.productId || item.id}` or `/pre-builts/${item.productId || item.id}`), metadata/low-stock badge (`N item(s) left` when `stock <= 5`), custom-build assembly checkbox & collapsible components list, original/discounted price + trash delete button, and `- [qty] +` stepper capped at `item.stock`.
- **`src/app/cart/components/cart-order-summary.tsx`:**
  - Sticky `Paper` matching the reference screenshot: `Order Summary`, `Subtotal (N items)`, `Shipping Fee` (`Calculated at checkout`), `Promotion` (when `discountAmount > 0`), voucher input + `Apply` + active voucher badge/remove (plus inline minimum-spend hint if an applied voucher drops below `minSubtotal`), `Total` + `VAT included, where applicable`, and full-width `Proceed to Checkout (N)` button.
- **`src/app/cart/components/cart-empty-state.tsx`:**
  - Empty cart `Paper` card with actions to `/builder`, `/pre-builts`, and `/parts`.

### 5.3 Catalog Callers, Navigation & Checkout Integration
- **Catalog & Product Callers:** Update `addToCart` / `buyNow` payloads in [public-parts-catalog.tsx](file:///c:/Users/User-4090/Antigravity/BuilbotAI/src/components/public-parts-catalog.tsx), [public-part-page.tsx](file:///c:/Users/User-4090/Antigravity/BuilbotAI/src/components/public-part-page.tsx), [prebuilt-system-card.tsx](file:///c:/Users/User-4090/Antigravity/BuilbotAI/src/components/prebuilt-system-card.tsx), [prebuilt-action-card.tsx](file:///c:/Users/User-4090/Antigravity/BuilbotAI/src/app/pre-builts/[id]/components/prebuilt-action-card.tsx), and [build-action-footer.tsx](file:///c:/Users/User-4090/Antigravity/BuilbotAI/src/components/build/build-action-footer.tsx) to include `productId`, `stock`, and `originalPrice` (where available) and drop `openDrawer` arguments.
- **[src/components/ecommerce/header-cart-button.tsx](file:///c:/Users/User-4090/Antigravity/BuilbotAI/src/components/ecommerce/header-cart-button.tsx):** Convert `ActionIcon` to `component={Link} href="/cart"`.
- **[src/components/app-layout.tsx](file:///c:/Users/User-4090/Antigravity/BuilbotAI/src/components/app-layout.tsx):** Remove `<CartDrawer />` import/render and add `pathname === '/cart'` to `isPublicCatalog`.
- **Delete [src/components/ecommerce/cart-drawer.tsx](file:///c:/Users/User-4090/Antigravity/BuilbotAI/src/components/ecommerce/cart-drawer.tsx).**
- **[src/app/checkout/hooks/use-checkout-controller.ts](file:///c:/Users/User-4090/Antigravity/BuilbotAI/src/app/checkout/hooks/use-checkout-controller.ts):**
  - Use `buyNowItem ? [buyNowItem] : selectedCartItems` for `displayItems`, `pricing`, and `createCheckoutOrder` (when not in `retryOrder` mode).
  - Sync `appliedVoucher` with `EcommerceContext.appliedVoucherCode` (unless `retryOrder` is active).
- **[src/app/checkout/page.tsx](file:///c:/Users/User-4090/Antigravity/BuilbotAI/src/app/checkout/page.tsx):**
  - Replace `"Cart Drawer (N)"` with `<Link href="/cart">` (`Back to Cart (${c.cart.length})`).
  - When `c.displayItems.length === 0`, show `No Items Selected for Checkout` (with a primary `Return to Cart` button) if `c.cart.length > 0`, or `Your Cart is Empty` if `c.cart.length === 0`.

---

## 6. Builder Calls Made & Left to the Builder

### Calls Made in This Spec (for Your Review)
- **Isolated `buyNowItem` state:** Kept `Buy Now` completely separate from `cart` and `selectedCartItemIds` so clicking `Buy Now` on a part already in your cart never merges quantities or overwrites `/cart` checkbox selections.
- **Checkout auth redirect:** On `/cart`, unauthenticated clicks on `Proceed to Checkout` route to `/signin?returnTo=/checkout` (instead of `usePublicFeatureAuth`, which hard-routes to `/builder`), matching `/checkout`'s existing redirect pattern.
- **Low-stock threshold & link fallback:** Low-stock badge triggers at `stock > 0 && stock <= 5` (`N item(s) left`), matching the screenshot's urgency style; product title links fall back to `item.productId || item.id` for both `/parts/...` and `/pre-builts/...`.
- **Voucher retention when unchecking items:** If an applied voucher's `minSubtotal` is no longer met after unchecking items on `/cart`, the discount evaluates to `₱0` and shows an inline minimum-spend note while keeping the voucher code active in case the customer re-checks items.
- **Shipping Fee display in `/cart`:** Shows `Calculated at checkout` (with a FREE In-Store Pickup note) since fulfillment method selection lives on `/checkout`.

### Left to the Builder
- Exact responsive layout polish and dark/light surface contrast for `CartToolbar`, `CartItemRow`, and `CartOrderSummary` across `< 640px` and `>= 1024px`.
- Verifying `npm run typecheck`, `npm run lint`, and live end-to-end cart/checkout flows at `http://localhost:9002/cart` and `http://localhost:9002/checkout`.

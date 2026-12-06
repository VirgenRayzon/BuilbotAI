# Checkout Page Overhaul — Design Specification

**Date:** 2026-11-24  
**Status:** Approved (Builder calls finalized)  
**Target Route:** `/checkout` ([src/app/checkout/page.tsx](file:///c:/Users/User-4090/Antigravity/BuilbotAI/src/app/checkout/page.tsx))

---

## 1. Intent & Why

Overhaul the `/checkout` experience to follow the user's Paint wireframe structure with Lazada's checkout card hierarchy as the visual reference, adapted cleanly to BuildbotAI's Mantine UI v8 design system (strict light/dark mode, mobile-first responsiveness, Philippine Peso formatting).

Specifically:
- Move fulfillment selection, pickup contact / delivery address, and cart items into a unified **Package card** on the left column so the customer sees *what* they are receiving, *how* they are receiving it, and *where/who* receives it in one cohesive flow.
- Move **Payment Methods** (`QR Ph`, `GCash`, `Maya` with official logos), **Voucher**, **Order Detail** breakdown, and the **Place Order** button into the right column.
- Remove PayMongo from `/checkout` and replace it with dedicated **QR Ph** and **Maya** simulated checkout flows alongside **GCash**, including a **QR Ph** modal that displays a real scannable QR code plus a **Simulate Payment Successful** button.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
1. **Left Column (`Package 1 of 1` Card):**
   - Header displaying `Package 1 of 1` on the left and `Fulfilled by Netcodex Computer Center` on the right.
   - **Fulfillment Method** as a 3-column horizontal card grid on desktop (collapsing to 1 column on mobile `< 640px`):
     - `In-Store Pickup` (FREE · Ready in 2–4 Hours · Cubao, QC)
     - `Same-Day Express` (₱550 · Same Day Before 8 PM · Grab / Lalamove / Transportify)
     - `Standard Nationwide` (₱250 · 3–5 Business Days · LBC Express / J&T)
   - Conditional **Crate & GPU Foam Protection** checkbox (`+₱350`) when a custom or prebuilt PC is in the cart and a courier delivery method is selected.
   - **Pickup Contact** (for `store_pickup`: full name, PH mobile number, and compact store pickup location summary) or **Delivery Address** (saved address cards + `Edit` / `Use New Address` inline form) directly below the fulfillment cards.
   - **Cart Items List** at the bottom of the Package card, showing for each item: thumbnail (`photo`), `name` (+ category/tier metadata), `price` (and remove-from-cart trash button), and `Qty: N`.
2. **Right Column (Payment & Order Summary Card):**
   - **Payment Methods** at the top with 3 stacked selectable cards using the user-supplied official logos:
     - **QR Ph** (`qrph_simulated`) — default selected method
     - **GCash** (`gcash_simulated`)
     - **Maya** (`maya_simulated`)
   - **Voucher** input + `Apply` button (with active voucher pill + remove link).
   - **Order Detail** cost breakdown: Subtotal (`N` Items), Shipping Fee (`FREE` or amount), Crate & Foam Protection (when active), Voucher Discount (when applied), Included 12% PH VAT, and Total.
   - **Place Order** primary CTA button at the bottom of the right column.
3. **First-Class Backend & State Support (`qrph_simulated`, `maya_simulated`):**
   - Persist accurate `paymentMethod` (`qrph_simulated`, `gcash_simulated`, `maya_simulated`) and `paymentReference` (`QRPH-...`, `GCASH-...`, `MAYA-...`) in Firestore, order notifications, audit logs, and confirmation receipts.
4. **QR Ph, GCash, and Maya Checkout Modals:**
   - **QR Ph Modal (`QrPhCheckoutModal`):** Uses the already-installed `qrcode` library to render a scannable QR code data URL for the order, displays the QR Ph logo, merchant, order number, reference ID, and total amount due, and provides a primary **Simulate Payment Successful** button (plus a **Cancel / Payment Failed** option).
   - **GCash & Maya Modals:** `SimulatedGcashModal` (or a generalized `SimulatedWalletModal` supporting both `gcash_simulated` and `maya_simulated`) displays the corresponding official logo, order summary, **Confirm & Pay**, and **Cancel** actions.

### Non-Goals
- Removing `cod`, `paymongo_simulated`, or `card_simulated` from historical `Order` types, Firestore reads, Admin order management, or PayMongo webhook endpoints. Existing orders remain typed and functional.
- Adding real payment gateway API integrations (all three checkout methods use `resolveSimulatedPayment`).
- Editing unrelated pages (`/profile`, `/admin`, `/builder`, `/parts`, `/pre-builts`).

### Anti-Goals
- No "View all methods >" link or drawer in the Payment Methods section.
- No PayMongo option or `SimulatedPaymongoModal` on `/checkout`.
- No Cash on Delivery (`cod`) option in the `/checkout` Payment Methods list.
- No components over 300 lines, no hardcoded single-theme colors, no neon gradient bars, and no cyberpunk copywriting.

---

## 3. Constraints

- **UI Framework:** Mantine UI v8 (`Paper`, `Modal`, `Button`, `TextInput`, `Radio`, `Badge`, `Group`, `Stack`, `Divider`) + Tailwind CSS v3.
- **Light & Dark Mode:** Strictly dual-theme (`bg-white/85 dark:bg-[#111722]`, `border-slate-200 dark:border-white/10`, `text-slate-900 dark:text-slate-100`).
- **Compact Modals & Surfaces:** Modal header and body padding strictly `12px` (`header: "... p-3"`, `body: "!p-3"`). Inner bordered sub-surfaces use `p-3` (`12px`).
- **Mobile-First & Touch Targets:** `< 640px` stacks to 1 column; interactive buttons and selectable cards have minimum height `44px` (`min-h-11` / `h-11`).
- **Verification:** `npm run typecheck` and `npm run lint` must pass with zero errors/warnings.

---

## 4. Approaches Considered

- **Approach A (Chosen): First-Class `qrph_simulated` & `maya_simulated` Payment Methods + Modular Checkout Layout**
  - Adds `qrph_simulated` and `maya_simulated` across `PaymentMethod`, `PAYMENT_METHOD_REGISTRY`, `order-expiration.ts`, `checkout-actions.ts`, `ecommerce-context.tsx`, and `checkout-constants.ts`, while disabling `paymongo_simulated` and hiding `cod` from `/checkout`.
  - **Why:** Keeps Firestore documents, confirmation receipts, notifications, and Order History accurate per payment method without overloading `gcash_simulated`.
- **Approach B (Rejected): UI-Only Overhaul Aliasing Everything to `gcash_simulated`**
  - Would leave backend types untouched, **but** every QR Ph and Maya order would be recorded as "GCash" in Firestore and notifications.

---

## 5. Architecture & Component Design

### 5.1 Static Brand Assets
Copy the user-provided logos into `public/images/payments/`:
- `public/images/payments/qr-ph.svg` (from `c:\Users\User-4090\Downloads\QR_Ph_Logo.svg`)
- `public/images/payments/maya.png` (from `C:/Users/User-4090/.gemini/antigravity/brain/58bf73b9-9d47-4970-82a7-db67acc1aebf/.user_uploaded/media_1795511353637_72374f07.png`)
- `public/images/payments/gcash.png` (from `C:/Users/User-4090/.gemini/antigravity/brain/58bf73b9-9d47-4970-82a7-db67acc1aebf/.user_uploaded/media_1795511353639_56920f35.png`)

### 5.2 Shared Types, Registry, Expiration & Server Actions
1. **[src/lib/types.ts](file:///c:/Users/User-4090/Antigravity/BuilbotAI/src/lib/types.ts):**
   - Extend `PaymentMethod` to:
     `'cod' | 'gcash_simulated' | 'maya_simulated' | 'qrph_simulated' | 'paymongo_simulated' | 'card_simulated'`.
2. **[src/lib/payment-methods.ts](file:///c:/Users/User-4090/Antigravity/BuilbotAI/src/lib/payment-methods.ts):**
   - Add `qrph_simulated` (`label: 'QR Ph'`, `shortLabel: 'QR Ph'`) and `maya_simulated` (`label: 'Maya'`, `shortLabel: 'Maya'`) to `PAYMENT_METHOD_REGISTRY` with `enabled: true`, `requiresSimulationStep: true`, `isSimulated: true`, `initialPaymentStatus: 'pending'`.
   - Set `paymongo_simulated.enabled = false` and `cod.enabled = false` (or expose a dedicated `CHECKOUT_PAYMENT_METHODS` list containing `qrph_simulated`, `gcash_simulated`, `maya_simulated` in that order so existing `cod` server logic like `switchOrderPaymentToCod` stays intact if referenced elsewhere while `/checkout` only shows QR Ph, GCash, and Maya).
   - Update `generateSimulatedPaymentReference` for `qrph_simulated` (`QRPH-...`) and `maya_simulated` (`MAYA-...`).
   - Update `getPaymentStatusInfo` for `qrph_simulated` (`Paid (QR Ph)`) and `maya_simulated` (`Paid (Maya)`).
3. **[src/lib/order-expiration.ts](file:///c:/Users/User-4090/Antigravity/BuilbotAI/src/lib/order-expiration.ts):**
   - Include `'qrph_simulated'` and `'maya_simulated'` in `computeOrderHoldExpiresAt` so pending QR Ph and Maya orders receive the standard 1-hour stock reservation hold.
4. **[src/app/checkout-actions.ts](file:///c:/Users/User-4090/Antigravity/BuilbotAI/src/app/checkout-actions.ts):**
   - Include `'qrph_simulated'` and `'maya_simulated'` in `createCheckoutOrderSchema`.
   - Update `processCheckoutInternal` initial notification titles/messages for `qrph_simulated` and `maya_simulated`.
   - Update `resolvePaymentOutcome` `gatewayName` mapping (`qrph_simulated` -> `"QR Ph"`, `maya_simulated` -> `"Maya"`, `gcash_simulated` -> `"GCash"`).
5. **[src/context/ecommerce-context.tsx](file:///c:/Users/User-4090/Antigravity/BuilbotAI/src/context/ecommerce-context.tsx):**
   - Extend `MockEcommerceOrder['paymentStatus']` union to also allow `"Paid (QR Ph)"` and `"Paid (Maya)"`.
6. **[src/app/checkout/checkout-constants.ts](file:///c:/Users/User-4090/Antigravity/BuilbotAI/src/app/checkout/checkout-constants.ts):**
   - Update `mapPaymentStatusLabel` to return `"Paid (QR Ph)"` for `qrph_simulated`, `"Paid (Maya)"` for `maya_simulated`, and `"Paid (GCash)"` for `gcash_simulated`.

### 5.3 Checkout Page & Modular UI Components
1. **[src/app/checkout/page.tsx](file:///c:/Users/User-4090/Antigravity/BuilbotAI/src/app/checkout/page.tsx):**
   - Renders the 2-column grid (`grid-cols-1 lg:grid-cols-12 gap-6 items-start`):
     - Left (`lg:col-span-7`): `CheckoutPackageCard` (single `Paper` card containing Package Header, `CheckoutFulfillmentSection`, `Divider`, `CheckoutAddressSection`, `Divider`, `CheckoutPackageItems`).
     - Right (`lg:col-span-5 lg:sticky lg:top-24`): `Paper` card containing `CheckoutPaymentSection` + `Divider` + `CheckoutOrderSummary` (Voucher, Order Detail breakdown, Place Order button).
   - Renders `QrPhCheckoutModal` when `pendingQrPhOrder` is set, and `SimulatedWalletModal` (for GCash / Maya) when `pendingWalletOrder` is set (removing `SimulatedPaymongoModal`).
2. **[src/app/checkout/components/checkout-fulfillment-section.tsx](file:///c:/Users/User-4090/Antigravity/BuilbotAI/src/app/checkout/components/checkout-fulfillment-section.tsx):**
   - Renders the 3 fulfillment options as a responsive horizontal card grid (`grid-cols-1 sm:grid-cols-3 gap-3`) matching the Paint layout (`In-Store Pickup`, `Same-Day Express`, `Standard Nationwide`) with Lazada-style selected border + check badge, price/FREE badge, courier, and ETA.
3. **[src/app/checkout/components/checkout-address-section.tsx](file:///c:/Users/User-4090/Antigravity/BuilbotAI/src/app/checkout/components/checkout-address-section.tsx):**
   - Remains directly below Fulfillment inside the left Package card: shows `Pickup Contact` (with compact store branch info) when `store_pickup` is active, or `Delivery Address` (saved address selector + inline form) for delivery methods.
4. **New `src/app/checkout/components/checkout-package-items.tsx`:**
   - Displays cart items at the bottom of the Package card matching Paint (`[photo] [name] [price] [qty]`) and Lazada: item thumbnail (`OptimizedImage`), name + category/tier/item-count summary, unit/line price, remove-from-cart trash button (`removeFromCart(item.id)`), and `Qty: N`.
5. **[src/app/checkout/components/checkout-payment-section.tsx](file:///c:/Users/User-4090/Antigravity/BuilbotAI/src/app/checkout/components/checkout-payment-section.tsx):**
   - Renders `Payment Methods` with **QR Ph**, **GCash**, and **Maya** stacked cards, each showing its logo image (`public/images/payments/...`), title + short subtitle, and right-aligned radio/check indicator. No "View all methods >" link.
6. **[src/app/checkout/components/checkout-order-summary.tsx](file:///c:/Users/User-4090/Antigravity/BuilbotAI/src/app/checkout/components/checkout-order-summary.tsx):**
   - Focused on Voucher input + `Apply` button, `Order Detail` breakdown (Subtotal, Shipping Fee, Crate Protection if > 0, Voucher Discount if > 0, Included 12% PH VAT, Total), and the bottom `Place Order` button (`Place Order · ₱...` or `Pay with QR Ph / GCash / Maya · ₱...`).
7. **[src/app/checkout/hooks/use-checkout-controller.ts](file:///c:/Users/User-4090/Antigravity/BuilbotAI/src/app/checkout/hooks/use-checkout-controller.ts):**
   - Default `paymentMethod` to `"qrph_simulated"`.
   - Expose `CHECKOUT_PAYMENT_METHODS` (`qrph_simulated`, `gcash_simulated`, `maya_simulated`).
   - Expose `removeFromCart` from `useEcommerce()`.
   - Remove PayMongo session/redirect handling; dispatch `pendingQrPhOrder` for `qrph_simulated` and `pendingWalletOrder` (with `method: "gcash_simulated" | "maya_simulated"`) for GCash and Maya.
   - Support retry payment on `CheckoutOrderConfirmation` for all three (`qrph_simulated`, `gcash_simulated`, `maya_simulated`).
8. **Payment Modals (`src/components/ecommerce/`):**
   - New `qrph-checkout-modal.tsx`: Generates a QR code image via `qrcode.toDataURL(...)` from the order payment payload (`orderNumber`, `paymentReference`, `totalPrice`), displays the `qr-ph.svg` logo, order details, scannable QR card, primary **Simulate Payment Successful** button (`resolveSimulatedPayment({ outcome: "success" })`), and **Cancel** button (`outcome: "failed"` or `"cancelled"`).
   - Update `simulated-gcash-modal.tsx` (or add `simulated-wallet-modal.tsx` and keep a thin wrapper if needed) to support both `gcash_simulated` (GCash logo, blue theme) and `maya_simulated` (Maya logo, emerald/green theme).

---

## 6. Left to the Builder

- Fine-tune typography, spacing, and logo sizing (`h-6`/`h-7` with `object-contain`) for crisp alignment across light and dark backgrounds (especially ensuring logos remain legible on dark surfaces — e.g., a subtle light badge pill behind dark/colored logos if needed in dark mode).
- Exact QR payload string encoded into the QR Ph matrix.
- Verify responsive behavior at mobile (`< 640px`) and desktop (`>= 1024px`) viewports against `http://localhost:9002/checkout`, plus `npm run typecheck` and `npm run lint`.

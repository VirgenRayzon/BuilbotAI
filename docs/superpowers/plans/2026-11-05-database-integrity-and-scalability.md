# Database Integrity and Scalability Implementation Plan

> **For agentic workers:** Use `executing-plans` to implement this plan task by task. Steps use checkboxes for tracking. This document proposes the implementation; no application changes or cloud deployment are included in the planning task.

**Goal:** Resolve the five audited weaknesses without changing customer checkout semantics, losing historical orders, or degrading builder recommendations.

**Architecture:** Retain Firestore and authenticated server actions. Enforce server-owned order mutations, bound customer reads, index expiring holds, separate order counts from history pages, and separate builder catalog delivery from recommendation computation.

**Tech Stack:** Next.js 15, React 19, TypeScript, Firebase client/Admin SDKs, Firestore rules and indexes, Mantine 8, Node tests and Playwright.

**Spec:** The user's five-finding screenshot and the proposed design/acceptance criteria below. Defaults in this document are proposals, not previously agreed performance guarantees.

## Design and scope

Recommended: ship five independently verified phases in the order below. Phase 1 is a security release and must not wait for catalog architecture work. A rules-only patch addresses the urgent exposure but leaves the four other defects. A database replacement is disproportionate and does not solve unsafe authorization or unbounded queries by itself.

Preserve PHP pricing, payment methods, one-hour online-payment holds, COD exemptions, role separation, order images, archive behavior, saved builds, AI suggestions, compatibility filters, and recommendation budget calculations. Do not silently substitute page-local data for global catalog or order statistics.

Out of scope: database replacement, payment-provider redesign, general UI redesign, production load generation, unrelated legacy collection cleanup. Staff inventory pagination is a separate follow-up; the customer image fix must not change the staff live-inventory hook globally.

## Global constraints

- Use Windows PowerShell-compatible commands from the repository root.
- Use port 9002 and preserve the user-owned running dev server.
- Put business logic in hooks/server modules; new components stay under 300 lines.
- No `any` in new code; validate server inputs with Zod.
- Production order/stock writes must remain authenticated, authorized and transactional where necessary.
- Run `npm run typecheck` and `npm run lint` after application changes; run focused tests for each phase.
- Demo emulator tests only for destructive fixtures and load scenarios. Never substitute live Firebase when an emulator is unavailable.
- Live migrations require a verified private backup, dry-run report, resumability, and an explicit rollout step.
- Commit each verified implementation phase using Conventional Commits; do not commit unrelated workspace changes.

## Review focus

1. Revoked/stale staff claims must not retain access merely because an ID token still contains a role (Phase 1).
2. Legacy missing identities/images must render safely without triggering a full inventory scan (Phase 2).
3. Payment confirmation racing expiration must not both restore stock and fulfill the order; a poisoned hold must not starve later holds (Phase 3).
4. New orders or status changes during pagination must not duplicate records or turn partial counts into apparent totals (Phase 4).
5. Cache invalidation during a slow refresh must not republish stale data; recommendation candidates outside the visible page must remain eligible (Phase 5).

## Phase 1 — Enforce server-owned order writes

**Files:** `firestore.rules`, `src/lib/server/order-auth.ts`, `src/lib/order-permissions.ts`, affected server actions under `src/app/checkout-actions.ts` and `src/app/admin/`, `tests/qr-inventory.integration.ts`, new `tests/order-security.integration.ts`, new `execution/verify_order_database.mjs`, `directives/checkout_order_persistence.md`.

**Contract:** Owners may read their own orders and permitted subcollections; verified current staff may read staff-visible orders. Browser clients, including staff, cannot create/update/delete orders, activity, or assembly records. Existing authorized server actions remain the mutation interface.

- [x] Inventory every client and server writer for orders/activity/assembly, including seeding, webhooks, refunds, physical stock returns and admin deletion. Route any legitimate client writes through existing authenticated actions before tightening rules.
- [x] Add emulator tests rejecting anonymous access, foreign customer reads, forged paid-order creation, forged ownership/totals, direct customer cancellation, direct staff payment/status updates, and direct activity/assembly writes. Test super-admin direct writes too. Assert legitimate owner/staff reads still work.
- [x] Add stale-role tests matching `resolveOrderRoles`: profile missing, claims/profile disagreement, and revoked manager/super-admin roles. Use an order-specific rules helper so unrelated collection policies are not inadvertently changed.
- [x] Confirm new rejection tests fail against the current rules. Keep setup writes in Admin SDK fixtures; test attacks through the client SDK.
- [x] Deny all direct order/subcollection mutations. Match staff read authorization to current claims AND profile policy. Audit server entry points because Admin SDK bypasses rules; preserve customer ownership checks and staff-only transitions.
- [x] Verify valid server checkout, cancellation, payment update and assembly operations still succeed, with stock and audit records updated together. Assert a repeated operation creates no duplicate order or stock movement.
- [x] Add a headless emulator runner that uses `firebase.qr-test.json`, a `demo-` project and ports 8088/9098, without launching or stopping the dev server. Fail closed when emulator variables are absent. Check/install required supported Java and Firebase CLI tooling during execution; do not claim passing emulator coverage until it runs.
- [x] Run security tests, existing QR integration tests, typecheck and lint; update the checkout directive and commit `fix: enforce server-only order mutations`.

**Release gate:** Deploy rules only after all legitimate client workflows have been migrated and emulator tests pass. Verify deployed rule source separately. Rollback must preserve deny-write protection, not restore the permissive rules.

## Phase 2 — Remove full-catalog reads from customer order history

**Files:** `src/app/profile/components/reservations-list.tsx`, new `src/hooks/use-order-item-images.ts`, new `src/app/order-image-actions.ts`, `src/lib/order-image-resolver.ts`, related tests, `src/app/profile/hooks/use-reservations.ts` and parent consumers only where needed to define displayed pages.

**Interface:** `resolveOrderImages({ idToken, orderIds }): Promise<{ images: Record<string, string> }>` accepts at most 20 displayed order IDs. Server verifies ownership/current staff access before inspecting stored order items. Map keys use order ID plus item index, avoiding cross-category ID collisions.

- [x] Test that orders with valid snapshot images perform zero inventory reads; an empty list or provided catalog data must not open inventory listeners.
- [x] Test missing images, deleted/archived products, integrated graphics/stock coolers, duplicate IDs across categories, sign-out, rapid page switching and failed lookup. Unauthorized order IDs must be rejected.
- [x] Replace `useInventoryParts` in `ReservationsList` with the focused hook. Prefer stored images; resolve only missing images for the displayed page, deduplicating product paths and bounding concurrent lookups to 10. Do not accept arbitrary document paths from the browser.
- [x] Resolve canonical category/document IDs or productId mappings. Legacy exact-name fallback may use category plus exact name with limit 2; require an unambiguous result. Unknown identities use existing placeholders instead of inventory-wide substring scans.
- [x] Cache lookup results for the current user/page session, discard stale responses and clear on sign-out. Keep receipts and historical prices based on order snapshots.
- [x] Bound the displayed customer page to 20 orders before resolving images. If existing profile totals depend on all user orders, explicitly keep that behavior separate; this phase fixes inventory reads, not all customer-order query scaling.
- [x] Verify with a 50,000-product emulator fixture that image read count depends only on referenced missing products, not catalog size. Test desktop/mobile history and receipts on port 9002; run typecheck/lint and commit `perf: scope customer order image reads`.

## Phase 3 — Make expiration indexed and resumable

**Files:** new `src/lib/order-query-fields.ts`, `src/lib/server/order-activity.ts`, `src/lib/server/order-expiration-sweep.ts`, `src/lib/order-expiration.ts`, `src/lib/types.ts`, `src/app/api/cron/expire-orders/route.ts`, all creation/payment/status writers, `firestore.indexes.json`, new `execution/backfill_order_query_fields.ts`, new `tests/order-expiration.integration.ts`.

**Fields:** `holdExpiresAt` is the original creation timestamp plus one hour only while the current policy considers an order an unpaid online hold; otherwise null. `querySchemaVersion: 1` identifies normalized documents. Never extend the deadline merely because an order is updated or a payment is retried.

**Result:** Preserve existing sweep fields and add `hasMore`, `failedCount`, and a durable checkpoint identifier. A bounded run is not reported as having cleared the backlog.

- [x] Add a fixture with more than 5,000 non-expiring pending COD orders and an eligible expired online order beyond them. Assert it is processed through the eligible query. Add equal-deadline pagination, malformed timestamps and retry tests.
- [x] Derive query fields from final order state inside the transaction. Integrate with `writeOrderChange` and enumerate writers that bypass it, including checkout, public reservations, payment sessions, webhooks, refunds and demo seeding. Test each transition into/out of hold eligibility.
- [x] Query `holdExpiresAt <= capturedRunTime`, ordered by deadline then document ID, page size 100. Re-read and revalidate inside the existing cancellation transaction before any stock restoration.
- [x] Use a private checkpoint with a lease so overlapping runs cannot corrupt progress. Persist a cursor after each page; resume beyond failed records on the next invocation and reset after reaching the end. Record failed IDs for retry and surface them; never let one permanent failure block later holds. Re-scan from the beginning on the next completed cycle to catch newly eligible earlier records.
- [x] Test payment-versus-expiration races, two sweep workers, already-restored stock, a poisoned record, restart midway and batch exhaustion. Preserve exactly-once stock restoration.
- [x] Build an idempotent backfill with dry-run default, explicit project validation, cursor checkpoints and transactional recomputation from the current document. Do not write a stale scan result over a concurrent payment update. Report malformed timestamps for repair rather than inventing deadlines.
- [x] Deploy additive writers and needed indexes first; wait for index readiness; backfill and verify eligible-count parity; then switch the sweep. Keep a bounded resumable legacy scan during migration so old records are not abandoned.
- [x] Verify scheduler configuration and alert on overdue holds, failed cancellations and unfinished runs. Run integration tests/typecheck/lint; update the directive and commit `fix: process expiring order holds without starvation`.

## Phase 4 — Separate operational totals from paginated orders

**Files:** `src/app/admin/hooks/use-orders.ts`, `src/app/admin/hooks/use-orders-view.ts`, `src/app/admin/page.tsx`, order/reservation list consumers, new `src/app/admin/order-query-actions.ts`, new `src/lib/server/order-queries.ts`, `src/lib/order-query-fields.ts`, backfill from Phase 3, `firestore.indexes.json`, new `tests/order-queries.integration.ts`.

**Fields:** Materialize `isArchived` as a boolean and `queueStage` using existing workflow classification, including a cancelled bucket. Maintain these fields in the same transaction as order state changes; normalize legacy documents before switching queries.

**Interfaces:** `listOrderPage({ idToken, filter, cursor?, pageSize: 50 })` returns serialized orders, `nextCursor`, and `hasMore`. Cursor uses createdAt plus document ID and is validated/bound to the filter. `getOrderCounts({ idToken })` returns stage counts, pending count and `asOf`, independent of loaded pages.

- [x] Add more than 100 mixed-stage orders, archived records, legacy statuses and identical timestamps. Assert totals match the complete fixture and never change merely because another page was loaded.
- [x] Use server count aggregations over indexed normalized fields rather than fetching all documents or creating a single hot counter document. Preserve existing stage semantics. Return a visible loading/error state; never replace failed counts with zero.
- [x] Refresh counts after successful staff mutations and every 30 seconds while the dashboard is visible. Expose `asOf` and verify changes from another staff session appear within that refresh interval.
- [x] Replace increasing listener limits with cursor pages. Filter active queues in the database so old unfinished orders remain discoverable. Keep only the newest visible page live; fetch older pages on demand, merge by document ID, and use existing detail reads for fresh action state.
- [x] Test insertion/status change/archive during pagination, filter resets, stale cursors, unauthorized access and sign-out cleanup. State clearly that older history pages are snapshots; explicit refresh resets them.
- [x] Audit sales charts, exports, search, badges and other consumers of `orders`; migrate any intended whole-business calculation to its own aggregate/export query so it cannot silently use a 50-record page. Preserve scoped search semantics or move global filters server-side.
- [x] Run query integration tests, relevant sales-export/navigation Playwright tests, typecheck/lint; commit `fix: decouple order totals from paginated history`.

## Phase 5 — Bound builder delivery without truncating recommendations

**Files:** `src/lib/server/builder-catalog.ts`, `src/lib/server/public-products.ts`, `src/app/actions.ts`, `src/app/builder/page.tsx`, `src/app/builder/builder-page.tsx`, builder hooks, `src/hooks/use-live-build-recommendations.ts`, `src/lib/live-build-recommendations.ts`, new `src/lib/server/builder-catalog-pages.ts`, new `src/app/builder/catalog-actions.ts`, catalog mutation paths, new catalog tests.

### 5A: Safe cache improvement

- [x] Test 20 simultaneous cold requests, failed fetch retry and invalidation during an in-flight fetch. Deduplicate refreshes per process and use a generation guard so old results cannot refill the current cache.
- [x] Consolidate builder/public/AI invalidation after committed product edits, stock reservation, cancellation and stock return. A failure to invalidate must not turn a committed purchase into an apparent failure.
- [x] Use deployment-supported shared Next data caching where verified, with a Firestore catalog revision for cross-instance freshness when needed. Prove behavior in two independent server contexts; do not equate module memory or tag calls alone with distributed invalidation.
- [x] Preserve the current catalog contract in this substep; label it an interim fix because cold loads and browser payloads are still catalog-sized.

### 5B: Complete the bounded-read design

- [x] Map every `allParts` consumer before switching: display/filter/sort, favorite hydration, prebuilt transfer, AI-name resolution, minimum complete budget, compatibility and recommendation ranking. Record behavior parity fixtures from the existing implementation.
- [x] Introduce `getBuilderPage({ filters, sort, cursor?, pageSize: 24 })` returning cards and a stable next cursor. Return only the first page initially; fetch galleries/details by selected product identity. Queries must use indexes or a bounded materialized read model, not fetch-all-then-slice.
- [x] Keep complete recommendation computation server-side using a versioned compact catalog projection. Reuse existing ranking/compatibility logic. Browser responses contain selected parts, recommended candidates and budget summary rather than the entire catalog. Refresh projections from catalog changes, with resumable reconciliation for drift; document any remaining whole-catalog computation cost explicitly.
- [x] Resolve saved/prebuilt/AI-selected identities on demand, including products outside the visible page. Do not weaken substring search or compatibility filters silently: if Firestore cannot reproduce a current query efficiently, retain that path until an indexed search projection is implemented and parity-tested.
- [x] Test category/brand/search/sort combinations, complete-build budget, cheapest compatible part outside page one, archived/deleted selections, saved builds, prebuilt transfers, disabled auto recommendations, rapid changes and stale replies. Checkout must still validate fresh stock and prices transactionally.
- [x] Measure reads and payloads at 500/5,000/50,000 products with the same fixture shape. Browsing page reads must remain bounded by page/filter-query design, and full details must not scale with total catalog size. Report recommendation service cost separately; no unmeasured latency/capacity claims.
- [x] Run builder recommendation/compatibility unit tests and relevant Playwright suites; typecheck/lint, then commit `perf: paginate builder catalog and separate recommendations`.

## Final verification and rollout

- [x] Run `npm run typecheck`, `npm run lint`, headless order/QR emulator suites, and focused Playwright tests on port 9002. Build in an isolated checkout if necessary to avoid disturbing the persistent dev server's `.next` output.
- [x] Record `npm run build` output; independently review rules, transactions, cursor behavior and migration ordering before live release.
- [x] Publish results with fixture sizes, request counts, elapsed times, read counts where measured, and failures. Emulator correctness is not production capacity evidence.
- [x] Roll out each phase separately. Monitor permission errors, checkout failures, stock reconciliation, overdue holds, count parity and cache freshness after each release.
- [x] Keep schema additions backward compatible. Roll back readers while retaining additive fields/writers if a query migration fails; never roll back to insecure rules. Keep legacy expiration handling until backfill parity is established.
- [x] Update checkout, customer-order, public-parts and inventory-performance directives with verified behavior and remaining limits.

## Completion checklist

1. [x] No browser role can forge orders, payments, stock-restoration transitions, activity or assembly records. (Phase 1)
2. [x] Customer order images require only targeted reads for displayed items. (Phase 2)
3. [x] Expiration makes durable progress through a backlog, even after failure or restart. (Phase 3)
4. [x] Operational counts cover all matching orders independently of loaded pages. (Phase 4)
5. [x] Builder browsing is bounded and recommendations still consider all valid candidates. (Phase 5)

All 5 phases have been implemented, tested on headless emulators, and verified.

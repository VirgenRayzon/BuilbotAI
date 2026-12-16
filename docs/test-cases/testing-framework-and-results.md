# Testing Framework, Execution Plan & Results — BuildbotAI

**Target App:** BuildbotAI (`http://localhost:9002/`)  
**Execution Date:** 2026-12-06  
**Overall Automated Suite Status:** `npm run typecheck` (Pass), `npm run lint` (Pass), `npm run build` (Pass — 45/45 static pages), Unit Tests (`56/56` Pass), Server/Integration Tests (`41/41` Pass)  
**Live Browser Status:** **Blocked** — Chrome remote debugging unavailable (`DevToolsActivePort` missing at `C:\Users\Rayzon\AppData\Local\Google\Chrome\User Data\DevToolsActivePort`).  
**Related Manual Page Test Cases:** [all-pages-manual-test-cases.md](./all-pages-manual-test-cases.md)

---

## Scope Execution Summary (What Was Done, Checked, and Tested)

### 1. Unit Testing — **Passed (`56/56` tests in `2713.17 ms`)**
Executed all 8 isolated unit test files using `npx tsx --test` (`node:test`), alongside static verification (`npm run typecheck`, `npm run lint`, and `npm run build`, which built `45/45` static pages):
- `src/app/admin/hooks/use-orders-listener.test.ts` *(5/5 passed)*: Order head query bounds (`limit(25)`, `createdAt` desc), paged order deduplication by ID, stage count statistics, head refresh triggers, and auth fetch triggers.
- `src/lib/admin-inventory-query.test.ts` *(3/3 passed)*: `adminInventoryQuerySchema` defaults/parsing and `usesLegacyInventorySearch` flags for multi-word, filtered, and empty queries.
- `src/lib/analytics-rollups.test.ts` *(8/8 passed)*: Daily (`YYYY-MM-DD`) and monthly (`YYYY-MM`) revenue bucket increments, `applyOrderAnalyticsDeltaInTx` idempotency by `eventKey`, partial refunds, paid-to-unpaid reversals, unpaid cancellations, Firestore read-before-write transaction ordering, and UTC label formatting.
- `src/lib/catalog-meta.test.ts` *(10/10 passed)*: `deriveSearchTokens` prefix generation and 40-token cap, `CatalogMetaSchema` validation/rejection rules, `getCatalogMeta` defaults, and `bumpCatalogMetaVersion` facet updates.
- `src/lib/inventory-query-fields.test.ts` *(5/5 passed)*: Token normalization, longest-token extraction, `deriveInventoryQueryFields` (`inventoryQueryVersion: 1`, `searchKeywordsVersion: 2`), zero-stock/archived handling, and selection normalization.
- `src/lib/order-expiration.test.ts` *(8/8 passed)*: COD hold exclusion, 60-minute expiry for online payment methods (`gcash_simulated`, `paymongo_simulated`, `card_simulated`), invalid input handling, Firestore-like Timestamp parsing, and backfill drift helpers.
- `src/lib/prebuilt-summaries.test.ts` *(8/8 passed)*: Component summary building (including stock cooler and integrated GPU), part ID deduplication, `syncPrebuiltSummariesForPart` price/stock/archive updates and zero-write no-ops, paging filters, and dual-channel RAM status handling.
- `src/lib/ttl-policies.test.ts` *(9/9 passed)*: `TTL_DAYS` retention windows, `computeExpiresAt` offsets and forbidden-collection rejections, `isExpiredAt`, recommendation/SHA-256 critique cache keys, `firestore.indexes.json` TTL overrides, and notification pruning (`.offset(maxKeep).limit(50)`).

### 2. Integration Testing — **Passed (`41/41` tests in `2057.03 ms`)**
Executed all 8 server-side and multi-module integration test files via `npx tsx --test` (using simulated/mocked Firestore contexts where applicable rather than mutating live Firebase):
- `src/lib/server/admin-order-queries.test.ts` *(7/7 passed)*: Staff token enforcement, `AdminOrderQuerySchema` bounds, indexed query construction, cursor stability across pages 1–2, legacy pre-backfill order compatibility, payment/refund filtering, and Firestore `Timestamp` serialization.
- `src/lib/server/ai-route-auth.test.ts` *(6/6 passed)*: `getAiClientFingerprint` (`x-real-ip` and rightmost `x-forwarded-for` IP), `401` on invalid Bearer tokens or disallowed guest calls, `429` rate limiting on bursts exceeding `maxPerMinute`, and valid user token/TTL handling.
- `src/lib/server/audit-log-queries.test.ts` *(7/7 passed)*: `listUserAuditLogsPage` (`userId == decoded.uid` isolation, token rejection, date/scope filters) and `listStaffAuditLogsPage` (non-staff rejection, filters, count, stable `nextCursor`).
- `src/lib/server/catalog-cache.test.ts` *(3/3 passed)*: `VersionedServerCache` cross-instance sync on remote version bumps, `maxCheckStalenessMs` window behavior, and `invalidateLocal` forced reloads.
- `src/lib/server/catalog-queries.test.ts` *(1/1 passed)*: Multi-page paginated search traversal with intermediate refinement returning non-overlapping results.
- `src/lib/server/popularity-writer.test.ts` *(5/5 passed)*: Duplicate path increment aggregation, ignoring non-positive deltas, batch Firestore updates, empty no-op, and non-fatal error catching on simulated Firestore failures.
- `tests/multi-instance-cache-coherence.test.ts` *(6/6 passed)*: Multi-instance cache warming, price/stock (`inStock`) propagation across simulated instances via `VersionedInventoryStore`, staleness convergence, and concurrent request coalescing.
- `tests/sales-export.spec.ts` *(6/6 passed)*: `validateSalesExportParams` date/format validation, 250-doc `startAfter` cursor paging with `maxOrders` safety cap, and `aggregateExportRevenueData` revenue totals.

### 3. System / End-to-End (E2E) Testing — **Blocked / Not run**
- Invoked the browser verifier twice to run read-only live checks against `http://localhost:9002/` covering `/`, `/parts`, `/pre-builts`, `/signin`, `/system-access`, the signed-out `/admin` route guard redirect, and desktop (`1280×800`) / mobile (`375×812`) viewports.
- Both runs were **Blocked** before reaching the app because Chrome remote debugging was unavailable (`DevToolsActivePort` missing at `C:\Users\Rayzon\AppData\Local\Google\Chrome\User Data\DevToolsActivePort`).
- Authenticated E2E journeys (`/builder`, `/parts/{id}`, `/profile`, `/ai-build-advisor` `TC-017-P`, and `/admin` + `/admin/prebuilt-builder`) remain **Not run**, pending Chrome remote debugging on port `9002` and Firebase write approval.

### 4. User Acceptance Testing (UAT) — **Not run**
- Checked release and acceptance expectations in [turnover-readiness-plan.md](../turnover-readiness-plan.md) and [all-pages-manual-test-cases.md](./all-pages-manual-test-cases.md).
- Live owner/end-user walkthrough of customer PC building (`USD × 60` PHP pricing, reservations, saved builds) and staff order/inventory fulfillment on `http://localhost:9002/` has **Not run**, as it requires an active browser session and owner sign-off.

---

## 1. By Scope (Testing Levels)

### 1.1 Unit Testing

| ID | Target / Suite | Scope | Command / Method | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| UT-01 | `src/app/admin/hooks/use-orders-listener.test.ts` | Order head query config, paging merge, stage stats, auth fetch trigger | `npx tsx --test` | All hook helper assertions pass | 5/5 passed | **Pass** |
| UT-02 | `src/lib/admin-inventory-query.test.ts` | Admin inventory query schema & legacy search flag | `npx tsx --test` | Schema parsing and search flags pass | 3/3 passed | **Pass** |
| UT-03 | `src/lib/analytics-rollups.test.ts` | Revenue deltas, refunds, cancellations, read-before-write tx ordering, UTC labels | `npx tsx --test` | All rollup & transaction invariants pass | 8/8 passed | **Pass** |
| UT-04 | `src/lib/catalog-meta.test.ts` | Search tokens, `CatalogMetaSchema`, `getCatalogMeta`, `bumpCatalogMetaVersion` | `npx tsx --test` | Token bounds and schema validation pass | 10/10 passed | **Pass** |
| UT-05 | `src/lib/inventory-query-fields.test.ts` | Search query token parsing, derived query fields, selection normalization | `npx tsx --test` | Query field derivation & sorting pass | 5/5 passed | **Pass** |
| UT-06 | `src/lib/order-expiration.test.ts` | COD exclusion, 60-min hold expiry, Timestamp handling, backfill drift helpers | `npx tsx --test` | All expiration calculations pass | 8/8 passed | **Pass** |
| UT-07 | `src/lib/prebuilt-summaries.test.ts` | Prebuilt component summaries, stock sync, paging schema, dual-channel RAM status | `npx tsx --test` | Summary sync and paging filters pass | 8/8 passed | **Pass** |
| UT-08 | `src/lib/ttl-policies.test.ts` | TTL retention days, `computeExpiresAt`, cache keys, `firestore.indexes.json` TTL, pruning | `npx tsx --test` | All 9 retention & cache key checks pass | 9/9 passed (Total unit run: **56/56 passed** in `2713.17 ms`) | **Pass** |

### 1.2 Integration Testing

| ID | Target / Suite | Modules Integrated | Command / Method | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| IT-01 | `src/lib/server/admin-order-queries.test.ts` | Auth token checks + Firestore query paging + Timestamp serialization | `npx tsx --test` | Non-staff rejected; cursor & filters work | 7/7 passed | **Pass** |
| IT-02 | `src/lib/server/ai-route-auth.test.ts` | Proxy IP fingerprinting + Bearer token verification + rate limiter + TTL | `npx tsx --test` | 401/429 enforcement & valid user pass | 6/6 passed | **Pass** |
| IT-03 | `src/lib/server/audit-log-queries.test.ts` | User/staff token auth + scoped audit log paging | `npx tsx --test` | Scope isolation & stable cursors pass | 7/7 passed | **Pass** |
| IT-04 | `src/lib/server/catalog-cache.test.ts` | `VersionedServerCache` + remote version sync + local invalidation | `npx tsx --test` | Remote version bumps invalidate local cache | 3/3 passed | **Pass** |
| IT-05 | `src/lib/server/catalog-queries.test.ts` | Paginated search traversal + refinement | `npx tsx --test` | Complete non-overlapping page traversal | 1/1 passed | **Pass** |
| IT-06 | `src/lib/server/popularity-writer.test.ts` | Popularity aggregation + Firestore batch update + error resilience | `npx tsx --test` | Batch updates succeed; errors caught safely | 5/5 passed (expected simulated error logged) | **Pass** |
| IT-07 | `tests/multi-instance-cache-coherence.test.ts` | `VersionedInventoryStore` across multiple simulated server instances | `npx tsx --test` | Price/stock updates propagate across instances | 6/6 passed | **Pass** |
| IT-08 | `tests/sales-export.spec.ts` | Sales export parameter validation + 250-doc cursor paging + revenue aggregation | `npx tsx --test` | Validation, paging, and totals pass (Total server/integration run: **41/41 passed** in `2057.03 ms`) | 6/6 passed | **Pass** |

### 1.3 System / End-to-End (E2E) Testing

| ID | Flow / Journey | Route(s) | Method | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| E2E-01 | Public discovery & catalog browse | `/`, `/parts`, `/pre-builts` | Browser automation (headless Chrome) | Pages render, search filters work, detail routes open | Chrome DevTools unreachable (`DevToolsActivePort` missing) | **Blocked** |
| E2E-02 | Customer auth, compatibility builder & reservation | `/signin`, `/builder`, `/parts/{id}`, `/profile` | Browser automation (with authorized test account) | Valid build saves; incompatible CPU/mobo blocked; reservation created | Not executed (requires live browser + Firebase write approval) | **Not run** |
| E2E-03 | AI Build Advisor recommendation flow (`TC-017-P` re-check) | `/ai-build-advisor` | Browser automation | Valid PHP budget produces compatible build summary | Not executed | **Not run** |
| E2E-04 | Staff sign-in & Admin management | `/system-access`, `/admin`, `/admin/prebuilt-builder` | Browser automation (`manager@test.com`, `admin@test.com`) | Role tabs, stock, and order controls work per role | Not executed | **Not run** |

### 1.4 User Acceptance Testing (UAT)

| ID | Acceptance Criterion | Owner / Reviewer | Verification Basis | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| UAT-01 | Customer PC building & PHP pricing (`USD × 60`) accuracy | Product Owner / Client | Live walkthrough on `http://localhost:9002/` or staging | End-to-end build & checkout match business expectations | Pending browser/live sign-off | **Not run** |
| UAT-02 | Staff order fulfillment, inventory, and turnover readiness | Product Owner / Staff | Admin order cards & release checklist (`docs/turnover-readiness-plan.md`) | Owner signs off on release record | Pending execution | **Not run** |

---

## 2. By Purpose (Functional vs. Non-Functional)

### 2.1 Smoke Testing

| ID | Check | Target | Method | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| SMK-01 | Landing page boot & render | `http://localhost:9002/` | Browser subagent | Page loads cleanly with 0 uncaught console/page errors | Chrome DevTools unreachable (`DevToolsActivePort` missing) | **Blocked** |
| SMK-02 | Public catalogs boot | `/parts`, `/pre-builts` | Browser subagent | Catalogs render items/controls without errors | Chrome DevTools unreachable | **Blocked** |
| SMK-03 | Auth entry pages boot | `/signin`, `/system-access` | Browser subagent | Sign-in forms render cleanly | Chrome DevTools unreachable | **Blocked** |

### 2.2 Sanity Testing

| ID | Target Area | Focus | Method | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| SAN-01 | Admin Orders UI (`src/app/admin/components/orders/*`) | `order-card`, `order-card-controls`, `order-card-fulfillment-stepper`, `order-card-items-list`, `order-history-modal` | Typecheck + Lint + live `/admin` inspection | Zero type/lint errors; controls & stepper render cleanly | `typecheck` & `lint` passed; live UI check not run | **Partial** |
| SAN-02 | AI Build Advisor compatibility (`TC-017-P`) | ATX motherboard vs case size compatibility error recorded on 23 Oct 2026 | Live `/ai-build-advisor` request | Valid build returns compatible parts without case/mobo error | Not run in this session | **Not run** |

### 2.3 Regression Testing

| ID | Gate / Suite | Command | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- | --- |
| REG-01 | TypeScript strict typecheck | `npm run typecheck` (`tsc --noEmit`) | Exit code `0`, 0 errors | Exit code `0`, 0 errors (`15s`) | **Pass** |
| REG-02 | ESLint / Next.js lint rules | `npm run lint` (`next lint`) | Exit code `0`, 0 warnings/errors | Exit code `0`, `No ESLint warnings or errors` (`17s`) | **Pass** |
| REG-03 | Full `node:test` unit + integration suite | `npx tsx --test` across all 16 `.test.ts` / `.spec.ts` files | All 97 tests pass | **97/97 passed** (56 unit + 41 server/integration), 0 failed | **Pass** |
| REG-04 | Production build check | `npm run build` | Exit code `0` | Exit code `0` (`Compiled successfully in 41s`, `45/45` static pages, `105` knowledge sections cached) | **Pass** |

### 2.4 Performance & Load Testing

| ID | Check | Target | Method | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| PRF-01 | Server/cache multi-instance coalescing & staleness | `tests/multi-instance-cache-coherence.test.ts` | Automated test (`npx tsx --test`) | Concurrent requests coalesce to single DB fetch | 6/6 cache coherence tests passed | **Pass** |
| PRF-02 | Catalog & landing page client load latency | `/`, `/parts`, `/pre-builts` | Browser timing / DevTools | Fast LCP, no blocking layout shifts | Not run (browser blocked) | **Not run** |
| PRF-03 | Bounded Firebase emulator load test | Catalog & order queries | Emulator load script | Stable query latency & bounded reads | Not run | **Not run** |

### 2.5 Stress Testing

| ID | Check | Target | Method | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| STR-01 | AI endpoint rate-limit burst enforcement | `src/lib/server/ai-route-auth.test.ts` | Automated burst simulation | Unauthenticated bursts exceeding `maxPerMinute` return HTTP `429` | Passed (`ai-route-auth.test.ts`) | **Pass** |
| STR-02 | Sales export safety upper bound | `tests/sales-export.spec.ts` | Automated paging test | Traverses in 250-doc pages and bounds total orders to `maxOrders` | Passed (`sales-export.spec.ts`) | **Pass** |
| STR-03 | High-concurrency server stress / recovery | Next.js server (`http://localhost:9002/`) | Load/stress runner | Graceful degradation & clean recovery | Not run | **Not run** |

### 2.6 Security Testing

| ID | Check | Target | Method | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| SEC-01 | AI route auth, IP spoofing & token rejection | `src/lib/server/ai-route-auth.test.ts` | Automated unit/integration | Invalid Bearer tokens & unauth private calls return `401`; rightmost proxy IP used | Passed (6/6) | **Pass** |
| SEC-02 | Staff & user query authorization isolation | `admin-order-queries.test.ts`, `audit-log-queries.test.ts` | Automated server tests | Non-staff tokens rejected; user logs strictly scoped to `decoded.uid` | Passed | **Pass** |
| SEC-03 | Signed-out `/admin` route guard redirect | `http://localhost:9002/admin` | Browser subagent | Redirects signed-out visitor to `/system-access` without exposing admin data | Chrome DevTools unreachable | **Blocked** |
| SEC-04 | Wrong staff key rejection & role-tab isolation | `/system-access`, `/admin` | Live browser check | Invalid key denied; Manager cannot open Super Admin tabs | Not run | **Not run** |

### 2.7 Usability Testing

| ID | Check | Target | Method | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| USB-01 | Error state clarity, modal spacing & copywriting | Public & Admin UI flows | Human / browser review | Clear feedback, compact 12px modal/card padding, human SaaS copy | Not run (browser blocked) | **Not run** |
| USB-02 | Touch target & mobile navigation ergonomics | Builder sidebar FAB / catalog filters | Mobile viewport review (`375×812`) | Minimum `44px` (`h-11` / `p-3`) interactive targets | Not run (browser blocked) | **Not run** |

### 2.8 Compatibility Testing

| ID | Check | Target | Method | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| CMP-01 | Hardware domain compatibility rules | `prebuilt-summaries.test.ts` & `/builder` | Automated + browser | Dual-channel RAM, socket/DDR/clearance mismatches enforced | `prebuilt-summaries.test.ts` passed (`8/8`); live `/builder` not run | **Partial** |
| CMP-02 | Desktop (`1280×800`) & Mobile (`375×812`) layout | `/`, `/parts` | Browser subagent | Single-column collapse on mobile; zero horizontal overflow | Chrome DevTools unreachable | **Blocked** |
| CMP-03 | Light & Dark mode rendering contrast | Core pages & Admin cards | Browser visual check | Proper contrast in both light and dark themes | Not run (browser blocked) | **Not run** |

---

## 3. By Method & Visibility

### 3.1 Manual vs. Automated Testing

| ID | Mode | Scope Covered | Tooling / Artifacts | Execution Result | Status |
| --- | --- | --- | --- | --- | --- |
| MA-01 | **Automated** | Typecheck, Lint, Build, Unit & Server Integration suites | `npm run typecheck`, `npm run lint`, `npm run build`, `npx tsx --test` (16 test files) | **97/97 tests passed**, 0 type errors, 0 lint warnings/errors, production build exited `0` | **Pass** |
| MA-02 | **Automated** | Headless Chrome smoke & viewport checks | Browser subagent | Blocked (`DevToolsActivePort` missing) | **Blocked** |
| MA-03 | **Manual** | Exploratory edge cases, UAT, visual light/dark & UX review | [all-pages-manual-test-cases.md](./all-pages-manual-test-cases.md) | Pending live Chrome session | **Not run** |

### 3.2 Black-Box Testing

| ID | Target | Inputs Tested | Expected Output / Behavior | Actual Result | Status |
| --- | --- | --- | --- | --- | --- |
| BB-01 | Public & auth UI routes (no code inspection assumptions) | Valid/invalid URLs, search filters, role credentials | Expected rendered views, redirects, and error messages | Blocked on Chrome remote debugging connection | **Blocked** |

### 3.3 White-Box Testing

| ID | Target | Internal Logic Verified | Tooling | Actual Result | Status |
| --- | --- | --- | --- | --- | --- |
| WB-01 | Type safety, static lint & production bundle paths | All TypeScript modules, Next.js/ESLint rules, and static/dynamic route compilation | `npm run typecheck`, `npm run lint`, `npm run build` | Passed (`0` type errors, `0` lint warnings/errors, `45/45` static pages built) | **Pass** |
| WB-02 | Internal algorithms & Firestore tx invariants | Read-before-write tx rule, SHA-256 cache keys, cursor pagination, TTL math | `npx tsx --test` (16 files) | **97/97 passed** | **Pass** |

### 3.4 Gray-Box Testing

| ID | Target | Frontend + Backend Cross-Check | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- | --- |
| GB-01 | UI actions verified against Firestore/API state (inquiries, saved builds, reservations, stock decrements) | Trigger via UI on `http://localhost:9002/`, inspect network responses & Firestore state | UI state matches persisted Firebase records & stock counts | Not run (requires Chrome connection + Firebase write approval) | **Not run** |

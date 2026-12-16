# Role-Based Access Control (RBAC) Documentation

> Comprehensive documentation of all shared, exclusive, and unique features in **BuildbotAI**, separated into individual feature rows and grouped by user type.
>
> **Local Base URL:** `http://localhost:9002` (replace with the deployed origin in staging/production).

---

## Overview & Role Model

BuildbotAI enforces access control across four distinct user types using Firebase Authentication, custom token claims, Firestore user profiles, browser session verification for staff, and Firestore Security Rules.

| User Type | Authentication State | Role Resolution | Staff Session Key Required |
| :--- | :--- | :--- | :--- |
| **Guest** | Unauthenticated | `profile === null` | No |
| **User (Customer)** | Signed in (Email/Password or Google) | `isManager !== true` and `isSuperAdmin !== true` | No |
| **Manager** | Signed in via Staff Portal | `isManager === true` and `isSuperAdmin !== true` | Yes — Manager Secret Key at `/system-access` |
| **Super Admin** | Signed in via Staff Portal | `isSuperAdmin === true` | Yes — Super Admin Master Key at `/system-access` |

### Symbol & Access Legend
- **`⭐` (Unique to Role):** Feature is unique to that single user type (or specific to that role's onboarding/auth flow).
- **`✅` (Allowed / Shared):** Role has access to the feature (either shared by all roles or shared within an exclusive subset).
- **`❌` (Denied / Restricted):** Feature is hidden, blocked (`401`/`403`), or redirects the user away.

---

## At-a-Glance Feature Ownership Matrix (Separated by Feature)

Each feature has its own row so you can see at a glance which features are **Unique (`⭐`)**, **Shared across a subset (`✅`)**, or **Shared across all 4 roles (`✅`)**.

### Public & Storefront Features
| Feature | Link / Endpoint | Guest | User (Customer) | Manager | Super Admin |
| :--- | :--- | :---: | :---: | :---: | :---: |
| Landing Page | `http://localhost:9002/` | ✅ | ✅ | ✅ | ✅ |
| About, FAQ & Team Pages | `http://localhost:9002/about`, `/faq`, `/team` | ✅ | ✅ | ✅ | ✅ |
| Browse Parts Catalog & Part Specs | `http://localhost:9002/parts`, `/parts/[productId]` | ✅ | ✅ | ✅ | ✅ |
| Browse Prebuilt Systems & Specs | `http://localhost:9002/pre-builts`, `/pre-builts/[id]` | ✅ | ✅ | ✅ | ✅ |
| Prebuilt FPS Performance Analyzer | `http://localhost:9002/pre-builts/[id]` | ✅ | ✅ | ✅ | ✅ |
| Public QR Scan Redirect (Active Items) | `http://localhost:9002/q/[token]` | ✅ | ✅ | ✅ | ✅ |
| Submit Public Contact Inquiry | `http://localhost:9002/contact` | ✅ | ✅ | ✅ | ✅ |
| Header Cart Drawer (View Only) | Storefront Header | ✅ | ✅ | ✅ | ✅ |

### Authentication & Onboarding Features
| Feature | Link / Endpoint | Guest | User (Customer) | Manager | Super Admin |
| :--- | :--- | :---: | :---: | :---: | :---: |
| Customer Sign In | `http://localhost:9002/signin` | ⭐ | ❌ | ❌ | ❌ |
| Customer Sign Up | `http://localhost:9002/signup` | ⭐ | ❌ | ❌ | ❌ |
| Customer Forgot Password | `http://localhost:9002/forgot-password` | ⭐ | ❌ | ❌ | ❌ |
| Manager Account Registration (with Key) | `http://localhost:9002/system-access/signup` | ✅ *(With key)* | ❌ | ⭐ *(Onboarding)* | ❌ |
| Manager Secret Key Sign In | `http://localhost:9002/system-access` | ✅ *(Login screen)* | ❌ | ⭐ | ❌ |
| Super Admin Master Key Sign In | `http://localhost:9002/system-access` | ✅ *(Login screen)* | ❌ | ❌ | ⭐ |
| Lost Manager Key Request | `http://localhost:9002/system-access` | ✅ *(UI modal)* | ✅ *(DB rule)* | ⭐ *(Target role)* | ❌ |

### PC Builder, AI & Customer Shopping Features
| Feature | Link / Endpoint | Guest | User (Customer) | Manager | Super Admin |
| :--- | :--- | :---: | :---: | :---: | :---: |
| PC Builder (Local Part Selection & Compatibility) | `http://localhost:9002/builder` | ✅ | ✅ | ❌ | ❌ |
| AI Build Advisor (Critique & Generator) | `http://localhost:9002/ai-build-advisor` | ❌ | ⭐ | ❌ | ❌ |
| Builder Floating AI Chat | `http://localhost:9002/builder` (`POST /api/chat`) | ❌ | ⭐ | ❌ | ❌ |
| Builder `Analyze Build` (AI Critique) | `http://localhost:9002/builder` (`POST /api/ai/build-advisor/critique`) | ❌ | ⭐ | ❌ | ❌ |
| Live Build Recommendations | `http://localhost:9002/builder` (`POST /api/builder/live-recommendations`) | ❌ | ⭐ | ❌ | ❌ |
| Download Build PDF | `http://localhost:9002/builder` (`POST /api/builder/download`) | ❌ | ⭐ | ❌ | ❌ |
| Save & Load Favorite Builds | `http://localhost:9002/profile?tab=favorites` | ❌ | ⭐ | ❌ | ❌ |
| Check Part Compatibility with My Build | `http://localhost:9002/parts/[productId]` | ❌ | ⭐ | ❌ | ❌ |
| Add to Cart / Buy Now / Reserve Build | `/parts/[id]`, `/pre-builts/[id]`, `/builder` | ❌ | ⭐ | ❌ | ❌ |
| Checkout & Order Placement | `http://localhost:9002/checkout` | ❌ | ⭐ | ❌ | ❌ |
| Customer Order Workflow Queues (`To Pay` → `Cancelled`) | `http://localhost:9002/profile?tab=to-pay` (etc.) | ❌ | ⭐ | ❌ | ❌ |
| Self-Cancel Pending Order | `http://localhost:9002/profile?tab=to-pay`, `to-ship` | ❌ | ⭐ | ❌ | ❌ |
| Customer Activity Logs | `http://localhost:9002/profile?tab=activity` | ❌ | ⭐ | ❌ | ❌ |

### Account, Profile & Support Inbox Features
| Feature | Link / Endpoint | Guest | User (Customer) | Manager | Super Admin |
| :--- | :--- | :---: | :---: | :---: | :---: |
| Profile Overview | `http://localhost:9002/profile` | ❌ | ✅ | ✅ | ✅ |
| Address Book Management | `http://localhost:9002/profile?tab=address-book` | ❌ | ✅ | ✅ | ✅ |
| Account Settings & Password Change | `http://localhost:9002/profile?tab=settings` | ❌ | ✅ | ✅ | ✅ |
| Contact Inbox — View & Reply to **Own** Support Threads | `http://localhost:9002/profile?tab=contact-inbox` | ❌ | ⭐ | ❌ | ❌ |
| Contact Inbox — View, Reply & Delete **All** Storewide Threads | `http://localhost:9002/profile?tab=contact-inbox` | ❌ | ❌ | ✅ | ✅ |

### Admin Operations & Management Features
| Feature | Link / Endpoint | Guest | User (Customer) | Manager | Super Admin |
| :--- | :--- | :---: | :---: | :---: | :---: |
| Admin Dashboard Portal | `http://localhost:9002/admin` | ❌ | ❌ | ✅ | ✅ |
| Inventory Stock Management (Edit, Stock, Archive) | `http://localhost:9002/admin?tab=stock` | ❌ | ❌ | ✅ | ✅ |
| Prebuilt Systems Management (Edit, Archive) | `http://localhost:9002/admin?tab=prebuilts` | ❌ | ❌ | ✅ | ✅ |
| Add Part & Add System | `http://localhost:9002/admin?tab=add-part`, `add-system` | ❌ | ❌ | ✅ | ✅ |
| Admin Prebuilt Builder | `http://localhost:9002/admin/prebuilt-builder` | ❌ | ❌ | ✅ | ✅ |
| Archive & Restore (Parts, Prebuilts, Orders) | `http://localhost:9002/admin?tab=archive` | ❌ | ❌ | ✅ | ✅ |
| Order Fulfillment, Assembly Verification, Payment & Refunds | `http://localhost:9002/admin?tab=orders` | ❌ | ❌ | ✅ | ✅ |
| Staff Audit Logs (View & Append) | `http://localhost:9002/admin?tab=audit` | ❌ | ❌ | ✅ | ✅ |
| Staff System Notification Center | Header Notification Bell | ❌ | ❌ | ✅ | ✅ |
| QR Staff Redirect (Including Archived Items) | `http://localhost:9002/q/[token]` | ❌ | ❌ | ✅ | ✅ |
| QR Health Audit & Status View | `GET /api/admin/qr-health`, `/api/admin/qr-status/[token]` | ❌ | ❌ | ✅ | ✅ |

### Super Admin Exclusive Governance & System Features
| Feature | Link / Endpoint | Guest | User (Customer) | Manager | Super Admin |
| :--- | :--- | :---: | :---: | :---: | :---: |
| Management Portal (Accounts, Roles, Keys, Suspensions, Purge) | `http://localhost:9002/admin?tab=management` | ❌ | ❌ | ❌ | ⭐ |
| Sales & Analytics Dashboard + Export | `http://localhost:9002/admin?tab=sales` | ❌ | ❌ | ❌ | ⭐ |
| Seed / Reset Sales Metrics *(Demo Emulator only)* | `http://localhost:9002/admin?tab=sales` | ❌ | ❌ | ❌ | ⭐ |
| Models & AI Configuration (Model Routing & Prompts) | `http://localhost:9002/admin?tab=ai` | ❌ | ❌ | ❌ | ⭐ |
| System Safeguards (Maintenance, Chaos & AI Kill Switches) | `http://localhost:9002/profile?tab=safeguards` | ❌ | ❌ | ❌ | ⭐ |
| Super Admin Master Key Editor | `http://localhost:9002/profile?tab=settings` | ❌ | ❌ | ❌ | ⭐ |
| Permanent Hard-Deletion (Parts, Prebuilts, Orders, Audit Logs, Notifications) | `/admin?tab=stock`, `prebuilts`, `archive`, `orders`, `audit` | ❌ | ❌ | ❌ | ⭐ |
| Enable / Disable Product QR Codes | `POST /api/admin/qr-status/[token]` | ❌ | ❌ | ❌ | ⭐ |
| Authorize Gmail OAuth for Support Email | `POST /api/contact/gmail/oauth/start` | ❌ | ❌ | ❌ | ⭐ |

---

## 1. Guest (Unauthenticated Visitor)

Guests can explore the storefront, inspect hardware catalog items, and test PC builds locally in the browser, but transactional, persistence, and AI-assisted customer features prompt them to sign in.

### Unique to Guest (`⭐`)
| Feature | Website Link / Endpoint | Behavior |
| :--- | :--- | :--- |
| Customer Sign In | [http://localhost:9002/signin](http://localhost:9002/signin) | Sign in with email/password or Google; redirects authenticated users away. |
| Customer Sign Up | [http://localhost:9002/signup](http://localhost:9002/signup) | Create a new Customer account. |
| Customer Forgot Password | [http://localhost:9002/forgot-password](http://localhost:9002/forgot-password) | Request a password reset email. |

### Exclusive Subset (`✅` — Guest + Specific Roles)
| Feature | Shared With | Website Link / Endpoint | Behavior & Boundaries |
| :--- | :--- | :--- | :--- |
| PC Builder Workspace | User (Customer) | [http://localhost:9002/builder](http://localhost:9002/builder) | Browse parts, filter incompatible parts, check compatibility/wattage, and view the 2D layout using local browser storage only. |
| Staff Portal Login Screen | Manager, Super Admin | [http://localhost:9002/system-access](http://localhost:9002/system-access) | Entry screen to authenticate as Manager or Super Admin using credentials + role key. |
| Manager Account Registration | Manager (onboarding) | [http://localhost:9002/system-access/signup](http://localhost:9002/system-access/signup) | Register a new Manager account when supplied with a valid Manager access key. |
| Lost Manager Key Modal | User (Customer) *(DB rule requires auth)* | [http://localhost:9002/system-access](http://localhost:9002/system-access) | Opens the `Lost key?` request modal in UI; Firestore creation requires an authenticated session. |

### Shared with All Roles (`✅`)
| Feature | Website Link / Endpoint | Behavior |
| :--- | :--- | :--- |
| Landing Page | [http://localhost:9002/](http://localhost:9002/) | Public storefront homepage. |
| About, FAQ & Team Pages | [http://localhost:9002/about](http://localhost:9002/about) <br> [http://localhost:9002/faq](http://localhost:9002/faq) <br> [http://localhost:9002/team](http://localhost:9002/team) | Full read access to informational pages. |
| Parts Catalog & Details | [http://localhost:9002/parts](http://localhost:9002/parts) <br> [http://localhost:9002/parts/[productId]](http://localhost:9002/parts/[productId]) | View active parts, technical specs, pricing, and stock availability. |
| Prebuilt Systems & Details | [http://localhost:9002/pre-builts](http://localhost:9002/pre-builts) <br> [http://localhost:9002/pre-builts/[id]](http://localhost:9002/pre-builts/[id]) | View active prebuilt systems and component breakdowns. |
| Prebuilt FPS Performance Analyzer | [http://localhost:9002/pre-builts/[id]](http://localhost:9002/pre-builts/[id]) | View deterministic FPS estimates across 1080p, 1440p, and 4K. |
| Public QR Scan Redirect | [http://localhost:9002/q/[token]](http://localhost:9002/q/[token]) <br> `GET` http://localhost:9002/api/qr/[token] | Redirects to the active public product page; archived or disabled items return unavailable (`404`/`410`). |
| Header Cart Drawer (View) | Storefront Header | Can open the cart drawer when e-commerce mode is active; proceeding to checkout redirects to sign in. |
| Submit Public Contact Inquiry | [http://localhost:9002/contact](http://localhost:9002/contact) <br> `POST` http://localhost:9002/api/contact | Submit support/compatibility inquiries (rate-limited to 5/hour; not linked to a `/profile` inbox). |

### Restricted / Blocked for Guest (`❌`)
- **Sign-in Redirects (`/signin?reason=feature_required`):** Clicking **Add to Cart**, **Buy Now**, **Reserve**, **Check with my build**, **Analyze Build**, **Save Current Build**, **Download Your Build**, **Buildbot Floating Chat**, or **Proceed to Checkout**.
- **Route Redirects:** Visiting `/ai-build-advisor` or `/profile` redirects to `/signin`; visiting `/admin` redirects to `/system-access`.
- **API Enforcement:** `401 Unauthorized` on `/api/builder/live-recommendations`, `/api/builder/download`, `/api/contact/messages`, `/api/contact/delete`, and all `/api/admin/*` endpoints. *(Note: `POST /api/chat` and `POST /api/ai/build-advisor/recommendations` support rate-limited guest calls at the API layer when called directly, though UI entry points are gated.)*

---

## 2. User (Customer)

Customers have full access to shopping, PC building, AI advisory, order tracking, and personal account features. Customer accounts are strictly separated from Staff accounts—they cannot access `/admin`, while Staff cannot access customer-only builder, AI advisor, or purchase flows.

### Unique to User (Customer) (`⭐`)
| Feature | Website Link / Endpoint | Behavior & Enforcement |
| :--- | :--- | :--- |
| AI Build Advisor (Critique & Generator) | [http://localhost:9002/ai-build-advisor](http://localhost:9002/ai-build-advisor) <br> [http://localhost:9002/ai-build-advisor#critique](http://localhost:9002/ai-build-advisor#critique) <br> [http://localhost:9002/ai-build-advisor#generate](http://localhost:9002/ai-build-advisor#generate) | Dedicated AI build review and budget/workload build generation (`isClientOnly` route guard). |
| Builder Floating AI Chat | [http://localhost:9002/builder](http://localhost:9002/builder) <br> `POST` http://localhost:9002/api/chat | Context-aware AI chat assistant with live build state awareness and inventory search. |
| Builder `Analyze Build` (AI Critique) | [http://localhost:9002/builder](http://localhost:9002/builder) <br> `POST` http://localhost:9002/api/ai/build-advisor/critique | Run AI bottleneck, compatibility, and FPS critique on a complete 8-part custom rig. |
| Live Build Recommendations | [http://localhost:9002/builder](http://localhost:9002/builder) <br> `POST` http://localhost:9002/api/builder/live-recommendations | Real-time best-match / best-value catalog suggestions inside the Builder (when enabled in Site Settings). |
| Download Build PDF | [http://localhost:9002/builder](http://localhost:9002/builder) <br> `POST` http://localhost:9002/api/builder/download | Export a formatted PDF specification sheet for a complete 8-part build (`403` for Staff). |
| Save & Load Favorite Builds | [http://localhost:9002/builder](http://localhost:9002/builder) <br> [http://localhost:9002/profile?tab=favorites](http://localhost:9002/profile?tab=favorites) | Save, rename, reload into Builder, and delete personal build configurations. |
| Check Part Compatibility with My Build | [http://localhost:9002/parts/[productId]](http://localhost:9002/parts/[productId]) | Opens the compatibility modal comparing the viewed part against the customer's active build. |
| Add to Cart, Buy Now & Reserve Build | [http://localhost:9002/parts/[productId]](http://localhost:9002/parts/[productId]) <br> [http://localhost:9002/pre-builts/[id]](http://localhost:9002/pre-builts/[id]) <br> [http://localhost:9002/builder](http://localhost:9002/builder) | Add individual parts, prebuilts, or custom rigs (with optional assembly) to the shopping cart. |
| Checkout & Payment Processing | [http://localhost:9002/checkout](http://localhost:9002/checkout) | Select fulfillment (`store_pickup`, `standard_courier`, `sameday_express`), shipping address, vouchers, crate protection, and payment (`cod`, `gcash_simulated`, `paymongo_simulated`). |
| Customer Order Workflow Queues | [http://localhost:9002/profile?tab=to-pay](http://localhost:9002/profile?tab=to-pay) <br> [http://localhost:9002/profile?tab=to-ship](http://localhost:9002/profile?tab=to-ship) <br> [http://localhost:9002/profile?tab=to-build](http://localhost:9002/profile?tab=to-build) <br> [http://localhost:9002/profile?tab=to-receive](http://localhost:9002/profile?tab=to-receive) <br> [http://localhost:9002/profile?tab=completed](http://localhost:9002/profile?tab=completed) <br> [http://localhost:9002/profile?tab=cancelled](http://localhost:9002/profile?tab=cancelled) | Track order statuses, view receipts, retry failed payments, switch to COD, and monitor fulfillment stages. |
| Self-Cancel Pending Orders | [http://localhost:9002/profile?tab=to-pay](http://localhost:9002/profile?tab=to-pay) <br> [http://localhost:9002/profile?tab=to-ship](http://localhost:9002/profile?tab=to-ship) | Cancel orders while `status == 'pending'`; orders in assembly/transit prompt a pre-filled `/contact` cancellation request. |
| Customer Activity Logs | [http://localhost:9002/profile?tab=activity](http://localhost:9002/profile?tab=activity) | View personal account audit history (`Order`, `Favorite`, `Profile`, `System` events). |
| Contact Inbox — **Own** Support Threads | [http://localhost:9002/profile?tab=contact-inbox](http://localhost:9002/profile?tab=contact-inbox) <br> `POST` http://localhost:9002/api/contact/messages <br> `DELETE` http://localhost:9002/api/contact/delete | View, reply to, and delete **only** the customer's own support inquiry threads (`inquiry.userId == uid`). |

### Exclusive Subset (`✅` — Customer + Other Roles)
| Feature | Shared With | Website Link / Endpoint | Behavior & Boundaries |
| :--- | :--- | :--- | :--- |
| PC Builder Workspace | Guest | [http://localhost:9002/builder](http://localhost:9002/builder) | Interactive builder with full persistence, AI, PDF, and checkout actions unlocked. |
| Profile Overview | Manager, Super Admin | [http://localhost:9002/profile](http://localhost:9002/profile) | View personal profile overview. |
| Address Book | Manager, Super Admin | [http://localhost:9002/profile?tab=address-book](http://localhost:9002/profile?tab=address-book) | Manage saved shipping addresses. |
| Account Settings & Password Change | Manager, Super Admin | [http://localhost:9002/profile?tab=settings](http://localhost:9002/profile?tab=settings) | Edit display name, bio, avatar, and password. |
| User Notifications | Super Admin (header toggle) | Header Notification Bell | Receive order updates and support reply alerts. |

### Shared with All Roles (`✅`)
- All public storefront pages (`/`, `/about`, `/faq`, `/team`), `/parts`, `/pre-builts`, Prebuilt FPS Analyzer, `/q/[token]` (public redirect), Header Cart Drawer, and `/contact` submission (linked to customer UID).

### Restricted / Blocked for User (Customer) (`❌`)
- **Staff Portals:** Blocked from `/admin` and `/admin/prebuilt-builder` (redirected to `/system-access`).
- **Staff Contact Inbox:** Cannot view or manage other users' support threads.
- **Staff APIs & Actions:** Denied `403` on all `/api/admin/*`, `refundOrderByStaff`, management actions, and staff contact endpoints.

---

## 3. Manager

Managers handle day-to-day store operations—inventory management, prebuilt creation, order fulfillment, refunds, audit viewing, and customer support—while system governance, analytics, AI tuning, and permanent record deletion are reserved for Super Admins.

### Manager-Specific Lifecycle & Onboarding (`⭐`)
| Feature | Website Link / Endpoint | Behavior |
| :--- | :--- | :--- |
| Manager Secret Key Authentication | [http://localhost:9002/system-access](http://localhost:9002/system-access) <br> `POST` http://localhost:9002/api/system-access/authenticate | Authenticates under the `MANAGER` tab with email/Google + active Manager Secret Key (`15-minute` idle timeout & session-scoped persistence). |
| Manager Account Registration | [http://localhost:9002/system-access/signup](http://localhost:9002/system-access/signup) | Registers a Manager account with a valid Manager access key. |
| Lost Manager Key Request | [http://localhost:9002/system-access](http://localhost:9002/system-access) | Submits a `manager` key request for Super Admin review. |

### Exclusive to Staff (`✅` — Manager + Super Admin)
| Feature | Website Link / Endpoint | Manager Permissions & Limits |
| :--- | :--- | :--- |
| Admin Dashboard | [http://localhost:9002/admin](http://localhost:9002/admin) | Operational hub for inventory, prebuilts, archive, orders, and audit logs. |
| Inventory Stock Management | [http://localhost:9002/admin?tab=stock](http://localhost:9002/admin?tab=stock) | View, search, filter, edit parts, adjust stock, and bulk-archive parts. **Cannot permanently delete parts.** |
| Prebuilt Systems Management | [http://localhost:9002/admin?tab=prebuilts](http://localhost:9002/admin?tab=prebuilts) | View, edit, and bulk-archive prebuilt systems. **Cannot permanently delete prebuilts.** |
| Add Part | [http://localhost:9002/admin?tab=add-part](http://localhost:9002/admin?tab=add-part) | Create new catalog components. |
| Add System | [http://localhost:9002/admin?tab=add-system](http://localhost:9002/admin?tab=add-system) | Create new prebuilt systems. |
| Admin Prebuilt Builder | [http://localhost:9002/admin/prebuilt-builder](http://localhost:9002/admin/prebuilt-builder) | Assemble and edit prebuilt PCs from stock with AI-generated descriptions. |
| Archive & Restore | [http://localhost:9002/admin?tab=archive&sub=parts](http://localhost:9002/admin?tab=archive&sub=parts) <br> [http://localhost:9002/admin?tab=archive&sub=prebuilts](http://localhost:9002/admin?tab=archive&sub=prebuilts) <br> [http://localhost:9002/admin?tab=archive&sub=orders](http://localhost:9002/admin?tab=archive&sub=orders) | Soft-archive and restore parts, prebuilts, and orders. **Bulk/single hard delete is hidden and blocked.** |
| Order Operations & Fulfillment | [http://localhost:9002/admin?tab=orders](http://localhost:9002/admin?tab=orders) <br> Stages: `order_placed`, `assembling_testing`, `out_for_delivery`, `delivered`, `cancelled` | Advance fulfillment stages, verify custom rig assembly, update payment status, cancel orders, confirm physical stock returns, sweep expired online holds, issue refunds, and reconcile pending refunds. **Cannot permanently delete orders.** |
| Staff Audit Logs | [http://localhost:9002/admin?tab=audit](http://localhost:9002/admin?tab=audit) | View and append staff audit logs. **Cannot edit or delete audit logs.** |
| Staff System Notification Center | Header Notification Bell *(Manager/Staff)* | Receive and mark staff notifications (`reservation_received`, `stock_added`, `contact_inquiry`, etc.) as read. **Cannot delete system notifications.** |
| Contact Inbox — **All** Storewide Threads | [http://localhost:9002/profile?tab=contact-inbox](http://localhost:9002/profile?tab=contact-inbox) <br> `POST` http://localhost:9002/api/contact/messages <br> `DELETE` http://localhost:9002/api/contact/delete | View, mark read, reply to, and delete any customer or guest support inquiry. **Cannot authorize Gmail OAuth.** |
| QR Code Staff Scan & Health/Status View | [http://localhost:9002/q/[token]](http://localhost:9002/q/[token]) <br> `GET` http://localhost:9002/api/admin/qr-health <br> `GET` http://localhost:9002/api/admin/qr-status/[token] | Scanning a product QR redirects to `/admin` (including archived items); view QR health and lifecycle audit history. **View-only for QR lifecycle (cannot enable/disable QR tokens).** |

### Exclusive Subset (Registered Users) & Shared Features (`✅`)
- **Profile, Address Book & Account Settings:** [http://localhost:9002/profile](http://localhost:9002/profile), `?tab=address-book`, `?tab=settings`.
- **Shared Public Pages:** `/`, `/about`, `/faq`, `/team`, `/parts`, `/pre-builts` (product pages show **Manage in inventory** instead of buy buttons), Prebuilt FPS Analyzer, Header Cart Drawer (no buy CTAs), and `/contact` submission.

### Restricted / Blocked for Manager (`❌`)
- **Blocked Admin Tabs (Toast + Denied):** `/admin?tab=sales`, `/admin?tab=management`, and `/admin?tab=ai`.
- **Blocked Profile Tab:** `/profile?tab=safeguards` and Super Admin Master Key controls.
- **Blocked Actions:** Permanent deletion (`inventory`, `prebuiltSystems`, `orders`, `auditLogs`, `system_notifications`, `siteContent`), QR Enable/Disable (`POST /api/admin/qr-status/[token]`), Gmail OAuth (`POST /api/contact/gmail/oauth/start`), and account/key management actions.
- **Blocked Customer Flows:** Redirected from `/builder` and `/ai-build-advisor` to `/admin`; `403` on `/api/builder/download`.

---

## 4. Super Admin

Super Admins hold all operational capabilities shared with Managers **plus** exclusive control over user/role governance, financial/sales analytics, AI model configuration, emergency platform safeguards, QR lifecycle control, and permanent data deletion.

### Unique to Super Admin (`⭐`)
| Feature | Website Link / Endpoint | Behavior & Capabilities |
| :--- | :--- | :--- |
| Super Admin Master Key Authentication | [http://localhost:9002/system-access](http://localhost:9002/system-access) <br> `POST` http://localhost:9002/api/system-access/authenticate | Authenticates under the `SUPER ADMIN` tab using the Super Admin Master Key. |
| Management Portal — Account Inspection & Directory Export | [http://localhost:9002/admin?tab=management](http://localhost:9002/admin?tab=management) | List, search, filter, and inspect all Customer, Manager, and Super Admin accounts; export account directory to Excel. |
| Management Portal — Role Promotion & Demotion | [http://localhost:9002/admin?tab=management](http://localhost:9002/admin?tab=management) | Promote/demote accounts (`Customer` ↔ `Manager`). |
| Management Portal — Manager Key Governance | [http://localhost:9002/admin?tab=management](http://localhost:9002/admin?tab=management) | Approve/reject Manager `keyRequests`, set default Manager key, and reset individual Manager keys. |
| Management Portal — Suspension, Session Revocation & Purge | [http://localhost:9002/admin?tab=management](http://localhost:9002/admin?tab=management) | Suspend/unsuspend accounts, revoke active sessions, and permanently purge user accounts. |
| Sales & Analytics Dashboard + Export | [http://localhost:9002/admin?tab=sales](http://localhost:9002/admin?tab=sales) <br> [http://localhost:9002/admin?tab=sales&sub=overview](http://localhost:9002/admin?tab=sales&sub=overview) <br> [http://localhost:9002/admin?tab=sales&sub=popularity](http://localhost:9002/admin?tab=sales&sub=popularity) <br> `GET/POST` http://localhost:9002/api/admin/sales-export | Revenue KPIs, order status breakdowns, payment/category charts, component popularity matrix, and Excel/CSV export. *(Note: the `/api/admin/sales-export` API accepts any staff token, while the Sales UI & export controls are Super Admin-only.)* |
| Seed / Reset Sales Metrics *(Demo Emulator only)* | [http://localhost:9002/admin?tab=sales](http://localhost:9002/admin?tab=sales) | Generate sample orders/rollups or reset sales metrics inside demo Firebase emulators. |
| Models & AI — Model Intelligence Routing | [http://localhost:9002/admin?tab=ai&sub=intelligence](http://localhost:9002/admin?tab=ai&sub=intelligence) | Configure per-feature Gemini vs. Vertex fine-tuned model routing. |
| Models & AI — System Prompts Editor | [http://localhost:9002/admin?tab=ai&sub=prompts](http://localhost:9002/admin?tab=ai&sub=prompts) | Customize AI system prompts stored in `siteSettings/main`. |
| System Safeguards (Emergency Controls) | [http://localhost:9002/profile?tab=safeguards](http://localhost:9002/profile?tab=safeguards) | Toggle **Maintenance Mode**, **Chaos Mode (Storage Kill Switch)**, **AI Kill Switch**, and **Live Builder Recommendations** preview flag. |
| Super Admin Master Key Editor | [http://localhost:9002/profile?tab=settings](http://localhost:9002/profile?tab=settings) | Rotate/update the privileged Super Admin Master Key. |
| Permanent Hard-Deletion | [http://localhost:9002/admin?tab=stock](http://localhost:9002/admin?tab=stock) <br> [http://localhost:9002/admin?tab=prebuilts](http://localhost:9002/admin?tab=prebuilts) <br> [http://localhost:9002/admin?tab=archive](http://localhost:9002/admin?tab=archive) <br> [http://localhost:9002/admin?tab=orders](http://localhost:9002/admin?tab=orders) <br> [http://localhost:9002/admin?tab=audit](http://localhost:9002/admin?tab=audit) | Permanently delete parts, prebuilts, orders, audit logs (plus edit), system notifications, and site content. |
| Enable / Disable Product QR Codes | `POST` http://localhost:9002/api/admin/qr-status/[token] | Toggle QR token availability (`ENABLE` / `DISABLE`) with a mandatory audit reason. |
| Authorize Gmail OAuth for Support Email | `POST` http://localhost:9002/api/contact/gmail/oauth/start | Start Gmail OAuth linking for contact inquiry email replies. |

### Exclusive to Staff (`✅` — Shared with Manager)
- Full access to `/admin?tab=stock`, `prebuilts`, `add-part`, `add-system`, `/admin/prebuilt-builder`, `/admin?tab=archive`, `/admin?tab=orders` (fulfillment, assembly verification, payment updates, refunds, stock returns, sweeps), `/admin?tab=audit`, `/profile?tab=contact-inbox` (**All** storewide threads), and QR health/status inspection.

### Exclusive Subset (Registered Users) & Shared Features (`✅`)
- **Profile, Address Book & Account Settings:** [http://localhost:9002/profile](http://localhost:9002/profile), `?tab=address-book`, `?tab=settings`.
- **Shared Public Pages:** `/`, `/about`, `/faq`, `/team`, `/parts`, `/pre-builts` (shows **Manage in inventory**), Prebuilt FPS Analyzer, `/q/[token]` (staff routing), Header Cart Drawer (no buy CTAs), and `/contact` submission.

### Restricted / Blocked for Super Admin (`❌`)
- **Customer-Only Flows:** Redirected from `/builder` and `/ai-build-advisor` to `/admin`; blocked (`403`) from `/api/builder/download`; customer order workflow tabs, saved favorites, and customer buy/cart CTAs are hidden.

---

## Defense-in-Depth Enforcement Layers

1. **Client Route & Tab Guards:** `RouteGuard` protects `/admin`, `/profile`, `/builder`, and `/ai-build-advisor`, enforcing role checks and active staff session markers (`buildbot_admin_session_active`) while redirecting unauthorized visitors to `/signin`, `/system-access`, `/builder`, or `/admin`.
2. **Server Actions & API Route Verification:** Protected endpoints verify Firebase ID tokens via Firebase Admin SDK, cross-check custom claims against the live `users/{uid}` profile, and enforce rate limits on public AI/contact routes.
3. **Firestore Security Rules:** Database-level rules enforce document ownership (`isOwner`), staff permissions (`isManager()`), Super Admin-only mutations/deletes (`isSuperAdmin()`), immutable identity fields, and complete denial of client access to internal server-only cache, rollup, rate-limit, and QR registry collections.

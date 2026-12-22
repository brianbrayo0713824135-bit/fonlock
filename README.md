# FonLock

FonLock is being bootstrapped as a responsible device-financing management platform. The initial implementation establishes a public web foundation and a PostgreSQL data model; it is not yet a production financing, device-management, or payment system.

## Requirements

- Node.js 20.9 or later
- PostgreSQL
- JDK 17 and Android SDK Platform 35 for local Android builds

## Local development

1. Copy `.env.example` to `.env` and set `DATABASE_URL` to a pooled, least-privilege app connection and `DIRECT_URL` to a direct PostgreSQL connection for migrations.
2. Replace both example secrets with independent random values of at least 32 bytes. For example, run `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"` twice.
3. Install dependencies with `npm install`.
4. Generate the Prisma client with `npm run db:generate`.
5. Apply migrations to the development database with `npm run db:migrate`.
6. Start the website with `npm run dev`.

The production build command also generates the Prisma client before running Next.js, including on Vercel where dependency caching can otherwise leave the client out of date.

The public page is available at `http://localhost:3000`.

To provision the first super administrator, set `BOOTSTRAP_SUPER_ADMIN_EMAIL` and a unique, strong `BOOTSTRAP_SUPER_ADMIN_PASSWORD` in the process environment and run `npm run db:bootstrap-super-admin`. The command refuses to create a second super administrator; it does not expose a public privilege-escalation route.

## Current scope and safety

- The public page is informational; business registration and sign-in forms are implemented. Business registrations remain pending until an administrator activates them.
- Sign-in, logout, refresh-token rotation, hashed passwords, rate limiting, and a tenant-scope authorization helper are implemented as server foundations. They have not been integration-tested against a live database.
- Customer/device registration and draft financing schedules are tenant-scoped. Schedules use decimal-safe arithmetic and are capped at 1,200 instalments per agreement. Businesses can configure a 0–365 day grace period and preview the schedule; the customer portal discloses the configured period. Drafts do not imply customer consent or enable device restrictions.
- Business users can create a seven-day, high-entropy customer link for an agreement. Customers can review the terms and schedule, explicitly accept the agreement, and view payment history. Acceptance is timestamped with a versioned consent record; it does not authorize device restrictions. Active agreements can have a separate, expiring customer portal link for payment requests. Treat these links as bearer credentials and share them privately.
- Business users can update customer contact details within their own tenant; edits are validated and recorded in the audit log.
- Business administrators can create, edit, suspend, and reactivate staff accounts within their own business. Each staff account can receive explicit dashboard, customer, device, agreement, payment, reporting, and settings permissions. Staff passwords are hashed; changing a password or suspending an account revokes its active sessions. Staff cannot manage other staff accounts or change their role.
- Business administrators can update their business name, phone, and registration number. A staff account can change organization settings only when its administrator grants the `business.settings` permission.
- The authentication API uses same-origin checks and Vercel's trusted `x-vercel-forwarded-for` header in production. Configure independent `SESSION_SECRET` and `RATE_LIMIT_SECRET` values before using it. In production, keep `DATABASE_URL` scoped to the app role; keep `DIRECT_URL` out of Vercel and use it only from a trusted environment for migrations.
- Database models establish tenant-scoped relations and store activation-code hashes rather than plaintext codes. Authorized staff can issue a single-use, 30-minute activation code for a customer-accepted active agreement.
- The Android app can exchange that code after explicit, versioned reporting consent and stores its device credential encrypted with Android Keystore. It provides the financing account for the enrolled device, confirmed payment history, instalment schedule, M-Pesa prompt requests, a user-controlled server-side logout, and manual device status reports. Reports include model/Android/app versions, API level, locally reported device-owner and security states, network status, and supported app features. They are customer-device reports, not independent security attestations or OEM compatibility certifications. The dashboard retains report history. FonLock does not collect location, contacts, app usage, IMEI, or serial number from the app and exposes no remote restriction/lock command.
- M-Pesa Daraja STK requests and callbacks have a server-side implementation. Callbacks are bound to a per-payment secret, checked against the requested amount and phone, verified with Daraja's status query, and recorded idempotently. Confirmed payments are allocated in exact cents to the oldest outstanding instalments; the allocation migration backfills historical confirmed payments and stops for manual reconciliation if confirmed totals exceed non-waived instalments. Reversals and manual-cash reconciliation are not implemented. Tenant-scoped payment history is available in the business dashboard. Configure valid sandbox credentials and a publicly reachable HTTPS callback URL before testing; no live M-Pesa request has been made.
- Business users can export their tenant's payment records as a CSV for a Nairobi-local date range (maximum 366 days and 5,000 rows). Export requests are audit-logged, and CSV cells are escaped against spreadsheet formula injection. Confirmed payments have tenant-protected business receipts and time-limited customer-portal receipts that can be printed or saved as PDF; pending and failed requests do not produce receipts.
- Daraja STK requests may be initiated from an active agreement's customer portal link. Payments remain pending until the verified provider callback arrives; customer links expire after seven days. No M-Pesa sandbox/live credentials are configured, and no provider integration test has been run.
- Full Android Enterprise provisioning, real-device/OEM testing, background reporting, username/password customer account recovery, notifications, payment reversals/manual-cash reconciliation, device command execution, and production account provisioning remain incomplete. Device-account access is restricted to the enrolled device credential; it is not a reusable customer login. Do not use this starter with real customer data or devices.
- Do not apply a device restriction based only on a customer-submitted payment or an unverified provider callback.
- Keep secrets in environment variables; never commit `.env`, signing keys, or credentials.

## Deployment

The production Vercel project is backed by Neon PostgreSQL. Production deployment `dpl_C3Bdr8XDKiGA2Puv8ik7rYfdnYGN` for main commit `c8c3114` is READY, and `fonlock.ispflow.co.ke` is attached to that deployment and returns the landing, login, and registration pages. Its DNS is managed externally. Before applying schema changes, a manual Neon snapshot named `fonlock-before-20261222000800-01100` was created. Migrations `20261222000800` through `20261222001100` were reviewed as additive, tested on a temporary Neon branch, applied to production, and verified in both the schema and Prisma migration history. No customer, device, agreement, or payment rows existed or were changed during the migration. Production runtime configuration has the pooled database URL and session/rate-limit secrets; keep a direct migration URL out of Vercel. No Daraja credentials are configured, so M-Pesa cannot be used in production yet. This remains a platform foundation, not a production-ready financing, payment, or device-management system; do not use it with real customer data or devices.

For Daraja sandbox testing, set `MPESA_ENV=sandbox`, use sandbox-issued `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET`, `MPESA_SHORTCODE`, and `MPESA_PASSKEY`, set `MPESA_TRANSACTION_TYPE` to the transaction type issued for the shortcode, and set `MPESA_CALLBACK_URL` to the public HTTPS base URL ending in `/api/payments/mpesa/callback` (without a query string).

An authenticated business user, a customer with a valid portal link, or the enrolled device for the agreement can request an STK push with `POST /api/business/agreements/{agreementId}/payments/mpesa`, a unique `Idempotency-Key` header, and JSON `{ "phone": "+2547XXXXXXXX", "amount": "100" }`. Customer and device requests send their bearer credential. A `202` response means the request is pending, not proof of payment. Reuse the same idempotency key to safely retry an identical request. Only one payment request may remain pending per agreement. Only a verified provider callback updates the ledger; all non-waived instalments being paid marks the agreement completed. Never apply a device restriction based on payment status.

Build the Android debug APK locally with `android\gradlew.bat --no-daemon :app:assembleDebug` on Windows (or `./gradlew --no-daemon :app:assembleDebug` on macOS/Linux) after installing JDK 17 and Android SDK Platform 35. CI also builds an unsigned release-variant APK and uploads it as `fonlock-android-release-unsigned`; it is a build check only and must not be distributed to customers.

To sign a customer release with the owner's keystore, set `FONLOCK_RELEASE_STORE_FILE`, `FONLOCK_RELEASE_STORE_PASSWORD`, `FONLOCK_RELEASE_KEY_ALIAS`, and `FONLOCK_RELEASE_KEY_PASSWORD` in the local build environment, then run `android\gradlew.bat --no-daemon :app:assembleRelease`. Keep the keystore outside the repository and never put its credentials in source control or build logs. Verify the resulting APK with Android SDK Build Tools `apksigner verify --verbose` and check its package/version with `aapt dump badging`. No production signing key has been provided, so FonLock does not yet have a customer-ready signed APK or stable public APK download.

Do not enable production Daraja credentials until account provisioning, payment operations/reconciliation, and integration/security testing are complete. A customer-visible STK prompt is not a confirmed payment.

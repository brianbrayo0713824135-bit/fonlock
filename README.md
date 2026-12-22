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
- Customer/device registration and draft financing schedules are tenant-scoped. Schedules use decimal-safe arithmetic and are capped at 1,200 instalments per agreement. Drafts do not imply customer consent or enable device restrictions.
- Business users can update customer contact details within their own tenant; edits are validated and recorded in the audit log.
- Business administrators can update their business name, phone, and registration number. Staff accounts cannot change organization settings.
- The authentication API uses same-origin checks and Vercel's trusted `x-vercel-forwarded-for` header in production. Configure independent `SESSION_SECRET` and `RATE_LIMIT_SECRET` values before using it. In production, keep `DATABASE_URL` scoped to the app role; keep `DIRECT_URL` out of Vercel and use it only from a trusted environment for migrations.
- Database models establish tenant-scoped relations and store activation-code hashes rather than plaintext codes.
- M-Pesa Daraja STK requests and callbacks have a server-side implementation. Callbacks are bound to a per-payment secret, checked against the requested amount and phone, verified with Daraja's status query, and recorded idempotently. Confirmed payments are allocated in exact cents to the oldest outstanding instalments; the allocation migration backfills historical confirmed payments and stops for manual reconciliation if confirmed totals exceed non-waived instalments. Reversals and manual-cash reconciliation are not implemented. Tenant-scoped payment history is available in the business dashboard. Configure valid sandbox credentials and a publicly reachable HTTPS callback URL before testing; no live M-Pesa request has been made.
- Business users can export their tenant's payment records as a CSV for a Nairobi-local date range (maximum 366 days and 5,000 rows). Export requests are audit-logged, and CSV cells are escaped against spreadsheet formula injection.
- The Android app is a minimal Compose companion that reports Android Device Owner status. It applies no device policies; supported enterprise provisioning and informed device-owner consent are prerequisites for any future management features.
- The payment API only accepts payments for active agreements. Agreement acceptance, production payment reconciliation/operations, full Android enrolment, device command execution, and production account provisioning remain incomplete. Do not use this starter with real customer data or devices.
- Do not apply a device restriction based only on a customer-submitted payment or an unverified provider callback.
- Keep secrets in environment variables; never commit `.env`, signing keys, or credentials.

## Deployment

The public web app is deployed on Vercel and backed by Neon PostgreSQL. Its migrations and initial super administrator are provisioned. Configure the custom domain's DNS at its provider before using that hostname. This remains a platform foundation, not a production-ready financing, payment, or device-management system; do not use it with real customer data or devices.

For Daraja sandbox testing, set `MPESA_ENV=sandbox`, use sandbox-issued `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET`, `MPESA_SHORTCODE`, and `MPESA_PASSKEY`, set `MPESA_TRANSACTION_TYPE` to the transaction type issued for the shortcode, and set `MPESA_CALLBACK_URL` to the public HTTPS base URL ending in `/api/payments/mpesa/callback` (without a query string).

An authenticated business user can request an STK push with `POST /api/business/agreements/{agreementId}/payments/mpesa`, a unique `Idempotency-Key` header, and JSON `{ "phone": "+2547XXXXXXXX", "amount": "100.00" }`. A `202` response means the request is pending, not proof of payment. Reuse the same idempotency key to safely retry an identical request. Do not mark an agreement paid or apply a device restriction from that response alone.

Build the Android debug APK locally with `android\gradlew.bat --no-daemon :app:assembleDebug` on Windows (or `./gradlew --no-daemon :app:assembleDebug` on macOS/Linux) after installing JDK 17 and Android SDK Platform 35. GitHub Actions builds and publishes an unsigned debug APK artifact when Android files change; this is not a release-signed APK.

Do not enable production Daraja credentials until account provisioning, agreement acceptance, operations for payments with unknown outcomes, and integration/security testing are complete.

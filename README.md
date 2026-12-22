# FonLock

FonLock is being bootstrapped as a responsible device-financing management platform. The initial implementation establishes a public web foundation and a PostgreSQL data model; it is not yet a production financing, device-management, or payment system.

## Requirements

- Node.js 20.9 or later
- PostgreSQL

## Local development

1. Copy `.env.example` to `.env` and set `DATABASE_URL` to a development PostgreSQL database.
2. Replace both example secrets with independent random values of at least 32 bytes. For example, run `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"` twice.
3. Install dependencies with `npm install`.
4. Generate the Prisma client with `npm run db:generate`.
5. Apply migrations to the development database with `npm run db:migrate`.
6. Start the website with `npm run dev`.

The public page is available at `http://localhost:3000`.

## Current scope and safety

- The initial web page is informational; business registration, user provisioning, and a sign-in UI are not implemented.
- Sign-in, logout, refresh-token rotation, hashed passwords, rate limiting, and a tenant-scope authorization helper are implemented as server foundations. They have not been integration-tested against a live database.
- The authentication API uses same-origin checks and Vercel's trusted `x-vercel-forwarded-for` header in production. Configure independent `SESSION_SECRET` and `RATE_LIMIT_SECRET` values before using it.
- Database models establish tenant-scoped relations and store activation-code hashes rather than plaintext codes.
- Payment reconciliation, payment callback handling, Android enrolment, device command execution, and production account provisioning are not implemented. Do not use this starter with real customer data or devices.
- Do not apply a device restriction based only on a customer-submitted payment or an unverified provider callback.
- Keep secrets in environment variables; never commit `.env`, signing keys, or credentials.

## Deployment

This starter has not been deployed. Configure a managed PostgreSQL database and Vercel environment variables only after account provisioning, business-data API authorization, payment reconciliation, and integration/security testing are complete.

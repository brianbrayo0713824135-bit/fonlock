# FonLock

FonLock is being bootstrapped as a responsible device-financing management platform. The initial implementation establishes a public web foundation and a PostgreSQL data model; it is not yet a production financing, device-management, or payment system.

## Requirements

- Node.js 20.9 or later
- PostgreSQL

## Local development

1. Copy `.env.example` to `.env` and set `DATABASE_URL` to a development PostgreSQL database.
2. Install dependencies with `npm install`.
3. Generate the Prisma client with `npm run db:generate`.
4. Start the website with `npm run dev`.

The public page is available at `http://localhost:3000`.

## Current scope and safety

- The initial web page is informational; business registration and sign-in are not implemented.
- Database models establish tenant-scoped relations and store activation-code hashes rather than plaintext codes.
- Payment callbacks, authentication, authorization, Android enrolment, and device commands are not implemented. Do not use this starter with real customer data or devices.
- Do not apply a device restriction based only on a customer-submitted payment or an unverified provider callback.
- Keep secrets in environment variables; never commit `.env`, signing keys, or credentials.

## Deployment

This starter has not been deployed. Configure a managed PostgreSQL database and Vercel environment variables only after the missing authentication, authorization, payment reconciliation, and security testing work is complete.

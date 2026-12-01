# Backend

API and background worker for the WhatsApp business automation platform.
Replies are pre-written by each business and chosen by keyword matching; nothing is generated.

## Stack
Node.js 20+, TypeScript, Express 5, PostgreSQL + Prisma 7, Redis + BullMQ, Baileys (behind a provider-neutral adapter).

## Setup
1. Create a free Postgres database on [Neon](https://neon.tech) and a free Redis database on [Upstash](https://upstash.com).
2. `cp .env.example .env` and fill in the values.
3. Install and prepare the database:
   ```
   npm install
   npm run db:generate
   npm run db:migrate
   npm run db:seed
   ```
4. Run:
   ```
   npm run dev:api      # HTTP API
   npm run dev:worker   # WhatsApp connections + reply processing
   ```

## Tests
- `npm test`: unit tests (matcher with the 50-message inquiry set from the PRD, parsing, business hours, encryption, API basics). No database needed.
- `npm run test:integration`: worker pipeline and API against a real Postgres. By default it starts an in-memory Postgres (PGlite), so nothing needs installing. Set `TEST_DATABASE_URL` to run against a separate Neon branch instead (it is wiped).

Covers tenant isolation, duplicate events, grouping, menu and handoff, opt-out, cooldown, failed sends, phone-sent replies, business hours, retention, roles, staff management, sessions, follow-ups and CSV export.

## Layout
```
prisma/              schema, seed, Skillboost reply library
src/matching/        keyword matching and menu (pure, no I/O)
src/messaging/       provider-neutral contract (types.ts) and the Baileys adapter
src/lib/             shared helpers (encryption, logging)
src/queue/           Redis queues shared by API and worker
src/realtime/        change notices for live dashboard updates
test/                integration test harness
src/api/             HTTP API (see API.md)
src/worker/          WhatsApp connections, inbound processing, sending
```

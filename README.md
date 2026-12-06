# OneTop

Telegram Mini App for virtual-coin games. The current development priority is Mines.

## Current implementation

- Server-side Telegram WebApp `initData` signature and age verification.
- PostgreSQL/Prisma schema for users, virtual wallets, immutable balance transactions, Mines rounds, and idempotent game actions.
- Mines probability and payout calculations (1% house edge).
- Cryptographically secure mine placement.
- Fastify API with rate limiting, request validation, CORS allow-list, and server-side round outcomes.
- Automated tests for Mines mathematics and Telegram authentication.

The existing GitHub Pages site remains the static frontend. The backend is a separate service and must be deployed before authenticated gameplay can work. No real-money wagering, deposits, or withdrawals are implemented.

## Local backend setup

Requirements: Node.js 22+, PostgreSQL.

1. Copy `.env.example` to `.env`.
2. Set `DATABASE_URL` to a PostgreSQL database.
3. Set `TELEGRAM_BOT_TOKEN` in the backend environment only. Obtain/manage it through BotFather; never put it in frontend code or Git.
4. Set `ALLOWED_ORIGINS` to the exact frontend origin(s).
5. Install and prepare:

```sh
npm install
npx prisma generate --schema server/prisma/schema.prisma
npx prisma migrate deploy --schema server/prisma/schema.prisma
npm run typecheck
npm test
npm run dev
```

Health check: `GET /health`.

Authenticated API requests must send Telegram's raw `Telegram.WebApp.initData` in `X-Telegram-Init-Data`. The client must never send a Telegram user ID as an authentication claim.

## Mines API

- `GET /api/me`
- `POST /api/mines/start` — JSON: `{ "bet": 25, "mineCount": 3 }`
- `POST /api/mines/open` — JSON: `{ "roundId": "...", "cellIndex": 0 }`
- `POST /api/mines/cashout` — JSON: `{ "roundId": "..." }`

Every POST requires a unique `Idempotency-Key` header. Balances are integer virtual coins represented as PostgreSQL BIGINT. The server alone generates mine positions and calculates payouts. Mine positions are never returned while a round remains active.

## Deployment requirements

Use a Node.js host and managed PostgreSQL. Configure `DATABASE_URL`, `TELEGRAM_BOT_TOKEN`, `ALLOWED_ORIGINS`, and `PORT` as host-side secrets/environment variables. GitHub Pages cannot host the Node.js API. Configure the Telegram Mini App URL with BotFather after the frontend is wired to the deployed API.

## Security notes

- Do not commit `.env`, tokens, passwords, or database credentials.
- HTTPS is required in production.
- Use a dedicated production database and backups.
- Restrict CORS to the actual frontend origin.
- Apply database migrations before deploying new backend code.
- This is a foundation, not a production launch approval: run integration tests against PostgreSQL and review concurrency/error handling before public use.

# Dramify

Premium short-drama streaming app: Dricoin virtual currency, monthly Premium subscription,
and the Golden Wheel (up to 5 spins per cycle) that can win a 7-day Gold Card.

- **API:** Node.js 25 + Express 5 + built-in SQLite (`node:sqlite`). No native build step.
- **Web app:** React 19 + Vite (mobile-first, responsive). Includes the admin dashboard at `/admin`.
- **Tests:** Node's built-in test runner (`node --test`), 29 tests covering the critical rules.

## Run locally

Requirements: Node 22.13+ (tested on Node 25.9), ffmpeg (only to generate the placeholder video).

```bash
npm install
npm --prefix web install
npm run media:generate        # creates a placeholder video in media/videos/
npm run build:web             # builds the web app into web/dist
npm start                     # API + web app on http://localhost:3000
```

For development with hot reload: `npm run dev:api` plus `npm --prefix web run dev`
(Vite proxies `/api` and `/media` to the API on port 3100 by default; set `API_ORIGIN` to change it).

The first start seeds a demo catalogue and demo accounts (see `docs/ADMIN_GUIDE.md`).

## Tests

```bash
npm test
```

Covers: spin cap (5/cycle), idempotent spins, Dricoin ledger (no negative balance, no double credit),
Gold Card timing and stacking, "activate later" Gold Cards, access rules, unlock confirmation,
webhook signature and replay protection, signed media URLs, path traversal, password policy,
role permissions and rate limiting.

## Project layout

```
server/src/
  config.js           environment and safety checks (refuses sandbox payments in production)
  db.js               schema and transaction helper
  security.js         hashing, tokens, HMAC signing, rate limiting
  services/           business rules: wallet ledger, wheel, access, billing, content, auth, media
  routes/             HTTP endpoints, one file per area
  seed.js             demo catalogue and accounts
server/tests/         automated tests
web/src/              React app (pages/, admin/, components/)
docs/                 deployment and admin guides
```

## Security model

- Every balance change, spin, Gold Card grant and content access check runs on the server.
  The client only shows what the server returns.
- Dricoin debits require `confirmed: true` and an idempotency key. Balances can't go negative.
- Spins are consumed by a conditional `UPDATE ... WHERE used < max`, inside one immediate transaction.
- Premium episodes return media only through HMAC-signed URLs that expire (default 10 minutes).
- Admin actions are permission-checked per role and written to the audit log.
- Passwords use scrypt; session tokens and one-time tokens are stored only as SHA-256 hashes.

See `docs/DEPLOYMENT.md` and `docs/ADMIN_GUIDE.md`.

## Known gaps before launch

- Real payment provider and store billing (Google Play / App Store) are not connected.
  The `sandbox` mode is for development only and is blocked when `NODE_ENV=production`.
- Sign-in with Google/Apple and phone verification are not implemented.
- Email is written to an outbox table; connect a mail provider before launch.
- Daily missions are shown, but their claim action is not implemented.
- Arabic UI text and RTL layout are not implemented yet.
- Video and images are placeholders. Only upload media you have rights to.
- The rate limiter is in-memory; use a shared store (e.g. Redis) when running several instances.
- Legal text on the Terms, Privacy and Refund pages is placeholder text and must be reviewed by counsel.

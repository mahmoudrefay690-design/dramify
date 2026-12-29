# Deployment

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `NODE_ENV=production` | yes | Enables production checks and hides dev-only endpoints. |
| `DRAMIFY_SECRET` | yes in production | Signs media URLs and dev secrets. Use 48+ random bytes. The server refuses to start without it. |
| `PAYMENT_MODE` | yes | `provider` in production. `sandbox` is refused in production. |
| `PAYMENT_WEBHOOK_SECRET` | yes with `provider` | Verifies webhook signatures (HMAC-SHA256 over the raw body, header `x-signature`). |
| `DB_PATH` | no | SQLite file path. Default: `data/dramify.db`. |
| `MEDIA_DIR` | no | Folder for video and image files. Default: `media/`. Keep it outside the web root. |
| `PORT` | no | Default 3000. |
| `SEED_DEMO` | no | Set to `0` in production so demo accounts are not created. |
| `REQUIRE_VERIFIED_EMAIL` | no | Default on. Set to `0` only for testing. |

## Steps

1. Generate a secret: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.
2. Set the variables above in your host's secret store (never in the repo).
3. `npm ci && npm --prefix web ci && npm run build:web`.
4. Start with `NODE_ENV=production SEED_DEMO=0 npm start`.
5. Put the app behind HTTPS (a reverse proxy such as Caddy or nginx). The app sets `trust proxy` for one hop.
6. Back up the SQLite file (`data/dramify.db`) with WAL-aware tools (e.g. `sqlite3 .backup`).

## Payments and store rules

- Connect a payment provider (or Google Play / App Store billing) and point its webhook at `POST /api/webhooks/payments`.
- Fulfilment happens only from a verified webhook (`payment.succeeded`), once per event id.
- Recurring subscription billing is cancelled in the store or provider; the app only stops renewal.
- Before launch, review Google Play and App Store rules for digital goods and any "chance" mechanic
  (the Golden Wheel). Keep it free to play and clearly disclosed, as the spec requires.

## Health and operations

- `GET /api/health` returns `{ ok, time, paymentMode }`.
- Gold Card expiry runs every minute from server time.
- Audit logs are in the `audit_logs` table and in the admin Audit page.

## Mobile apps

The web app is responsive and works as a PWA-style site. A native Android/iOS build (Flutter or React Native)
needs those SDKs and store accounts, which this sandbox does not have. It would call the same `/api` endpoints.

# CleanProof API

Backend for **CleanProof** — proof-of-work cleaning reports for professional cleaners.
Node.js + Express + SQLite (via `better-sqlite3`), JWT authentication.

## Quick start

```bash
cd server
npm install
npm run dev        # starts on http://localhost:4000 with auto-reload
npm test           # end-to-end API tests (in-memory DB)
```

The SQLite database is created automatically at `server/data/cleanproof.db`.
Configuration is via environment variables — see [.env.example](.env.example).
`JWT_SECRET` **must** be set in production.

## How it maps to the frontend

The React app (`CleanProof.jsx`) currently persists to device storage. To go
multi-user, replace its `store` layer with calls to this API:

| Frontend concept | API |
|---|---|
| Sign up / log in modal | `POST /api/auth/signup`, `POST /api/auth/login` |
| "Forgot password?" | `POST /api/auth/forgot-password` → `POST /api/auth/reset-password` |
| `meta.user`, `plan`, `accent` | `GET /api/me`, `PATCH /api/me` |
| Report list / wizard save / edit / delete | `GET/POST /api/reports`, `GET/PUT/DELETE /api/reports/:id` |
| Free plan 3-reports/month gate | enforced server-side; `403 report_limit` on `POST /api/reports` |
| Public view-only link toggle | `PATCH /api/reports/:id/sharing` |
| `cleanproof.app/r/<publicId>` share page | `GET /api/public/reports/:publicId` (no auth) |
| Saved properties (Pro) | `GET/POST /api/properties`, `DELETE /api/properties/:id` |
| Upgrade to Professional | `POST /api/billing/upgrade` (Stripe stub, see below) |

Photos stay exactly as the frontend produces them — compressed JPEG data URLs
embedded in the report document — so no separate upload step is needed. The
JSON body limit is 30 MB to accommodate photo-heavy reports.

## Authentication

All `/api/me`, `/api/reports`, `/api/properties` and `/api/billing` routes
require a bearer token:

```
Authorization: Bearer <token from signup/login>
```

Errors are always `{ "error": { "code": "...", "message": "..." } }`.

## Endpoints

### Auth (rate-limited)

| Method | Path | Body | Notes |
|---|---|---|---|
| POST | `/api/auth/signup` | `{ name?, email, company?, password }` | password ≥ 8 chars → `201 { token, user }` |
| POST | `/api/auth/login` | `{ email, password }` | → `{ token, user }` |
| POST | `/api/auth/forgot-password` | `{ email }` | always 200; token logged server-side (no email provider wired yet; returned as `debugToken` outside production) |
| POST | `/api/auth/reset-password` | `{ token, password }` | tokens expire after 1 h |

### Account

| Method | Path | Notes |
|---|---|---|
| GET | `/api/me` | current user (`id, email, name, company, plan, accent`) |
| PATCH | `/api/me` | update `name`, `company`; `accent` requires Pro |
| DELETE | `/api/me` | permanently deletes the account, its reports and properties |

### Reports

| Method | Path | Notes |
|---|---|---|
| GET | `/api/reports` | newest first; includes `usage: { reportsThisMonth, limit }`. `?summary=1` returns lightweight rows without photos |
| POST | `/api/reports` | full report document from the wizard; `403 report_limit` when a Free account hits its monthly allowance |
| GET | `/api/reports/:id` | |
| PUT | `/api/reports/:id` | full-document update |
| PATCH | `/api/reports/:id/sharing` | `{ enabled: boolean }` — toggles the public link |
| DELETE | `/api/reports/:id` | |

The report document matches the frontend shape (`property`, `rooms[].tasks`,
`rooms[].photos`, `issues`, `comments`, `confirmName`, `signature`). Server-owned
fields (`id`, `publicId`, `createdAt`, ownership) are assigned by the API and
cannot be set by the client. Input is validated and length-capped.

### Public share links (no auth)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/public/reports/:publicId` | `{ report, branding: { plan, accent } }`; 404 unless the owner enabled sharing. Public ids are 128-bit random tokens |

### Saved properties (Pro only — `403 pro_required` otherwise)

| Method | Path | Body |
|---|---|---|
| GET | `/api/properties` | |
| POST | `/api/properties` | `{ name, client?, type?, defaultRooms? }` |
| DELETE | `/api/properties/:id` | |

### Billing (stub)

| Method | Path | Notes |
|---|---|---|
| POST | `/api/billing/upgrade` | sets plan to `pro` |
| POST | `/api/billing/downgrade` | sets plan to `free` |

These are deliberate placeholders so the Professional flow works end to end.
For launch, replace them with Stripe Checkout + a webhook that flips `plan`
on `customer.subscription.*` events (outline in `src/routes/billing.js`).

## Design notes & next steps

- **SQLite** keeps ops at zero for an MVP (single file, WAL mode, foreign keys
  cascade deletes). Report/property documents are stored as JSON columns with
  indexed ownership/timestamps, so migrating to Postgres later is mechanical.
- **Plan limits are server-enforced**: monthly report cap (UTC calendar month),
  pro gating for saved properties and custom accent colours.
- **Rate limiting** on auth routes is in-memory (single process). Use a shared
  store if you scale horizontally.
- Next steps for production: Stripe billing, transactional email for password
  resets, object storage (S3/R2) for photos instead of inline data URLs, and
  request logging/metrics.

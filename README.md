# CleanProof

Proof-of-work cleaning reports for professional cleaners: document completed
work with checklists and before/after photos, flag issues, and share a
view-only report link with property owners.

- **`server/`** — the backend API (Node.js + Express + SQLite, JWT auth).
  See [server/README.md](server/README.md) for setup and the full endpoint
  reference.
- **`client/`** — the React app (Vite), wired to the API: real accounts,
  server-stored reports, enforced plan limits, and working public share
  links at `#/r/<publicId>`. Demo mode still works entirely in memory.

## Run it

```bash
# terminal 1 — API on :4000
cd server && npm install && npm run dev

# terminal 2 — app on :5173 (proxies /api to :4000)
cd client && npm install && npm run dev
```

Then open http://localhost:5173.

## Tests

```bash
cd server && npm test   # end-to-end API tests against an in-memory DB
```

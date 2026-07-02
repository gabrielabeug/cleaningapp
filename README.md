# CleanProof

Proof-of-work cleaning reports for professional cleaners: document completed
work with checklists and before/after photos, flag issues, and share a
view-only report link with property owners.

- **`server/`** — the backend API (Node.js + Express + SQLite, JWT auth).
  See [server/README.md](server/README.md) for setup and the full endpoint
  reference.
- The React frontend currently lives as a single-file prototype
  (`CleanProof.jsx`) that persists to device storage; the server README
  documents how each screen maps onto the API.

## Run the API

```bash
cd server
npm install
npm run dev    # http://localhost:4000
npm test
```

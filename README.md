# Two Pins

Private date-places board for two, built as an iPhone PWA.
Design source: `design/prototype.html` (Open Design export) and brief: `design/brief.md`.

## Stack
- Vite + React + TypeScript, `vite-plugin-pwa` (installable, offline cache)
- Design CSS ported verbatim: `src/styles/design.css`; device shell: `src/styles/shell.css`
- Map: MapLibre GL + OpenFreeMap vector tiles (no key), style in `src/map/style.ts`, lazy-loaded
- Planned: Cloudflare Pages + Functions, D1 (data), R2 (photos), Cloudflare Access (login wall)

## Commands
```bash
npm install
npm run db:reset:local   # create the local database with the 3 seed places
npm run build && npm run dev:api   # local API (Pages Functions + D1) on :8788
npm run dev       # http://localhost:5173 (also on your LAN / Tailscale IP); /api proxies to :8788
npm run build     # type-check + production build to dist/
npm run preview   # serve dist/ at http://localhost:4173 (service worker active)
npm run typecheck # app + API
```

## Privacy
Every `/api` call must carry a valid Cloudflare Access token for one of the two emails in the
`users` table (`functions/_lib/auth.ts` checks signature, audience, issuer and expiry). No token,
no data, even if Access is misconfigured. Locally, `.dev.vars` sets `DEV_EMAIL` (localhost only).

## Data
D1 database `twopins` (schema `migrations/`, seed `seed/seed.sql`: the 3 real places from the brief).

## Status
Places grid, filters, add place, Map tab with pins/clusters, place detail tray, light/dark.
Data comes from D1 through the API (hearts, notes, adding places). Calendar and Us tabs are placeholders.
Next: deploy to Cloudflare Pages behind Cloudflare Access.

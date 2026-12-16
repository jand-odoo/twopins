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
npm run dev       # http://localhost:5173 (also on your LAN / Tailscale IP)
npm run build     # type-check + production build to dist/
npm run preview   # serve dist/ at http://localhost:4173 (service worker active)
```

## Status
Step 1: Places grid, filters, add place, Map tab with pins/clusters, place detail tray,
light/dark. Data is sample data in memory (`src/data/places.ts`). Calendar and Us tabs are placeholders.

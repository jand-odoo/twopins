# Two Pins

Private date-places board for two, built as an iPhone PWA.
Design source: `design/prototype.html` (Open Design export) and brief: `design/brief.md`.

## Stack
![How Two Pins is built: the app on both iPhones, Cloudflare behind the login wall, and the outside helpers](docs/how-its-built.png)

- Vite + React + TypeScript, `vite-plugin-pwa` (installable, offline cache)
- Design CSS ported verbatim: `src/styles/design.css`; device shell: `src/styles/shell.css`
- Map: MapLibre GL + OpenFreeMap vector tiles (no key), style in `src/map/style.ts`, lazy-loaded
- Cloudflare Pages + Functions (project `twopins`), D1 (data), R2 (photo files, private bucket `twopins-photos`), Cloudflare Access (login wall)

## What's in the app
- **Places**: cards, search, filters (area, budget, status, expiring soon, activity, mood, deals, liked), add a place, "ends soon" badge; hold a card to archive places (they wiggle with a −), then restore or delete them under Filters › Status › Archived (`PUT|DELETE /api/places/:id/archive`; Muse sees `archived_at`)
- **Map**: a switch on top: “To visit” (each pin says what kind of place, its name and its planned date; quick filters) or “Visited” (our photo on each pin with the number of visits; the same map as Us › “Our places”, a pin opens its latest memory). Anywhere in the world (opens on the places around you, else Hong Kong; a place in another city flies there; prices in each place's own currency); place detail with hearts, status, notes, plan a date, mark as visited, our visits there (each opens its memory), one link button that says what it opens (“Reel”, “Post”, “Account” or “Website”); with both a `source_url` and the place's own account it says “Instagram” (“Links” with a website) and grows into a card to pick which (`src/components/LinksMenu.tsx`)
- **Calendar**: shared month view (you, partner, together), multi-day bands, day agenda; whole-day plans (no times) picked with a range calendar, with their own picture when no place is linked, hold and drag to reorder a day
- **Us**: our two faces with today's mood (tap yours to pick one of 19 moods, or the dashed last tile opens a picker for any emoji: `src/components/EmojiPicker.tsx`, list in `src/data/emoji.ts`; `POST /api/mood`; moods clear every day at 5 am HK), upcoming dates (today onwards; swipe to fade to the next), favourites, memories timeline with photos and both our ratings (each of us sets only our own, shown in our own colour; the latest 5; "See all" opens every one by month), "Our places" map of where we've been, with a chip per country once there are two, milestones, recent notes
- **Notifications**: Settings › Notifications turns them on for that phone (home-screen app, iOS 16.4+). The other person's new mood, place, note or plan, and every place Muse adds, arrive as a notification; never your own. Web Push from the Pages Functions (`functions/_lib/push.ts`, end-to-end encrypted), phones in `push_subs`, `GET|POST|DELETE /api/push`; the service worker part is `public/push-sw.js`. Keys: `VAPID_PUBLIC` and `VAPID_PRIVATE` Pages secrets (local copy in `.dev.vars`)
- **Settings**: both profiles (name, initials, photo), anniversary countdown, light/dark/system
- **Feels native**: swipe from the left edge (or the phone's back) closes the top screen; drag/flick the place panel, the day panel and sheets; swipe months; pull to refresh; screen transitions

Planning a date for a place marks it *planned*; adding a memory marks it *done* and keeps the rating (our average, rounded).
A date that's over marks itself as visited the next time the app loads (`settlePastDates`). "We didn't go" on its memory undoes that for good (`events.skipped`); mark it as visited again from the Calendar.

## Live
- https://twopins.jonathanandika.com (also `twopins.pages.dev`, `*.twopins.pages.dev`), all behind Access
- Access: team `jetstream1718`
  - app "Two Pins": policy `Us` (allowed emails), email-code login, 1-month sessions
  - app "Two Pins - Muse API": `twopins.jonathanandika.com/api/muse` only, bypass; the Function checks the service key
- Pages secrets: `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, `MUSE_API_KEY`
- Image helper: Worker `twopins-images` (no public URL; Pages reaches it via service binding `IMAGER`). Deploy: `npm run deploy:images`
- Live updates: Worker `twopins-live` with the `LiveRoom` Durable Object (WebSocket Hibernation, free plan). Open apps join via `GET /api/live` (behind Access); after any change the API tells the room and every app reloads its data. Deploy: `npm run deploy:live` (before the Pages deploy). New app versions reload themselves once installed.
- Deploy: `npm run deploy` · DB schema: `npx wrangler d1 migrations apply twopins --remote`
- Add a person: add their email to the Access policy `Us` **and** `UPDATE users SET email='…', display_name='…', initial='…' WHERE key='partner'`

## Commands
```bash
npm install
npm run db:reset:local   # create the local database with the 3 seed places
npm run build && npm run dev:api   # local API (Pages Functions + D1) on :8788
npm run dev:images  # local WebP helper (start before dev:api so it connects)
npm run dev:live    # local live-updates room (start before dev:api so it connects)
npm run dev       # http://localhost:5173 (also on your LAN / Tailscale IP); /api proxies to :8788
npm run build     # type-check + production build to dist/
npm run preview   # serve dist/ at http://localhost:4173 (service worker active)
npm run typecheck # app + API
```

## Privacy
Every app `/api` call must carry a valid Cloudflare Access token for one of the two emails in the
`users` table (`functions/_lib/auth.ts` checks signature, audience, issuer and expiry). No token,
no data, even if Access is misconfigured. Locally, `.dev.vars` sets `DEV_EMAIL` (localhost only).
Photos are resized on the phone, converted to WebP by the private Worker
`twopins-images` (`workers/images`, Cloudflare Images; free up to 5,000 a month; original kept if it fails) and stored in the private R2 bucket `twopins-photos`, served only through the same check.

`/api/muse/*` is the one exception to the login: it needs `Authorization: Bearer <MUSE_API_KEY>`
(compared in constant time) and can read and write places and plans. Memories it can read (note, stars: `ratings` by person, `rating` the average) but not change, and it never gets our photos.

## Data
D1 database `twopins` (schema `migrations/`, seed `seed/seed.sql`: the 3 real places from the brief).
Tables: `users`, `places`, `saves`, `hearts`, `comments`, `events` (calendar entries and memories), `memory_ratings` (each person's 1–5 stars for a memory), `photos`, `moods` (every mood check-in; the latest per person is shown), `push_subs` (phones with notifications on), `settings`. Photo files are in R2 under their photo id; the `photos` table keeps who added each one. Memories, plans, and places hold up to 10 of our photos each. The cover has its own column, the rest is a JSON list of ids in order: `events.memory_photo` + `memory_more`, `events.photo` + `photo_more`. A place has Muse's cover (`image_url`) and our photos (`places.photos`); it shows the ones from our memories there (latest first), ours, then the cover; while there's nothing of ours, a date's own picture stands in. The first of those is the place's picture on every screen (`withPictures` in `src/data/days.ts`); a date shows its own photo first, then its place's picture. "Add photos" on a place we've been to puts them in that visit's memory (the latest, unless another is picked; a date that's on today counts, and becomes a memory); before that they go in `places.photos`. Saving sends the list the edit started from (`photos_were`), so photos the other phone added meanwhile are kept. Lists and cards load a 512 px copy (`small/<id>`, `?size=small`), and the app keeps photos on the phone after the first load.

## Where?
A date, memory or place gets its location from one search (`src/components/Where.tsx`): our places first, then Google Maps, or a pin dropped on the map.
Our server asks Google (Places API (New), `functions/_lib/google.ts`), so the key never reaches the phones: it's the Pages secret `GOOGLE_PLACES_KEY` (locally in `.dev.vars`).
At most 300 calls a day, counted in `settings.google_calls`; over that the search says so and dropping a pin still works. The phone's own location is never sent: results lean towards our latest date's place.

Somewhere that isn't in our list is kept as a *spot*: a row in `places` with `collection = 'spots'`, shown on "Our places" but never in the Places list or to Muse's `/places`. Picking the same Google place again reuses it.
From Google we keep the id, name, address, area, country and pin. Each time the app loads, pins older than 25 days are looked up again and places without a `country` get one (3 at a time, in the background).

## Muse API

Base URL: `https://twopins.jonathanandika.com/api/muse`
Auth: `Authorization: Bearer $TWOPINS_API_KEY`. The key is a Pages secret; a copy for setting up Muse
is in `~/.config/twopins/muse.env` on the homelab (mode 600). Never commit it or paste it in chat.
To rotate: generate a new key, `wrangler pages secret put MUSE_API_KEY --project-name twopins`, update Muse.

All responses are JSON. Errors look like `{"error": "currency must be a currency code like HKD or JPY"}` with status 400/401/404.

| Method | Path | What it does |
|---|---|---|
| `GET` | `/places?status=idea` | List places (optional status filter), with `hearts`, `saved_by`, `both_hearted` |
| `POST` | `/places` | Create a place. **With an existing `slug` it updates that place instead** (same reel shared twice) |
| `GET` | `/places/:slug` | One place, with `hearts` and `comments` (who wrote what, when) |
| `PATCH` | `/places/:slug` | Update any fields, e.g. `status`, `valid_until`, `notes`. `address`, `lat`, `lng`, `approx` and `country` are left alone on a place whose location we picked from Google (it has a `google_id`), unless `google_id` is sent too; same for `POST` |
| `PUT` | `/places/:slug/image` | Set the cover photo: send the image bytes, or JSON `{"url": "https://…", "alt": "…"}` to fetch it |
| `GET` | `/plans?when=upcoming` | Our plans, soonest first: `when` is `upcoming` (default), `past` or `all`; or a range with `from` and `to` (YYYY-MM-DD). Also `today` (Hong Kong) and `people` (owner key → name) |
| `POST` | `/plans` | Add a plan: `title`, `start_day`; optional `end_day`, `owner` (`both` (default) = a date together, `jonathan`, `partner`), `place_id` (a place slug, only with `both`), `note`. The same owner, title and days sent twice is added once (`created: false`) |
| `GET` | `/plans/:id` | One plan |
| `PATCH` | `/plans/:id` | Change only the fields sent. A new `start_day` alone keeps the plan's length; `place_id: null` unlinks the place |
| `DELETE` | `/plans/:id` | Remove a plan (can't be undone; the reply repeats what was removed) |
| `PUT` / `DELETE` | `/plans/:id/image` | Set (same body as a place's image) or take off the cover picture of a plan whose place has no picture (if we added more photos, taking it off shows the next one) |
| `GET` | `/refresh` | **No key needed** (Muse's 30 s checker can't hold secrets). Returns only `{"refresh_requested_at", "last_swept_at"}`, `no-store`. With the key, also `refresh_requested_by` |
| `POST` | `/refresh/ack` | After a sweep: `{"swept_at": "2026-12-16T16:21:00+08:00"}` sets `last_swept_at` (doesn't clear the request) |

A plan's `status` is `upcoming`, `visited`, `didnt_go` or `past` (someone's own plan that's over). Visited ones are memories:
changing them answers 409. Both phones get a notification whenever Muse adds, changes or removes a plan.

**Ask Muse button:** the ↻ button on Places calls `POST /api/refresh-request` (logged-in app route; taps within 60 s
reuse the last request). Muse polls `GET /refresh`; when `refresh_requested_at` is newer than the last one it acted on,
it sweeps the inbox and acks. The app checks every 15 s for up to 2 min, then reloads. Timestamps are ISO 8601 (UTC `Z`).

Fields (all optional except `name` and `area` on create):
`slug` (lowercase-dashes, max 60), `name`, `area`, `address`, `lat`, `lng` (anywhere in the world), `approx` (bool),
`category` (market / cafe / restaurant / activity / viewpoint / museum / beach / bar / other), `label`,
`vibe` (list of words), `mood`, `indoor_outdoor` (indoor / outdoor / both), `price_per_person` (int, in `currency`), `currency` (three-letter code such as HKD, JPY, TWD; default HKD; the old `price_per_person_hkd` is still accepted and means HKD),
`price_from` (bool), `price_note`, `deal` (short badge, e.g. "50% OFF"), `hours`, `valid_until` (YYYY-MM-DD),
`booking`, `description`, `notes`, `image_url`, `image_alt`, `image_w`, `image_h`, `source_type`
(reel / screenshot / chat / manual; default reel), `source_url` (the reel or post), `instagram` (the place's own account: `@name`, `name` or its link; stored as `name`), `google_id` (Google's place id, so the app's Google Maps button opens the exact page; without it the button searches by name and address), `country` (two letters; found by itself when left out), `status` (idea / shortlisted / planned / done / expired),
`planned_date`, `rating` (1–5), `saved_by` (list of `jonathan` / `partner`: who shared the reel).

```bash
source ~/.config/twopins/muse.env
H="Authorization: Bearer $TWOPINS_API_KEY"

# Create (or update, if the slug exists)
curl -s -X POST "$TWOPINS_API/places" -H "$H" -H 'content-type: application/json' -d '{
  "slug": "sheung-wan-tea-house", "name": "Tea House", "area": "Sheung Wan",
  "category": "cafe", "vibe": ["cozy", "rainy-day"], "price_per_person": 80, "currency": "HKD",
  "lat": 22.2863, "lng": 114.1503, "valid_until": "2027-02-01",
  "source_url": "https://www.instagram.com/reel/…", "saved_by": ["jonathan"]
}'

# List ideas
curl -s "$TWOPINS_API/places?status=idea" -H "$H"

# Hearts and comments for one place ("she hearted X and commented Y")
curl -s "$TWOPINS_API/places/sheung-wan-tea-house" -H "$H"

# Update fields
curl -s -X PATCH "$TWOPINS_API/places/sheung-wan-tea-house" -H "$H" -H 'content-type: application/json' \
  -d '{"status": "shortlisted", "notes": "Hours checked on the official site."}'

# Our next plans, then move one and rename it
curl -s "$TWOPINS_API/plans" -H "$H"
curl -s -X PATCH "$TWOPINS_API/plans/event-…" -H "$H" -H 'content-type: application/json' -d '{"start_day": "2027-01-16", "title": "Hike, then noodles"}'

# Cover photo from a file (JPEG, PNG, WebP, GIF, HEIC or AVIF, up to 15 MB; ?alt= is optional)
curl -s -X PUT "$TWOPINS_API/places/sheung-wan-tea-house/image?alt=Tea%20set" -H "$H" \
  -H 'content-type: image/jpeg' --data-binary @cover.jpg

# …or from a link (https only; download it right away, Instagram links expire)
curl -s -X PUT "$TWOPINS_API/places/sheung-wan-tea-house/image" -H "$H" -H 'content-type: application/json' \
  -d '{"url": "https://example.com/cover.jpg", "alt": "Tea set"}'
```

Photos are shrunk to at most 1600 px on the long side and converted to WebP. The reply gives the stored
photo: `{"id": "…", "image": {"url": "/api/photos/…", "type": "image/webp", "width": 1600, "height": 1067, "bytes": 37484}}`.
A new cover replaces the old one (the old photo is deleted). `/api/photos/…` needs the app login, so only you two can see it.

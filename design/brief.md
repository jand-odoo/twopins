# Handoff bundle: Two Pins

**For Jonathan:** give the other AI agent this single file. It contains the full project brief plus the seed data embedded at the end, so no separate `places.json` file is needed.

**Starter prompt to paste with this file:**

> Build the MVP described in the attached brief. Read the whole file first, including the seed data in Appendix A. Before writing code, confirm your stack choice and list any credentials/accounts you need from me (for example Vercel/Supabase), but do not ask me to paste API keys or passwords into chat. Use placeholder display names/emails for the two allowlisted users until I provide them. Build to the acceptance criteria in section 10, keep everything behind auth with no public signup, and document the Muse API from section 7 in the repo README with curl examples. When done, give me: the deployed URL, how each of us logs in, how I add the real allowlist emails, and exactly what API base URL + service-key setup Muse needs afterwards (without exposing the key in chat).

---

# Project Idea: Two Pins — Date Place Ideas Board (@twopins.io)

**Handoff brief for the AI agent building this website.**
Written 2026-12-15. Owner: Jonathan (Hong Kong). Read this whole file before building.

---

## 1. The idea in one paragraph

Jonathan and his girlfriend constantly see Instagram reels of date-worthy places
in Hong Kong (cafes, markets, activities, viewpoints, restaurants) and then lose
them. This project turns those reels into a shared, visual, interactive website:
either of them shares a reel to a dedicated Instagram account
(**@twopins.io**), an AI assistant (Muse) reads that account's DMs, extracts
the place from the reel, verifies the real price/hours, and stores it as a
structured entry. The website shows all saved places on a map and as cards,
lets both of them heart/vote, comment, add their own ideas, and plan a date
from the shortlist. Think "shared Pinterest board + map + planner, fed by
Instagram DMs, curated by an AI."

## 2. Users

- **Jonathan** — primary user, Hong Kong based, iPhone user.
- **His girlfriend** — must be able to access AND interact with the website
  (not view-only). This is a hard requirement, explicitly stated.
- **Muse (AI assistant)** — a third "user" via API: inserts/updates places
  extracted from Instagram reels, reads votes/comments/status to help plan.

Only these two humans should ever have access. This is a private couple's tool,
not a public product. No public signup.

## 3. How ideas get in (the pipeline)

1. Jonathan (or his girlfriend) shares an Instagram reel/post to
   **@twopins.io** via DM, optionally with a note ("budget", "anniversary",
   "must go", etc.).
2. Muse reads @twopins.io's inbox (Instagram Messages is already connected
   on Muse's side; Jonathan's main account @jonathandika DMs are deliberately
   NOT connected and must stay that way).
3. Muse watches/reads the reel, extracts: place name, area, category, vibe,
   price, hours, expiry, booking requirements, source reel URL.
4. Muse verifies details against official sources where possible. Important
   lesson from real examples: reel headlines often show member/child prices,
   not what Jonathan would actually pay (e.g. "HK$85" was an annual-member
   price; real price HK$100. "HK$92" was a child fare; adult HK$165).
   The stored price must be the real per-person price for a regular adult,
   with a note explaining catches.
5. Muse inserts the place into the website's database via API (see §7).
6. Both humans see it on the site, heart/comment, and eventually plan a date.

The builder does NOT need to build the Instagram ingestion. Muse handles it.
The builder only needs to provide a clean database + API Muse can write to.

**Scope note (2026-12-15):** @twopins.io is a *general* save inbox — Jonathan
also shares non-place reels (e.g. GitHub project ideas). Muse routes each
save to the right collection. This website (Two Pins) is the places/date
collection only; a projects board may come later on the same backend.
Design the schema so a second collection type can be added without a rewrite.

## 4. Core features (MVP)

### Must have
- **Login for exactly two people.** Email magic-link login (allowlist of two
  emails) preferred; a shared passcode is an acceptable simpler fallback.
  No public registration. All pages behind auth.
- **Place cards grid** — photo (or nice placeholder), name, area, category,
  vibe tags, price per person (HKD), status, both users' hearts.
- **Map view** — Hong Kong map with a pin per place (Leaflet + OpenStreetMap
  is fine and free). Clicking a pin opens the place. Cards and map should
  stay in sync (hover/tap card highlights pin).
- **Filters** — by area/district, category, vibe, budget range, status,
  indoor/outdoor, and "expiring soon" (places with a valid_until date).
  Search by name.
- **Heart / vote** — each user can heart a place. Places both hearted get a
  special highlight ("both love it"). Sort by most-hearted.
- **Comments** — simple comment thread per place, showing who wrote it.
- **Status workflow** — idea → shortlisted → planned → done (plus expired).
  Either user can change status. "Done" places move to a memories section
  where they can add a rating and a note/photo from the actual date.
- **Add a place manually** — form (name, area, address, category, vibe,
  price, hours, link, notes) for ideas that didn't come from a reel.
- **Place detail view** — everything: description/notes, address, hours,
  price + price notes/catches, booking info, expiry countdown if any,
  source reel link, comments, hearts, status control, "open in Google Maps"
  link.
- **Mobile-first responsive design.** Both users will mostly use phones.
  It should feel like a polished consumer app, not an admin panel.

### Nice to have (phase 2)
- **Date planner** — pick a date, drag/select 2-4 places, see them as a
  timeline with a route on the map and total estimated cost for two.
- **"Surprise me" / spin** — random pick from shortlisted places, weighted
  by hearts.
- **Weather-aware suggestions** — rainy day → indoor places first.
- **Expiry reminders** — highlight places whose offer/event ends within
  14 days (e.g. a cable-car promo ending 2027-01-10).
- **Photo upload** for done dates (memories).
- PWA installability (add to home screen).

## 5. Data model

Suggested tables (adapt names to the stack):

**users** — id, email, display_name, avatar_color
(Exactly two rows, seeded. Display names configurable; girlfriend's name TBD.)

**places**
- id (uuid)
- name (text, required)
- slug (text, unique)
- area (text) — e.g. "Central", "Tung Chung / Lantau"
- address (text)
- lat, lng (float, nullable — Muse or builder geocodes)
- category (text) — market / cafe / restaurant / activity / viewpoint /
  museum / beach / bar / other
- vibe (text[]) — e.g. ["christmas", "evening", "walkable"]
- indoor_outdoor (text) — indoor / outdoor / both
- price_per_person_hkd (int, nullable)
- price_note (text) — catches, what's included/excluded
- hours (text)
- valid_until (date, nullable) — for limited offers/events
- booking (text) — "none", "same-day on-site", "reserve online", etc.
- description (text)
- notes (text)
- image_url (text, nullable)
- source_type (text) — reel / screenshot / chat / manual
- source_url (text, nullable) — link to the reel/post
- added_by (text) — "jonathan" / "girlfriend" / "muse"
- status (text) — idea / shortlisted / planned / done / expired
- planned_date (date, nullable)
- rating (int 1-5, nullable, after done)
- created_at, updated_at

**hearts** — place_id, user_id, created_at; unique(place_id, user_id)

**comments** — id, place_id, user_id, body, created_at

**plans** (phase 2) — id, title, date, created_by; **plan_items** —
plan_id, place_id, sort_order, start_time, note

## 6. Seed data

Three real places already collected (full JSON in `places.json` next to this
file — import it):

1. **Harbour Christmas Market, Central** — free entry, Anchor Plaza opposite
   Central Piers 9-10, daily 12:00-21:00 in Dec 2026 season. Status: planned.
2. **Ocean Park animal feeding programmes** — HK$100-120 per feeding ticket
   plus park admission, same-day on-site purchase. Status: idea.
3. **Ngong Ping 360 cable car** — locals-only half price, adult HK$165
   round trip (Crystal cabin up, Standard down), HKID required,
   **valid until 2027-01-10**. Status: idea.

Geocode these three so the map works on day one.

## 7. API for Muse (the AI assistant)

Muse needs programmatic access to keep the board updated from reels:

- Authenticate with a **service API key** (server-side only, never exposed
  to the browser). Muse stores it in a secure vault.
- Endpoints (REST or direct DB access, e.g. Supabase service role):
  - `POST /api/places` — create a place (full fields above)
  - `PATCH /api/places/:id` — update fields/status
  - `GET /api/places` — list, filterable by status
  - `GET /api/places/:id` — detail incl. hearts and comments
    (so Muse can report "she hearted X and commented Y")
- Idempotency: accept a client-supplied slug; creating with an existing slug
  updates instead of duplicating (the same reel may be shared twice).
- Return clear JSON errors. Document the API in the repo README with curl
  examples so Muse can use it without reading source code.

## 8. Recommended tech stack

Free-tier friendly, boring and reliable:

- **Frontend/hosting:** Next.js (or Astro/SvelteKit) on **Vercel**
- **Database + auth:** **Supabase** (Postgres, magic-link auth, row-level
  security restricted to the two allowlisted emails, storage for photos)
- **Map:** Leaflet + OpenStreetMap tiles (free, no API key)
- **Styling:** Tailwind CSS. Warm, romantic-but-clean design; dark mode
  support is a plus. No purple/blue gradients. No emojis as UI icons —
  use proper icons (e.g. Lucide).
- Custom domain optional later; a vercel.app subdomain is fine for MVP.

Equivalent stacks are fine (e.g. Cloudflare Pages + D1, Firebase) as long as:
both humans can log in and interact from their phones, Muse can write via
API, and running cost is ~HK$0/month.

## 9. Privacy & safety requirements

- Everything behind auth; no public pages, no SEO indexing (robots noindex).
- Only the two allowlisted accounts can read or write. Test this.
- The site stores only date-place data — never DM contents, never
  credentials. Source reel links are fine.
- API keys/service keys server-side only; never in client JS or git.
- Jonathan is privacy-conscious (that's why the reel inbox is a separate
  discreet Instagram account). Default to the most private sensible option.

## 10. Acceptance criteria (MVP done when…)

1. Jonathan and his girlfriend can each log in on their phones and see the
   three seed places as cards and as map pins.
2. Each can heart a place; both see each other's hearts; a place hearted by
   both is visually highlighted.
3. Each can comment on a place and change its status; changes appear for
   the other person (refresh is OK for MVP, realtime is a bonus).
4. Filters (area, budget, status, expiring soon) and search work.
5. Either can add a new place manually via a form.
6. Muse can create a place via the API with the service key, and it appears
   on the site; Muse can read back hearts/comments for a place.
7. A logged-out visitor sees only a login screen; a non-allowlisted email
   cannot get in.
8. The site is fast and usable on a phone-sized screen.

## 11. Open questions for Jonathan

- Girlfriend's display name and email (for the allowlist)?
- Magic-link login or shared passcode?
- Site name is **Two Pins** (decided 2026-12-15; IG handle @twopins.io).
  Any colour/vibe preference?
- Custom domain, or is a free subdomain fine?
- Should "done" dates support photo uploads in MVP or phase 2?

## 12. Context the builder should know

- Location is Hong Kong; prices in HKD; areas are HK districts/neighbourhoods.
- Jonathan often plans around a budget per person (e.g. HK$100 for a casual
  dinner) — budget filtering matters.
- Limited-time offers are common in the source reels; expiry handling
  (valid_until + "expiring soon" filter) is a real feature, not decoration.
- Reel prices are frequently misleading (member/child/headline prices).
  The price_note field exists to record the catch. Display it prominently.
- The collection pipeline (Instagram DM → Muse → API) already works
  conceptually and is Muse's job; the website is the missing piece.


---

## Appendix A: Seed data (`places.json`, embedded)

Import these three places exactly as the initial seed. Note the field mapping for the builder: the JSON uses `id` as the slug and nests source info under `source`; map those to the `slug`, `source_type`, and `source_url` fields in section 5. `lat`/`lng` are null and should be geocoded from the addresses.

```json
{
  "places": [
    {
      "added_at": "2026-12-15",
      "address": "Anchor Plaza, Central harbourfront, opposite Central Piers 9-10",
      "area": "Central",
      "booking": "none",
      "category": "market",
      "hours": "Daily 12:00-21:00 (Dec 2026 season)",
      "id": "harbour-christmas-market-central",
      "lat": null,
      "lng": null,
      "name": "Harbour Christmas Market, Central",
      "notes": "Jonathan planned to go the evening of 2026-12-15, then Statue Square tree.",
      "price_note": "Free entry; food/shopping extra. Shake Shack IFC nearby ~HK$91 for burger+fries.",
      "price_per_person_hkd": 0,
      "source": {
        "from": "Christmas markets chat 2026-12-15",
        "type": "chat",
        "url": null
      },
      "status": "planned",
      "valid_until": null,
      "vibe": [
        "christmas",
        "evening",
        "walkable"
      ]
    },
    {
      "added_at": "2026-12-15",
      "address": "Ocean Park Hong Kong, Ocean Park Road",
      "area": "Aberdeen / Wong Chuk Hang",
      "booking": "same-day on-site, first-come",
      "category": "activity",
      "hours": "Penguin 12:00/14:00 (+15:30 weekends); sea lion 14:15 (+12:15 weekends); coral fish 15:00",
      "id": "ocean-park-animal-feeding",
      "lat": null,
      "lng": null,
      "name": "Ocean Park animal feeding programmes",
      "notes": "Pairs with HK$50 anniversary ticket for 2027-01-10 if Jonathan gets 2 tickets (watch active). Penguin Expedition suspended until 2027-02-28.",
      "price_note": "Feeding tickets HK$100 (sea lion/coral fish/meerkat), HK$120 penguin; park admission extra. Same-day on-site purchase, e-payment only.",
      "price_per_person_hkd": 100,
      "source": {
        "from": "U Lifestyle post shared 2026-12-15",
        "type": "screenshot",
        "url": null
      },
      "status": "idea",
      "valid_until": null,
      "vibe": [
        "animals",
        "daytime",
        "playful"
      ]
    },
    {
      "added_at": "2026-12-15",
      "address": "Tung Chung Cable Car Terminal to Ngong Ping Village",
      "area": "Tung Chung / Lantau",
      "booking": "official website or Tung Chung counter; non-refundable",
      "category": "activity",
      "hours": "Weekdays 10:00-18:00; weekends/public holidays 09:00-18:30",
      "id": "ngong-ping-360-cable-car",
      "lat": null,
      "lng": null,
      "name": "Ngong Ping 360 cable car (Crystal up, Standard down)",
      "notes": "Offer ends 2027-01-10, same day as Ocean Park HK$50 ticket day — needs its own day before then.",
      "price_note": "Locals-only half price: adult HK$165 (headline HK$92 is child). HKID shown in person.",
      "price_per_person_hkd": 165,
      "source": {
        "from": "np360hk ad shared 2026-12-15",
        "type": "screenshot",
        "url": "https://www.np360.com.hk/en/tickets-promotions/promotions/xmas-locals-exclusive-1plus1-50-off-offer"
      },
      "status": "idea",
      "valid_until": "2027-01-10",
      "vibe": [
        "views",
        "daytrip",
        "christmas village"
      ]
    }
  ]
}
```

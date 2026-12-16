-- Two Pins schema (Cloudflare D1 / SQLite). Follows the brief's data model.
-- `collection` lets a second board type (e.g. projects) share these tables later.

CREATE TABLE users (
  key TEXT PRIMARY KEY,            -- 'jonathan', 'partner'
  email TEXT NOT NULL UNIQUE,      -- must match the Cloudflare Access login
  display_name TEXT NOT NULL,
  initial TEXT NOT NULL
);

CREATE TABLE places (
  id TEXT PRIMARY KEY,             -- slug; Muse creates idempotently by slug
  collection TEXT NOT NULL DEFAULT 'places',
  name TEXT NOT NULL,
  area TEXT NOT NULL DEFAULT '',
  address TEXT,
  lat REAL,
  lng REAL,
  approx INTEGER NOT NULL DEFAULT 0,  -- 1 = approximate pin
  category TEXT NOT NULL DEFAULT 'other', -- market/cafe/restaurant/activity/viewpoint/museum/beach/bar/other
  label TEXT,                      -- short type shown in detail, e.g. "Cable car"
  vibe TEXT NOT NULL DEFAULT '[]', -- JSON array
  mood TEXT,                       -- one quick-filter mood, e.g. Scenic / Chill / Indoors
  indoor_outdoor TEXT,             -- indoor / outdoor / both
  price_per_person_hkd INTEGER,
  price_from INTEGER NOT NULL DEFAULT 0, -- 1 = "From HK$x"
  price_note TEXT,
  deal TEXT,                       -- short badge, e.g. "50% OFF"
  hours TEXT,
  valid_until TEXT,                -- YYYY-MM-DD
  booking TEXT,
  description TEXT,
  notes TEXT,
  image_url TEXT,
  image_alt TEXT,
  image_w INTEGER,
  image_h INTEGER,
  source_type TEXT,                -- reel / screenshot / chat / manual
  source_url TEXT,
  added_by TEXT NOT NULL,          -- users.key or 'muse'
  status TEXT NOT NULL DEFAULT 'idea', -- idea / shortlisted / planned / done / expired
  planned_date TEXT,
  rating INTEGER,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX places_collection ON places(collection, created_at);

-- Who saved a place (both of you can save the same one).
CREATE TABLE saves (
  place_id TEXT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  user_key TEXT NOT NULL REFERENCES users(key),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (place_id, user_key)
);

CREATE TABLE hearts (
  place_id TEXT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  user_key TEXT NOT NULL REFERENCES users(key),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (place_id, user_key)
);

CREATE TABLE comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  place_id TEXT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  user_key TEXT NOT NULL REFERENCES users(key),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX comments_place ON comments(place_id, created_at);

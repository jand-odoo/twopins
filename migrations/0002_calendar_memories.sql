-- Calendar, memories, photos, shared settings and profile photos.

-- Photos (memories and profile pictures). Small JPEGs (resized on the phone),
-- stored as base64 so they never leave Access-protected storage.
CREATE TABLE photos (
  id TEXT PRIMARY KEY,
  mime TEXT NOT NULL,
  data TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- One calendar entry: someone's busy time, or a date together (owner 'both').
-- A visited date carries its memory (note, rating, photo) on the same row.
CREATE TABLE events (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL,             -- users.key or 'both'
  title TEXT NOT NULL,
  start_day TEXT NOT NULL,         -- YYYY-MM-DD, Hong Kong
  end_day TEXT NOT NULL,
  start_time TEXT,                 -- HH:MM; NULL = all day
  end_time TEXT,
  place_id TEXT REFERENCES places(id) ON DELETE SET NULL,
  note TEXT,
  date_plan INTEGER NOT NULL DEFAULT 0,   -- 1 = a date together
  added_visit INTEGER NOT NULL DEFAULT 0, -- 1 = created from "Add memory", not planned first
  visited INTEGER NOT NULL DEFAULT 0,     -- 1 = has a memory
  memory_note TEXT,
  memory_rating INTEGER,
  memory_photo TEXT REFERENCES photos(id) ON DELETE SET NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX events_days ON events(start_day, end_day);
CREATE INDEX events_place ON events(place_id);

-- Shared settings, e.g. the anniversary.
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

ALTER TABLE users ADD COLUMN photo TEXT REFERENCES photos(id) ON DELETE SET NULL;

-- Mood check-ins from the Us tab. Every change is kept (for a week view later);
-- the app shows each person's latest one.
CREATE TABLE moods (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_key TEXT NOT NULL REFERENCES users(key),
  emoji TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX moods_by_user ON moods (user_key, id);

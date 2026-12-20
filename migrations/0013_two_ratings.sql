-- Each of us rates a memory: one row per person. events.memory_rating is no longer used (kept so the previous app version keeps working during a deploy).
CREATE TABLE memory_ratings (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_key TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  PRIMARY KEY (event_id, user_key)
);
-- Until now a memory had one rating: it goes to whoever added the date, or Jonathan when that was Muse.
INSERT INTO memory_ratings (event_id, user_key, rating)
  SELECT id, CASE WHEN created_by IN ('jonathan', 'partner') THEN created_by ELSE 'jonathan' END, memory_rating
  FROM events WHERE visited = 1 AND memory_rating BETWEEN 1 AND 5;

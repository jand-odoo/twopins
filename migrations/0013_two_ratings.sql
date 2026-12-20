-- Each of us rates a memory: one row per person. events.memory_rating is no longer used (kept so the previous app version keeps working during a deploy).
CREATE TABLE memory_ratings (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_key TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  PRIMARY KEY (event_id, user_key)
);
-- Until now a memory had one shared rating: both of us start with it, and can change our own.
INSERT INTO memory_ratings (event_id, user_key, rating)
  SELECT e.id, u.key, e.memory_rating FROM events e CROSS JOIN users u
  WHERE e.visited = 1 AND e.memory_rating BETWEEN 1 AND 5;

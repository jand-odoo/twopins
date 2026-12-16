-- Phones that turned on notifications (Web Push). One row per phone; the endpoint is the push
-- service address for that phone, p256dh and auth are its encryption keys (not secrets of ours).
CREATE TABLE push_subs (
  endpoint TEXT PRIMARY KEY,
  user_key TEXT NOT NULL REFERENCES users(key),
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

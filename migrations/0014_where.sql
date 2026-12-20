-- "Where?" on a date, memory or place. Spots we only use there are places too, in collection 'spots' (never in the Places list).
ALTER TABLE places ADD COLUMN google_id TEXT;  -- its Google Maps place, when picked from the search
ALTER TABLE places ADD COLUMN pin_at TEXT;     -- when its pin last came from Google (looked up again before 30 days)
ALTER TABLE places ADD COLUMN country TEXT;    -- two letters (HK, JP); NULL = not looked up yet, '' = unknown
UPDATE places SET country = 'HK' WHERE lat BETWEEN 22.13 AND 22.57 AND lng BETWEEN 113.82 AND 114.45;

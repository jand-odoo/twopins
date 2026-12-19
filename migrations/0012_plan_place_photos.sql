-- Plans can hold several photos too: photo stays the cover, the rest are here (JSON list of photo ids, in order).
ALTER TABLE events ADD COLUMN photo_more TEXT;
-- The photos we add to a place ourselves (JSON list of photo ids, in order). image_url stays Muse's cover.
ALTER TABLE places ADD COLUMN photos TEXT;

-- A memory can hold several photos: memory_photo stays the cover, the rest are here (JSON list of photo ids, in order).
ALTER TABLE events ADD COLUMN memory_more TEXT;

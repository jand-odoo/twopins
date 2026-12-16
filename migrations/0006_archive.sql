-- Archived places are hidden from the feed and map but kept (restore or delete them from Filters › Archived).
ALTER TABLE places ADD COLUMN archived_at TEXT;

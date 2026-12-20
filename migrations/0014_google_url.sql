-- A place's own Google Maps link, for when a search by name and address doesn't open the right page.
ALTER TABLE places ADD COLUMN google_url TEXT;

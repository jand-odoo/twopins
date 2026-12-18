-- A plan without a saved place can have its own picture (a place brings its own cover).
ALTER TABLE events ADD COLUMN photo TEXT REFERENCES photos(id) ON DELETE SET NULL;

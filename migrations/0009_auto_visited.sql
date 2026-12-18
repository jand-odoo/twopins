-- Dates mark themselves as visited once they're over. 1 = we said "We didn't go", so this one never does.
ALTER TABLE events ADD COLUMN skipped INTEGER NOT NULL DEFAULT 0;

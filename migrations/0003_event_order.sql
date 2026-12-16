-- Events no longer carry times; within a day they follow a hand-set order.
ALTER TABLE events ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
UPDATE events SET start_time = NULL, end_time = NULL;

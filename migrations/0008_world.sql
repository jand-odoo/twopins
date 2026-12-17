-- Places outside Hong Kong: each price has its own currency (HKD for everything saved so far).
ALTER TABLE places RENAME COLUMN price_per_person_hkd TO price_per_person;
ALTER TABLE places ADD COLUMN currency TEXT NOT NULL DEFAULT 'HKD';

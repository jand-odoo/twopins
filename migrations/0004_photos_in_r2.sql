-- Photo files now live in the R2 bucket (binding PHOTOS, key = photo id).
-- Copy every photo's data to R2 before applying this.
ALTER TABLE photos DROP COLUMN data;

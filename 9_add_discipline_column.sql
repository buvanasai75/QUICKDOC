-- Adds the 'discipline' column that seed-linked-doctors-labtechs.js and
-- import-hospitals-csv.js expect. hospitals data itself is already correct
-- (30,064 rows) — do NOT run import-hospitals-csv.js, its upsert target
-- (name, state) is too coarse and would merge distinct hospitals that
-- share a generic name within the same state.

ALTER TABLE hospitals ADD COLUMN IF NOT EXISTS discipline text;

UPDATE hospitals SET discipline = 'Homeopathy'
WHERE discipline IS NULL AND 'Homoeopath' = ANY(specialties);
UPDATE hospitals SET discipline = 'Ayurveda'
WHERE discipline IS NULL AND 'Ayurveda' = ANY(specialties);

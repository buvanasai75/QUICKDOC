-- ============================================================
-- FIX: doctors.is_verified was never created.
--
-- lab_techs_profile_fields.sql added is_verified to lab_techs, but the
-- matching column for doctors was never added. The app code has
-- referenced doctors.is_verified in several places (admin Verify
-- button, doctor dashboard badge, "book with my doctor", and the
-- hospital booking modal) as if it existed. Supabase rejects any query
-- selecting a nonexistent column, and the front-end code was only
-- checking `data`, not `error`, so those queries silently returned
-- null and got treated as "no doctors found" — this is what made the
-- booking modal say "No doctors are currently listed" for a hospital
-- that actually had doctors linked to it.
--
-- Safe to re-run (IF NOT EXISTS).
-- ============================================================

alter table doctors add column if not exists is_verified boolean default false;

-- Existing doctors were seeded/added before this column existed and
-- have no way to have been "verified" through the (broken) admin UI.
-- Defaulting new rows to false is correct, but leaving your EXISTING
-- doctors at false means every hospital will suddenly show 0 verified
-- doctors even though patients could book them before this fix shipped.
-- Uncomment the line below if you'd rather treat all pre-existing
-- doctors as already verified (recommended, since they were already
-- being shown to patients before this column existed):

-- update doctors set is_verified = true where is_verified = false;

-- ============================================================
-- Adds a "dedicated doctor" concept to pharmacies, mirroring the
-- existing lab_techs.doctor_id pattern. Lets admin (via the new
-- Admin -> Pharmacies page) mark a pharmacy as a given doctor's
-- preferred pharmacy, so that when a patient sends that doctor's
-- prescription to a pharmacy, it's surfaced first for home delivery
-- instead of a plain distance search every time.
-- ============================================================

alter table pharmacies add column if not exists doctor_id uuid references doctors(id) on delete set null;
create index if not exists idx_pharmacies_doctor_id on pharmacies (doctor_id);

-- Reload PostgREST's schema cache so the API picks up the new
-- relationship immediately (same reasoning as the lab_tests fixes).
notify pgrst, 'reload schema';

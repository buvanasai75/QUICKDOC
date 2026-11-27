-- ============================================================
-- HOME VISIT APPOINTMENTS
--
-- Flow: patient requests a home visit for a DATE only (no time) ->
-- doctor accepts and picks the TIME -> patient pays to confirm.
--
-- appointment_time was NOT NULL, which can't represent "requested but
-- not yet scheduled" — this migration relaxes that just for this flow
-- (existing in-person/video appointments always pass a time up front,
-- so nothing about them changes).
-- ============================================================

alter table appointments alter column appointment_time drop not null;
alter table appointments add column if not exists home_address text;

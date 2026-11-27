-- Feature 1: appointment reminders.
-- Tracks which reminders were already sent so nobody gets duplicates
-- (also safe if the server restarts or runs more than one instance).
-- Run once in the Supabase SQL editor.

alter table appointments
  add column if not exists reminder_24h_sent_at timestamptz,
  add column if not exists reminder_1h_sent_at  timestamptz;

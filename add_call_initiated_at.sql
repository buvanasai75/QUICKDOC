-- Adds a column used to signal that the doctor has started a video call
-- for a given appointment. NULL = no call in progress; a timestamp means
-- the doctor started the call at that time, which the patient's browser
-- picks up via a realtime subscription to show an "incoming call" prompt.
--
-- Run this once in the Supabase SQL editor.

alter table appointments
  add column if not exists call_initiated_at timestamptz;

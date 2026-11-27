-- ============================================================
-- Adds the columns that /api/forgot-password, /api/reset-password,
-- and the new Google-signup "set password" email all rely on.
-- Safe to run even if they already exist (IF NOT EXISTS).
-- Run this once in the Supabase SQL Editor.
-- ============================================================

alter table users add column if not exists reset_token text;
alter table users add column if not exists reset_token_expires timestamptz;

-- Optional but recommended: speeds up the token lookup in
-- /api/reset-password (WHERE reset_token = $1).
create index if not exists idx_users_reset_token on users (reset_token);

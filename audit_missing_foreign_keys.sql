-- ============================================================
-- PROJECT-WIDE AUDIT: find every column that LOOKS like a foreign key
-- (named *_id) but has NO actual foreign key constraint enforcing it.
--
-- Why this matters: two tables (lab_tests, lab_techs) already turned
-- out to be missing several of their intended FKs, both because they
-- were declared with `create table if not exists` on top of a table
-- that already existed — which silently skips every constraint in that
-- CREATE TABLE. This pattern shows up throughout the project's SQL
-- files, so other tables (pharmacy_orders, payments, doctor_reviews,
-- messages, notifications, prescriptions, etc.) may have the same gap
-- and just haven't been hit by a query that needed the relationship yet.
--
-- Run this once. Anything it lists is a column that SHOULD probably
-- have a foreign key (based on its name) but doesn't — meaning any
-- Supabase query doing an embedded select through that relationship
-- (e.g. `.select('*, doctors(users(name)))`) will fail with the same
-- "Could not find a relationship..." error you've already seen twice.
-- ============================================================

select
  c.table_name,
  c.column_name,
  c.data_type
from information_schema.columns c
where c.table_schema = 'public'
  and c.column_name like '%\_id'
  and c.column_name <> 'id'
  and not exists (
    select 1
    from information_schema.table_constraints tc
    join information_schema.key_column_usage kcu
      on kcu.constraint_name = tc.constraint_name
     and kcu.table_name = tc.table_name
    where tc.table_name = c.table_name
      and tc.constraint_type = 'FOREIGN KEY'
      and kcu.column_name = c.column_name
  )
order by c.table_name, c.column_name;

-- ============================================================
-- Reading the results:
-- - Ignore any row where that column is genuinely NOT meant to
--   reference another table (rare, but possible — e.g. an external
--   id, a login_id used only as a text key rather than an FK, etc).
-- - For everything else, you'll need to know which table it SHOULD
--   reference (usually obvious from the column name, e.g.
--   `pharmacy_id` -> `pharmacies.id`) and follow the same 5-step
--   pattern already used for lab_tests and lab_techs:
--     1. Check current constraints on that table
--     2. Null out orphaned values on that column
--     3. Add the constraint (wrapped in a not-exists guard)
--     4. Re-confirm it's there
--     5. notify pgrst, 'reload schema';
-- ============================================================

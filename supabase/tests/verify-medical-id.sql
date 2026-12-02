-- The release check for the Medical ID, checked itself.
-- Run with ./scripts/run-sql-checks.sh verify-medical-id. Changes nothing.
--
-- supabase/verify/medical-id.sql is the query to paste into a project's SQL
-- editor after applying the Medical ID migration: every row should say ok. This
-- runs that same file against a database with every migration applied, so the
-- query cannot quietly go stale, and then takes pieces away to show that it
-- notices each one.
--
-- It reads the query from its file, which needs psql and the repository root as
-- the working directory. That is how the runner calls it.
\set verify `cat supabase/verify/medical-id.sql`
begin;
create temp table medical_id_checks on commit drop as :verify;
do $$
declare failed text;
begin
  if (select count(*) from medical_id_checks) <> 15 then
    raise exception 'The release check has % rows; this test expects 15', (select count(*) from medical_id_checks);
  end if;
  select string_agg(what, '; ') into failed from medical_id_checks where not ok;
  if failed is not null then raise exception 'On a fully migrated database the release check fails: %', failed; end if;
end $$;

-- Open things up, or take them away, and it has to say so.
grant select on public.pet_medical_id_links to authenticated;
grant execute on function public.save_pet_medical_id(uuid, jsonb) to anon;
alter table public.pet_medical_ids disable row level security;
drop function public.pet_medical_id_link(uuid);
create temp table medical_id_checks_broken on commit drop as :verify;
do $$
declare
  expected constant text[] := array[
    'Row-level security is on for stored cards',
    'No API role can read or write share links',
    'All six functions the app calls exist',
    'A signed-in person can run all six',
    'Someone not signed in can run none of the other five'];
  seen text[];
begin
  select array_agg(what order by what) into seen from medical_id_checks_broken where not ok;
  if seen is distinct from (select array_agg(x order by x) from unnest(expected) x) then
    raise exception 'After four deliberate breaks the release check reported: %', seen;
  end if;
end $$;
rollback;
select 'PASS: the Medical ID release check passes on a migrated database and names each piece that is missing or too open' as result;

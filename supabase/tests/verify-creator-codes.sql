-- The release check for creator codes, checked itself.
-- Run with ./scripts/run-sql-checks.sh verify-creator-codes. Changes nothing.
--
-- supabase/verify/creator-codes.sql is the query to paste into a project's SQL
-- editor after applying the creator codes migration: every row should say ok.
-- This runs that same file against a database with every migration applied, so
-- the query cannot quietly go stale, and then takes pieces away to show that it
-- notices each one.
--
-- It reads the query from its file, which needs psql and the repository root as
-- the working directory. That is how the runner calls it.
\set verify `cat supabase/verify/creator-codes.sql`
begin;
create temp table creator_checks on commit drop as :verify;
do $$
declare failed text;
begin
  if (select count(*) from creator_checks) <> 16 then
    raise exception 'The release check has % rows; this test expects 16', (select count(*) from creator_checks);
  end if;
  select string_agg(what, '; ') into failed from creator_checks where not ok;
  if failed is not null then raise exception 'On a fully migrated database the release check fails: %', failed; end if;
end $$;

-- Open things up, or take them away, and it has to say so.
grant select on public.subscription_payments to authenticated;
grant execute on function public.redeem_creator_code(text) to anon;
alter table public.creator_partners disable row level security;
alter table public.subscription_payments add column user_id uuid;
revoke insert on public.subscription_payments from service_role;
drop function public.admin_creator_partners();
create policy creator_attribution_everyone on public.creator_attributions for select to authenticated using (true);
create temp table creator_checks_broken on commit drop as :verify;
do $$
declare
  expected constant text[] := array[
    'No app user can read or write the list of creators',
    'Row-level security is on for it, with the own-row read policy',
    'No app user can read or write the payment ledger',
    'The ledger has no column that could hold an account id',
    'The payment webhook, which runs as the server, can read creators and codes and add to the ledger',
    'All five functions the app calls exist',
    'A signed-in account can run all five (the two admin ones refuse anyone who is not an admin)',
    'Someone not signed in can run none of the other four'];
  seen text[];
begin
  select array_agg(what order by what) into seen from creator_checks_broken where not ok;
  if seen is distinct from (select array_agg(x order by x) from unnest(expected) x) then
    raise exception 'After seven deliberate breaks the release check reported: %', seen;
  end if;
end $$;
rollback;
select 'PASS: the creator codes release check passes on a migrated database and names each piece that is missing or too open' as result;

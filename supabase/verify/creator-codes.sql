-- Is the creator codes migration (20261202180000_creator_codes.sql) fully in place?
--
-- Paste this into the SQL editor of the project it was applied to. It reads the
-- catalog and changes nothing. Every row should come back with ok = true. A row
-- with ok = false names the piece that is missing or more open than it should be.
--
-- It checks what the app, the payment webhook and the payout statement depend
-- on: the three tables, that an account can read its own code and nothing else,
-- that the list of creators and the payment ledger are closed to every app
-- user, that the ledger has no column for an account id, that the five
-- functions exist, and that someone who is not signed in can run exactly one.
select what, coalesce(ok, false) as ok from (values
  ('The table of creators exists',
    to_regclass('public.creator_partners') is not null),
  ('No app user can read or write the list of creators',
    (select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.creator_partners'))
    and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = 'creator_partners')
    and not has_table_privilege('authenticated', to_regclass('public.creator_partners'), 'SELECT')
    and not has_table_privilege('authenticated', to_regclass('public.creator_partners'), 'INSERT')
    and not has_table_privilege('authenticated', to_regclass('public.creator_partners'), 'UPDATE')
    and not has_table_privilege('authenticated', to_regclass('public.creator_partners'), 'DELETE')
    and not has_table_privilege('anon', to_regclass('public.creator_partners'), 'SELECT')
    and not has_table_privilege('anon', to_regclass('public.creator_partners'), 'INSERT')),
  ('The table of which account holds which code exists',
    to_regclass('public.creator_attributions') is not null),
  ('Row-level security is on for it, with the own-row read policy',
    (select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.creator_attributions'))
    and exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = 'creator_attributions'
      and p.policyname = 'creator_attribution_own_read' and p.cmd = 'SELECT')
    and (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = 'creator_attributions') = 1),
  ('A signed-in account can read its own code, subject to that policy',
    has_column_privilege('authenticated', to_regclass('public.creator_attributions'), 'code', 'SELECT')
    and exists (select 1 from pg_attribute a
      where a.attrelid = to_regclass('public.creator_attributions') and a.attname = 'share_percent' and not a.attisdropped
      and not has_column_privilege('authenticated', a.attrelid, a.attnum, 'SELECT'))),
  ('A signed-in account cannot write a code directly, only by redeeming one',
    not has_table_privilege('authenticated', to_regclass('public.creator_attributions'), 'INSERT')
    and not has_table_privilege('authenticated', to_regclass('public.creator_attributions'), 'UPDATE')
    and not has_table_privilege('authenticated', to_regclass('public.creator_attributions'), 'DELETE')
    and not has_table_privilege('anon', to_regclass('public.creator_attributions'), 'SELECT')),
  ('An account can hold only one code',
    exists (select 1 from pg_constraint k where k.conrelid = to_regclass('public.creator_attributions') and k.contype = 'u'
      and (select array_agg(a.attname::text) from pg_attribute a where a.attrelid = k.conrelid and a.attnum = any (k.conkey)) = array['user_id'])),
  ('The payment ledger and private payout receipt table exist',
    to_regclass('public.subscription_payments') is not null
    and (select relrowsecurity from pg_class where oid = to_regclass('public.creator_payout_payments'))
    and not has_table_privilege('anon', to_regclass('public.creator_payout_payments'), 'SELECT')
    and not has_table_privilege('authenticated', to_regclass('public.creator_payout_payments'), 'SELECT')
    and not has_table_privilege('authenticated', to_regclass('public.creator_payout_payments'), 'INSERT')
    and not has_table_privilege('service_role', to_regclass('public.creator_payout_payments'), 'INSERT')),
  ('No app user can read or write the payment ledger',
    (select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.subscription_payments'))
    and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = 'subscription_payments')
    and not has_table_privilege('authenticated', to_regclass('public.subscription_payments'), 'SELECT')
    and not has_table_privilege('authenticated', to_regclass('public.subscription_payments'), 'INSERT')
    and not has_table_privilege('authenticated', to_regclass('public.subscription_payments'), 'UPDATE')
    and not has_table_privilege('authenticated', to_regclass('public.subscription_payments'), 'DELETE')
    and not has_table_privilege('anon', to_regclass('public.subscription_payments'), 'SELECT')
    and not has_table_privilege('anon', to_regclass('public.subscription_payments'), 'INSERT')),
  ('The ledger takes each store event once',
    exists (select 1 from pg_constraint k where k.conrelid = to_regclass('public.subscription_payments') and k.contype = 'u'
      and (select array_agg(a.attname::text) from pg_attribute a where a.attrelid = k.conrelid and a.attnum = any (k.conkey)) = array['event_id'])),
  ('The ledger has no column that could hold an account id',
    to_regclass('public.subscription_payments') is not null
    and not exists (select 1 from information_schema.columns c
      where c.table_schema = 'public' and c.table_name = 'subscription_payments'
        and (c.column_name ~ '(^|_)(user|owner|account|profile|email)(_|$)' or c.data_type = 'uuid' and c.column_name not in ('id', 'partner_id')))),
  ('The payment webhook, which runs as the server, can read creators and codes and add to the ledger',
    has_table_privilege('service_role', to_regclass('public.profiles'), 'SELECT')
    and has_table_privilege('service_role', to_regclass('public.creator_partners'), 'SELECT')
    and has_table_privilege('service_role', to_regclass('public.creator_attributions'), 'SELECT')
    and has_table_privilege('service_role', to_regclass('public.subscription_payments'), 'SELECT')
    and has_table_privilege('service_role', to_regclass('public.subscription_payments'), 'INSERT')),
  ('All five functions the app calls exist',
    to_regprocedure('public.check_creator_code(text)') is not null
    and to_regprocedure('public.redeem_creator_code(text)') is not null
    and to_regprocedure('public.my_creator_code()') is not null
    and to_regprocedure('public.admin_creator_payouts(date,timestamp with time zone)') is not null
    and to_regprocedure('public.admin_creator_partners()') is not null),
  ('A signed-in account can run all five (the two admin ones refuse anyone who is not an admin)',
    has_function_privilege('authenticated', to_regprocedure('public.check_creator_code(text)'), 'EXECUTE')
    and has_function_privilege('authenticated', to_regprocedure('public.redeem_creator_code(text)'), 'EXECUTE')
    and has_function_privilege('authenticated', to_regprocedure('public.my_creator_code()'), 'EXECUTE')
    and has_function_privilege('authenticated', to_regprocedure('public.admin_creator_payouts(date,timestamp with time zone)'), 'EXECUTE')
    and has_function_privilege('authenticated', to_regprocedure('public.admin_creator_partners()'), 'EXECUTE')),
  ('Someone not signed in can check that a code exists',
    has_function_privilege('anon', to_regprocedure('public.check_creator_code(text)'), 'EXECUTE')),
  ('Someone not signed in can run none of the other four',
    not has_function_privilege('anon', to_regprocedure('public.redeem_creator_code(text)'), 'EXECUTE')
    and not has_function_privilege('anon', to_regprocedure('public.my_creator_code()'), 'EXECUTE')
    and not has_function_privilege('anon', to_regprocedure('public.admin_creator_payouts(date,timestamp with time zone)'), 'EXECUTE')
    and not has_function_privilege('anon', to_regprocedure('public.admin_creator_partners()'), 'EXECUTE'))
) as checks(what, ok)

-- Is the Medical ID migration (20261130150000_pet_medical_id.sql) fully in place?
--
-- Paste this into the SQL editor of the project it was applied to. It reads the
-- catalog and changes nothing. Every row should come back with ok = true. A row
-- with ok = false names the piece that is missing or more open than it should be.
--
-- It checks what the app and the share link depend on: the two tables, that the
-- stored card is readable only through row-level security, that the table of
-- link tokens is closed to every API role, that the six functions exist, and
-- that someone who is not signed in can run exactly one of them.
select what, coalesce(ok, false) as ok from (values
  ('The table of stored cards exists',
    to_regclass('public.pet_medical_ids') is not null),
  ('Row-level security is on for stored cards',
    (select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.pet_medical_ids'))),
  ('Stored cards have the owner-only read policy',
    exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = 'pet_medical_ids'
      and p.policyname = 'medical_id_owner_read' and p.cmd = 'SELECT')),
  ('A signed-in person can read stored cards, subject to that policy',
    has_table_privilege('authenticated', to_regclass('public.pet_medical_ids'), 'SELECT')),
  ('A signed-in person cannot write stored cards directly, only through the save function',
    not has_table_privilege('authenticated', to_regclass('public.pet_medical_ids'), 'INSERT')
    and not has_table_privilege('authenticated', to_regclass('public.pet_medical_ids'), 'UPDATE')
    and not has_table_privilege('authenticated', to_regclass('public.pet_medical_ids'), 'DELETE')),
  ('Someone not signed in cannot read stored cards',
    not has_table_privilege('anon', to_regclass('public.pet_medical_ids'), 'SELECT')),
  ('The table of share links exists',
    to_regclass('public.pet_medical_id_links') is not null),
  ('Row-level security is on for share links',
    (select c.relrowsecurity from pg_class c where c.oid = to_regclass('public.pet_medical_id_links'))),
  ('Share links have no policy: nothing reads them through the API',
    to_regclass('public.pet_medical_id_links') is not null
    and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = 'pet_medical_id_links')),
  ('No API role can read or write share links',
    not has_table_privilege('authenticated', to_regclass('public.pet_medical_id_links'), 'SELECT')
    and not has_table_privilege('authenticated', to_regclass('public.pet_medical_id_links'), 'INSERT')
    and not has_table_privilege('authenticated', to_regclass('public.pet_medical_id_links'), 'UPDATE')
    and not has_table_privilege('authenticated', to_regclass('public.pet_medical_id_links'), 'DELETE')
    and not has_table_privilege('anon', to_regclass('public.pet_medical_id_links'), 'SELECT')
    and not has_table_privilege('anon', to_regclass('public.pet_medical_id_links'), 'INSERT')
    and not has_table_privilege('anon', to_regclass('public.pet_medical_id_links'), 'UPDATE')
    and not has_table_privilege('anon', to_regclass('public.pet_medical_id_links'), 'DELETE')),
  ('A pet can have only one live share link',
    to_regclass('public.pet_medical_id_links_one_live') is not null),
  ('All six functions the app calls exist',
    to_regprocedure('public.pet_medical_id(uuid)') is not null
    and to_regprocedure('public.save_pet_medical_id(uuid,jsonb)') is not null
    and to_regprocedure('public.pet_medical_id_link(uuid)') is not null
    and to_regprocedure('public.share_pet_medical_id(uuid)') is not null
    and to_regprocedure('public.revoke_pet_medical_id_link(uuid)') is not null
    and to_regprocedure('public.get_shared_pet_medical_id(text)') is not null),
  ('A signed-in person can run all six',
    has_function_privilege('authenticated', to_regprocedure('public.pet_medical_id(uuid)'), 'EXECUTE')
    and has_function_privilege('authenticated', to_regprocedure('public.save_pet_medical_id(uuid,jsonb)'), 'EXECUTE')
    and has_function_privilege('authenticated', to_regprocedure('public.pet_medical_id_link(uuid)'), 'EXECUTE')
    and has_function_privilege('authenticated', to_regprocedure('public.share_pet_medical_id(uuid)'), 'EXECUTE')
    and has_function_privilege('authenticated', to_regprocedure('public.revoke_pet_medical_id_link(uuid)'), 'EXECUTE')
    and has_function_privilege('authenticated', to_regprocedure('public.get_shared_pet_medical_id(text)'), 'EXECUTE')),
  ('Someone not signed in can open a shared card',
    has_function_privilege('anon', to_regprocedure('public.get_shared_pet_medical_id(text)'), 'EXECUTE')),
  ('Someone not signed in can run none of the other five',
    not has_function_privilege('anon', to_regprocedure('public.pet_medical_id(uuid)'), 'EXECUTE')
    and not has_function_privilege('anon', to_regprocedure('public.save_pet_medical_id(uuid,jsonb)'), 'EXECUTE')
    and not has_function_privilege('anon', to_regprocedure('public.pet_medical_id_link(uuid)'), 'EXECUTE')
    and not has_function_privilege('anon', to_regprocedure('public.share_pet_medical_id(uuid)'), 'EXECUTE')
    and not has_function_privilege('anon', to_regprocedure('public.revoke_pet_medical_id_link(uuid)'), 'EXECUTE'))
) as checks(what, ok)

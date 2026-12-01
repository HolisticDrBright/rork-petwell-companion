-- "Export all my data": the table list against the schema.
-- Run with ./scripts/run-sql-checks.sh export-tables. Changes nothing.
--
-- The export reads a fixed list of tables (OWNED_TABLES in
-- expo/services/ownedTables.ts), each in full, in pages ordered by id, and it
-- relies on row-level security to hand back only the caller's rows. The app
-- treats a table the server does not have as "this server is behind the app"
-- and carries on. That is only a safe reading if, with every migration
-- applied, every table on the list is really there. This checks exactly that:
--   * every table on the list is created by the migrations;
--   * every one has the id column the export pages by;
--   * every one has row-level security switched on.
--
-- The list is read from the app's own file, so the two cannot drift apart.
-- That needs psql and the repository root as the working directory, which is
-- how the runner calls it. It will not run pasted into a SQL editor.
\set owned `sed -n '/OWNED_TABLES = \[/,/\] as const/p' expo/services/ownedTables.ts | sed -n 's/^ *"\([a-z_0-9]*\)",\{0,1\} *$/\1/p' | paste -sd, -`
select set_config('petwell.owned_tables', :'owned', false) is not null as list_loaded;

do $$
declare
  names constant text[] := string_to_array(current_setting('petwell.owned_tables'), ',');
  n constant int := coalesce(array_length(names, 1), 0);
  t text;
  rel regclass;
begin
  if n < 30 then
    raise exception 'Read % table names from expo/services/ownedTables.ts; the list has more than 30', n;
  end if;
  foreach t in array names loop
    rel := to_regclass('public.' || quote_ident(t));
    if rel is null then
      raise exception 'The export reads "%", which no migration creates', t;
    end if;
    if not exists (select 1 from pg_attribute a where a.attrelid = rel and a.attname = 'id' and not a.attisdropped) then
      raise exception 'The export pages "%" by id, and it has no id column', t;
    end if;
    if not (select c.relrowsecurity from pg_class c where c.oid = rel) then
      raise exception 'The export reads every row it is allowed to see in "%", and row-level security is off there', t;
    end if;
  end loop;
  raise notice 'Checked % exported tables', n;
end $$;
select 'PASS: every table "Export all my data" reads exists, has the id it is paged by, and has row-level security on' as result;

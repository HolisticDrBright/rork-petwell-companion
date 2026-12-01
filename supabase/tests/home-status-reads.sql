-- Home status line: the reads it depends on. Run after applying the migrations
-- (./scripts/run-sql-checks.sh home-status-reads). All fixtures are rolled back.
--
-- The home screen adds no table and no function. Its status line reads what is
-- already there, and this checks that what is there still has the shape the app
-- asks for, for a cat and for a dog:
--   * a symptom check can be read with what it was about (the session's label),
--     how urgent it came out and when, newest first, inside a date window;
--   * a check with no session still reads, with no label;
--   * a saved health score reads back with the coverage it rested on, which is
--     what decides whether it may be compared with today's;
--   * both are private to the account that wrote them.
begin;
insert into auth.users(id,email) values
  ('f0e0d0c0-b0a0-4000-8000-000000000051','petwell-home-owner@example.invalid'),
  ('f0e0d0c0-b0a0-4000-8000-000000000052','petwell-home-stranger@example.invalid');

-- The app reads a check together with its session in one request. The API can
-- only do that while exactly one foreign key joins the two tables.
do $$
declare links int;
begin
  select count(*) into links from pg_constraint
    where contype = 'f' and conrelid = 'public.triage_results'::regclass and confrelid = 'public.symptom_sessions'::regclass;
  if links <> 1 then
    raise exception 'triage_results must reference symptom_sessions exactly once for the embedded read, found %', links;
  end if;
end $$;

set local role authenticated;
do $$
declare
  owner constant text := '{"sub":"f0e0d0c0-b0a0-4000-8000-000000000051","role":"authenticated"}';
  stranger constant text := '{"sub":"f0e0d0c0-b0a0-4000-8000-000000000052","role":"authenticated"}';
  owner_id constant uuid := 'f0e0d0c0-b0a0-4000-8000-000000000051';
  species text;
  pet uuid; session uuid;
  seen record; n int;
begin
  foreach species in array array['cat','dog'] loop
    perform set_config('request.jwt.claims', owner, true);
    pet := (public.create_pet_with_conditions(jsonb_build_object('name', species || ' home status', 'species', species))->>'id')::uuid;

    insert into public.symptom_sessions(pet_id, owner_id, concern, concern_label, status)
      values (pet, owner_id, 'vomiting', 'Vomiting', 'completed') returning id into session;
    insert into public.triage_results(session_id, pet_id, owner_id, urgency, confidence, created_at) values
      (session, pet, owner_id, 'amber', 'Moderate', now() - interval '2 days'),
      (session, pet, owner_id, 'red', 'High', now() - interval '20 days'),
      (null, pet, owner_id, 'green', 'Low', now() - interval '1 day');

    -- The read the home screen makes: this pet's checks since a date, newest
    -- first, each with its session's label.
    select count(*) into n from public.triage_results r where r.pet_id = pet and r.created_at >= now() - interval '14 days';
    if n <> 2 then raise exception '%: expected the two checks inside the window, found %', species, n; end if;

    select r.urgency, s.concern_label into seen
      from public.triage_results r left join public.symptom_sessions s on s.id = r.session_id
      where r.pet_id = pet and r.created_at >= now() - interval '14 days'
      order by r.created_at desc limit 1;
    if seen.urgency is distinct from 'green' or seen.concern_label is not null then
      raise exception '%: the newest check has no session and must read with no label, got % / %', species, seen.urgency, seen.concern_label;
    end if;

    select r.urgency, s.concern_label into seen
      from public.triage_results r left join public.symptom_sessions s on s.id = r.session_id
      where r.pet_id = pet and r.created_at >= now() - interval '14 days'
      order by r.created_at desc offset 1 limit 1;
    if seen.urgency is distinct from 'amber' or seen.concern_label is distinct from 'Vomiting' then
      raise exception '%: a check must read with its urgency and what it was about, got % / %', species, seen.urgency, seen.concern_label;
    end if;

    -- A saved score, written the way the Health Score screen writes it, reads
    -- back with its day, its number and its coverage.
    insert into public.health_scores(pet_id, owner_id, overall, band, headline, generated_at, systems, score_model, inputs, data_coverage, confidence) values
      (pet, owner_id, 71, 'good', 'Saved score', current_date - 7, '[]', 'logged-systems-v1', '{}', '{}', 'medium'),
      (pet, owner_id, 40, 'watch', 'Thin score', current_date - 3, '[]', 'logged-systems-v1', '{}', '{}', 'low');
    select count(*) into n from public.health_scores h
      where h.pet_id = pet and h.score_model = 'logged-systems-v1' and h.generated_at < current_date
        and h.confidence in ('medium','high') and h.overall = 71;
    if n <> 1 then raise exception '%: a saved score must read back with its coverage', species; end if;

    -- Nobody else can read either.
    perform set_config('request.jwt.claims', stranger, true);
    select count(*) into n from public.triage_results r where r.pet_id = pet;
    if n <> 0 then raise exception '%: a stranger can read % symptom checks', species, n; end if;
    select count(*) into n from public.symptom_sessions s where s.pet_id = pet;
    if n <> 0 then raise exception '%: a stranger can read % symptom sessions', species, n; end if;
    select count(*) into n from public.health_scores h where h.pet_id = pet;
    if n <> 0 then raise exception '%: a stranger can read % saved scores', species, n; end if;
  end loop;
end $$;
reset role;
rollback;
select 'PASS: the home status line''s reads (symptom checks with their label, saved scores with their coverage) hold and stay private, for cat and dog' as result;

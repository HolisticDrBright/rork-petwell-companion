-- Throwaway database only. Preserve older clients and a neutral new value.
begin;
insert into auth.users(id,email) values ('e76fe883-fd21-401f-8140-7625a581d503','care-review@example.invalid');
insert into public.profiles(id) values ('e76fe883-fd21-401f-8140-7625a581d503') on conflict do nothing;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"e76fe883-fd21-401f-8140-7625a581d503","role":"authenticated"}',true);
do $$
declare pid uuid;
begin
 pid:=(public.create_pet_with_conditions('{"name":"Review","species":"cat"}'::jsonb)->>'id')::uuid;
 insert into public.triage_results(pet_id, owner_id, urgency, confidence)
   values (pid,auth.uid(),'red','Unrated'), (pid,auth.uid(),'amber','Low');
 if (select count(*) from public.triage_results where pet_id=pid) <> 2 then raise exception 'Missing triage records'; end if;
 begin
   insert into public.triage_results(pet_id, owner_id, urgency, confidence)
     values (pid,auth.uid(),'amber','Unsupported');
   raise exception 'Unknown confidence accepted';
 exception when check_violation then null; end;
 perform public.add_timeline_event(pid,'{"category":"vet","title":"Lab report · owner entry","detail":"Lab · Example\nMarker | 3 | U/L | 1 | 2 | Above range","date":"2026-12-15","time":"12:00"}'::jsonb);
 if not exists (select from public.timeline_events where pet_id=pid and detail like '%Above range') then raise exception 'Lab entry lost'; end if;
end; $$;
rollback;

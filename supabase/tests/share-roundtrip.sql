-- Fictional fixtures. Nothing is committed or delivered externally.
begin;
set local statement_timeout='15s';
do $$
declare who uuid:=gen_random_uuid();
begin
  insert into auth.users(id,email) values(who,who::text||'@example.invalid');
  perform set_config('test.owner_id',who::text,true);
end $$;
set local role authenticated;
do $$
declare
  pet uuid;
  med jsonb;
  visit jsonb;
begin
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',current_setting('test.owner_id'))::text,true);
  pet:=(public.create_pet_with_conditions('{"name":"Petwell share check","species":"cat","conditions":[]}'::jsonb)->>'id')::uuid;
  med:=public.share_pet_medical_id(pet);
  visit:=public.create_vet_visit_package(pet,'{"version":1,"report":{"name":"Petwell share check"},"photos":[]}'::jsonb,1);
  perform set_config('test.pet_id',pet::text,true);
  perform set_config('test.med',med->>'token',true);
  perform set_config('test.visit',visit->>'token',true);
  perform set_config('test.visit_id',visit->>'id',true);
  perform set_config('request.jwt.claims','{"role":"anon"}',true);
end $$;
set local role anon;
do $$ begin
  if public.get_shared_pet_medical_id(current_setting('test.med'))#>>'{pet,name}' is distinct from 'Petwell share check' then raise exception 'Medical ID did not open'; end if;
  if public.get_vet_visit_package(current_setting('test.visit'))#>>'{report,name}' is distinct from 'Petwell share check' then raise exception 'Visit did not open'; end if;
end $$;
set local role authenticated;
do $$ begin
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',current_setting('test.owner_id'))::text,true);
  perform public.revoke_pet_medical_id_link(current_setting('test.pet_id')::uuid);
  perform public.revoke_vet_visit_package(current_setting('test.visit_id')::uuid);
  perform set_config('request.jwt.claims','{"role":"anon"}',true);
end $$;
set local role anon;
do $$ begin
  if public.get_shared_pet_medical_id(current_setting('test.med')) is not null then raise exception 'Revoked Medical ID opened'; end if;
  if public.get_vet_visit_package(current_setting('test.visit')) is not null then raise exception 'Revoked visit opened'; end if;
end $$;
rollback;

begin;
insert into auth.users(id,email) values ('d1a05af0-0000-4000-8000-000000000001','first@example.invalid'),('d1a05af0-0000-4000-8000-000000000002','second@example.invalid');
insert into public.profiles(id) values ('d1a05af0-0000-4000-8000-000000000001'),('d1a05af0-0000-4000-8000-000000000002') on conflict do nothing;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"d1a05af0-0000-4000-8000-000000000001","role":"authenticated"}',true);
do $$
declare p jsonb; pid uuid;
begin
 p:= public.create_pet_with_history('{"name":"Scout","species":"dog","allergies":["Duck","Fish","duck"],"medications":["Example A"],"conditions":["itching"]}');
 pid:=(p->>'id')::uuid;
 if jsonb_array_length(p->'pet_allergies')<>2 or p->>'sex' is not null then raise exception 'wrong profile'; end if;
 perform public.confirm_pet_history(pid,'female',array['Fish'],array['Example A']);
 if (select count(*) from public.pet_allergies where pet_id=pid)<>2 or (select count(*) from public.pet_medications where pet_id=pid)<>1 then raise exception 'invalid history'; end if;
 begin
   perform public.add_timeline_event(pid,'{"category":"weight","title":"Weight","value":-2,"date":"2026-12-15","time":"10:00"}');
   raise exception 'Negative weight accepted';
 exception when check_violation then null; end;
 perform set_config('request.jwt.claims','{"sub":"d1a05af0-0000-4000-8000-000000000002","role":"authenticated"}',true);
 begin
   perform public.confirm_pet_history(pid,'male',array['Duck'],array['Example B']);
   raise exception 'Cross-user change accepted';
 exception when insufficient_privilege then null; end;
end; $$;
rollback;

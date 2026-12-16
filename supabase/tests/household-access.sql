begin;
insert into auth.users(id,email) values ('daabbbaa-7777-4811-8899-111111111111','limits@example.invalid'),
 ('daabbbaa-7777-4811-8899-222222222222','beta@example.invalid');
do $$
declare
 a uuid:='daabbbaa-7777-4811-8899-111111111111';
 b uuid:='daabbbaa-7777-4811-8899-222222222222';
 stamp timestamptz:=clock_timestamp()-interval '15 seconds';
 decision jsonb;
begin
 if has_function_privilege('authenticated','public.verify_household_access(uuid,text,timestamptz,timestamptz,boolean)','EXECUTE')
  or has_function_privilege('anon','public.verify_household_access(uuid,text,timestamptz,timestamptz,boolean)','EXECUTE')
  or not has_function_privilege('service_role','public.verify_household_access(uuid,text,timestamptz,timestamptz,boolean)','EXECUTE')
  or has_table_privilege('authenticated','private.household_access','INSERT')
 then raise exception 'Unexpected verification privileges'; end if;

 if has_function_privilege('anon','public.household_ai_status(uuid)','EXECUTE')
   or has_function_privilege('authenticated','public.household_ai_status(uuid)','EXECUTE')
   or not has_function_privilege('service_role','public.household_ai_status(uuid)','EXECUTE')
 then raise exception 'Unexpected AI check privileges'; end if;
 if public.household_ai_status(b) is distinct from 'beta' then raise exception 'beta is locked'; end if;
 insert into public.pet_profiles(owner_id,name,species) values(b,'Shared','cat');
 update public.profiles set premium=true where id=a;
 insert into private.household_testers values(a);
 if public.household_ai_status(a) is distinct from 'verify' then raise exception 'Unverified AI allowed'; end if;
 begin
  insert into public.pet_profiles(owner_id,name,species) values(a,'Must not save','dog');
  raise exception 'client premium incorrectly accepted';
 exception when raise_exception then if sqlerrm <> 'PETWELL_PLAN_REQUIRED' then raise; end if; end;
 begin
  perform public.verify_household_access(b,'petwell_unlimited_monthly',now()+interval '2 weeks',stamp,true);
  raise exception 'other sandbox accepted';
 exception when raise_exception then if sqlerrm <> 'Sandbox account not approved' then raise; end if; end;
 decision:=public.verify_household_access(a,'petwell_individual_monthly',now()+interval '2 weeks',stamp,true);
 if decision->>'owned'<>'0' or decision->>'canAdd'<>'true' then raise exception 'first pet unavailable';end if;
 if public.household_ai_status(a) is distinct from 'active' then raise exception 'Active trial blocked'; end if;
 insert into public.pet_profiles(owner_id,name,species) values(a,'First','cat');
 if public.household_ai_status(a) is distinct from 'active' then raise exception 'Full plan blocked AI'; end if;
 update private.household_access set valid_until=clock_timestamp()-interval '1 second' where user_id=a;
 if public.household_ai_status(a) is distinct from 'verify' then raise exception 'Expired plan kept AI'; end if;
 update private.household_access set valid_until=clock_timestamp()+interval '1 day',verified_at=clock_timestamp()-interval '11 minutes' where user_id=a;
 if public.household_ai_status(a) is distinct from 'verify' then raise exception 'Stale plan kept AI'; end if;
 update private.household_access set verified_at=stamp where user_id=a;
 begin
  insert into public.pet_profiles(owner_id,name,species) values(a,'Second','cat');
  raise exception 'individual exceeded';
 exception when raise_exception then if sqlerrm <> 'PETWELL_PLAN_REQUIRED' then raise; end if; end;
 perform public.verify_household_access(a,'petwell_family_monthly',now()+interval '2 weeks',stamp+interval '1 second',false);
 insert into public.pet_profiles(owner_id,name,species) select a,'Family'||i,'dog' from generate_series(2,4) i;
 begin
  update public.pet_profiles set owner_id=a where owner_id=b;
  raise exception 'capacity bypass via transfer';
 exception when raise_exception then if sqlerrm <> 'PETWELL_PLAN_REQUIRED' then raise; end if; end;
 perform public.verify_household_access(a,'petwell_unlimited_monthly',now()+interval '2 weeks',stamp+interval '2 seconds',false);
 insert into public.pet_profiles(owner_id,name,species) values(a,'Fifth','cat');
 perform public.verify_household_access(a,null,null,stamp+interval '3 seconds',false);
 decision:=public.verify_household_access(a,'petwell_unlimited_monthly',now()+interval '2 weeks',stamp,false);
 if decision->>'canAdd'<>'false' or decision->>'owned'<>'5' then raise exception 'stale response restored access'; end if;
 if public.household_ai_status(a) is distinct from 'verify' then raise exception 'Canceled plan kept AI'; end if;
 update public.pet_profiles set name='Kept' where owner_id=a;
 if (select count(*) from public.pet_profiles where owner_id=a and name='Kept')<>5 then raise exception 'records lost';end if;
 update private.petwell_billing set enforce_plans=true;
 if private.household_status(b)->>'canAdd'<>'false' then raise exception 'no account enforcement'; end if;
 delete from auth.users where id=a;
 if exists(select 1 from private.household_access where user_id=a) then raise exception 'orphaned access';end if;
end $$;
rollback;

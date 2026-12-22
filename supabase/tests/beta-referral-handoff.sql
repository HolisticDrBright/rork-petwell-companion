-- Execute after the migration in one rolled-back transaction using synthetic data.
begin;
insert into public.creator_partners(name,code) values ('Beta A','QADEFER019'),('Beta B','QAOTHER019');
insert into auth.users(id,email,created_at,email_confirmed_at) values
('a8caa987-67d0-4ebb-9e71-7b095fadd410','beta-a@example.invalid',now(),null),
('a8caa987-67d0-4ebb-9e71-7b095fadd411','beta-b@example.invalid',now(),now()),
('a8caa987-67d0-4ebb-9e71-7b095fadd412','beta-c@example.invalid',now()-interval '1 day',now());
set local role service_role;
do $$
begin
 if has_function_privilege('anon','public.my_beta_referral(text,text)','execute')
    or has_function_privilege('authenticated','public.stage_beta_referral(text,text)','execute')
    or has_table_privilege('authenticated','private.beta_referrals','select') then raise exception 'grants';end if;
 if public.stage_beta_referral('beta-a@example.invalid','NOACTIVE019')
   or not public.stage_beta_referral('Beta-A@example.invalid','QADEFER019')
   or not public.stage_beta_referral('beta-a@example.invalid','QAOTHER019')
   or not public.stage_beta_referral('beta-c@example.invalid','QADEFER019') then raise exception 'staging';end if;
end$$;
reset role;
set local role authenticated;
do $$
begin
 perform set_config('request.jwt.claim.sub','a8caa987-67d0-4ebb-9e71-7b095fadd410',true);
 if public.my_beta_referral('view','') is not null then raise exception 'unverified';end if;
 perform set_config('request.jwt.claim.sub','a8caa987-67d0-4ebb-9e71-7b095fadd411',true);
 if public.my_beta_referral('view','') is not null then raise exception 'cross account';end if;
 perform set_config('request.jwt.claim.sub','a8caa987-67d0-4ebb-9e71-7b095fadd412',true);
 if public.my_beta_referral('view','') is not null then raise exception 'old account';end if;
end$$;
reset role;
update auth.users set email_confirmed_at=now() where id='a8caa987-67d0-4ebb-9e71-7b095fadd410';
set local role authenticated;
do $$
begin
 perform set_config('request.jwt.claim.sub','a8caa987-67d0-4ebb-9e71-7b095fadd410',true);
 if public.my_beta_referral('view','')->>'code' is distinct from 'QADEFER019'
    or public.my_creator_code() is not null then raise exception 'preview';end if;
 if public.my_beta_referral('apply','QAOTHER019') is not null then raise exception 'changed';end if;
 if public.my_beta_referral('apply','QADEFER019')->>'status' is distinct from 'attributed' then raise exception 'apply';end if;
 if public.my_beta_referral('apply','QADEFER019') is not null or public.my_creator_code()->>'code' is distinct from 'QADEFER019' then raise exception 'replay';end if;
end$$;
reset role;
do $$
begin
 perform set_config('request.jwt.claim.sub','a8caa987-67d0-4ebb-9e71-7b095fadd411',true);
 perform public.stage_beta_referral('beta-b@example.invalid','QADEFER019');
 if public.my_beta_referral('skip','QADEFER019')->>'status' is distinct from 'skipped' or public.my_creator_code() is not null then raise exception 'skip';end if;
 perform public.stage_beta_referral('beta-b@example.invalid','QADEFER019');
 update private.beta_referrals set requested_at=now()-interval '31 days' where address_key=private.beta_address('beta-b@example.invalid');
 if public.my_beta_referral('view','') is not null then raise exception 'expired';end if;
 perform public.stage_beta_referral('beta-b@example.invalid','QADEFER019');
 update public.creator_partners set active=false where code='QADEFER019';
 if public.my_beta_referral('apply','QADEFER019') is not null then raise exception 'retired';end if;
 perform public.stage_beta_referral('beta-a@example.invalid','QAOTHER019');
 perform set_config('request.jwt.claim.sub','a8caa987-67d0-4ebb-9e71-7b095fadd410',true);
 if public.my_beta_referral('apply','QAOTHER019') is not null or public.my_creator_code()->>'code' is distinct from 'QADEFER019' then raise exception 'first code changed';end if;
end$$;
rollback;
select 'referral checks passed' as result;

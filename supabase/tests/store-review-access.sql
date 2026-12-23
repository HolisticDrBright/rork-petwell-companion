begin;
do $$
declare
  reviewer uuid := gen_random_uuid();
  customer uuid := gen_random_uuid();
  decision jsonb;
begin
  if has_table_privilege('authenticated','private.store_review_access','INSERT,UPDATE,DELETE,SELECT')
    or has_table_privilege('anon','private.store_review_access','INSERT,UPDATE,DELETE,SELECT')
    or has_table_privilege('service_role','private.store_review_access','INSERT,UPDATE,DELETE')
    or has_function_privilege('authenticated','private.household_status(uuid)','EXECUTE')
    then raise exception 'Client has access to reviewer controls'; end if;
  insert into auth.users(id,email) values (reviewer,'play-review@example.invalid'),(customer,'customer@example.invalid');
  update private.petwell_billing set enforce_plans=true;
  insert into private.store_review_access(user_id,store) values(reviewer,'google_play');
  decision:=public.verify_household_access(reviewer,null,null,clock_timestamp(),false);
  if decision->>'reviewAccess' is distinct from 'true' or decision->>'enabled' is distinct from 'false'
    or decision->>'appleReviewCheckout' is distinct from 'false'
    or decision->>'canAdd' is distinct from 'true' or decision->>'product' is not null
    or public.household_ai_status(reviewer) is distinct from 'beta'
    then raise exception 'Reviewer would need to buy or has a fake subscription'; end if;
  insert into public.pet_profiles(owner_id,name,species) select reviewer,'Pet'||i,'dog' from generate_series(1,5) i;
  update auth.users set raw_user_meta_data='{"reviewAccess":true}'::jsonb where id=customer;
  if private.household_status(customer)->>'canAdd' is distinct from 'false'
    or public.household_ai_status(customer) is distinct from 'verify'
    then raise exception 'A regular account gained access'; end if;
  delete from private.store_review_access where user_id=reviewer;
  insert into private.store_review_access(user_id,store) values(reviewer,'app_store');
  if private.household_status(reviewer)->>'appleReviewCheckout' is distinct from 'false'
    then raise exception 'A non-tester saw Apple checkout'; end if;
  insert into private.household_testers(user_id) values(reviewer);
  decision:=public.verify_household_access(reviewer,null,null,clock_timestamp(),false);
  if decision->>'appleReviewCheckout' is distinct from 'true' or decision->>'reviewAccess' is distinct from 'true'
    or decision->>'enabled' is distinct from 'false' or decision->>'canAdd' is distinct from 'true'
    or decision->>'product' is not null or public.household_ai_status(reviewer) is distinct from 'beta'
    then raise exception 'Apple reviewer cannot explore features and test checkout independently'; end if;
  delete from private.store_review_access where user_id=reviewer;
  if private.household_status(reviewer)->>'appleReviewCheckout' is distinct from 'false'
    then raise exception 'A tester retained review checkout'; end if;
  delete from private.household_testers where user_id=reviewer;
  if private.household_status(reviewer)->>'canAdd' is distinct from 'false'
    or public.household_ai_status(reviewer) is distinct from 'verify'
    then raise exception 'Revocation failed'; end if;
  insert into private.store_review_access(user_id,store) values(reviewer,'google_play');
  delete from auth.users where id=reviewer;
  insert into auth.users(id,email) values(gen_random_uuid(),'play-review@example.invalid');
  if exists(select 1 from private.store_review_access where store='google_play')
    then raise exception 'Deleted reviewer grant persisted'; end if;
end $$;
rollback;

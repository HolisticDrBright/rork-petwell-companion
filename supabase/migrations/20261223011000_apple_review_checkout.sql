-- A review grant provides access without buying. Only the dedicated App Store
-- reviewer who is also a sandbox tester can additionally exercise checkout.
-- No account IDs are inserted by this migration.
create or replace function private.household_status(owner uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare enabled boolean; tester boolean; reviewer boolean; apple_checkout boolean; plan text; pet_count integer; capacity integer;
begin
  select exists(select 1 from private.household_testers where user_id=owner) into tester;
  select count(*) > 0, tester and count(*) filter (where store='app_store') > 0
    into reviewer, apple_checkout from private.store_review_access where user_id=owner;
  select (enforce_plans or tester) and not reviewer into strict enabled from private.petwell_billing;
  select product into plan from private.household_access
    where user_id=owner and valid_until>clock_timestamp()
      and verified_at>clock_timestamp()-interval '10 minutes' and (not sandbox or tester);
  capacity := case plan when 'petwell_individual_monthly' then 1
    when 'petwell_family_monthly' then 4 when 'petwell_unlimited_monthly' then null else 0 end;
  select count(*) into pet_count from public.pet_profiles where owner_id=owner;
  return jsonb_build_object('enabled', enabled, 'product', plan, 'owned', pet_count,
    'reviewAccess', reviewer, 'appleReviewCheckout', apple_checkout,
    'canAdd', not enabled or capacity is null or pet_count<capacity);
end $$;
revoke all on function private.household_status(uuid) from public, anon, authenticated;

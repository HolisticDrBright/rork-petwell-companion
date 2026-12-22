-- A dedicated fictional review household can exercise customer features without
-- an actual purchase. Never infer this from an email, profile or client claim.
create table private.store_review_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  store text not null unique check (store in ('google_play', 'app_store'))
);
alter table private.store_review_access enable row level security;
revoke all on private.store_review_access from public, anon, authenticated, service_role;

create or replace function private.household_status(owner uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare enabled boolean; tester boolean; reviewer boolean; plan text; pet_count integer; capacity integer;
begin
  select exists(select 1 from private.household_testers where user_id=owner) into tester;
  select exists(select 1 from private.store_review_access where user_id=owner) into reviewer;
  select (enforce_plans or tester) and not reviewer into strict enabled from private.petwell_billing;
  select product into plan from private.household_access
    where user_id=owner and valid_until>clock_timestamp()
      and verified_at>clock_timestamp()-interval '10 minutes' and (not sandbox or tester);
  capacity := case plan when 'petwell_individual_monthly' then 1
    when 'petwell_family_monthly' then 4 when 'petwell_unlimited_monthly' then null else 0 end;
  select count(*) into pet_count from public.pet_profiles where owner_id=owner;
  return jsonb_build_object('enabled', enabled, 'product', plan, 'owned', pet_count,
    'reviewAccess', reviewer, 'canAdd', not enabled or capacity is null or pet_count<capacity);
end $$;
revoke all on function private.household_status(uuid) from public, anon, authenticated;

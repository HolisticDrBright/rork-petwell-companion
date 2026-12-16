-- Default to the existing beta. Neither client metadata nor profiles.premium grants a place.
create table private.petwell_billing (
  singleton boolean primary key default true check (singleton),
  enforce_plans boolean not null default false
);
insert into private.petwell_billing default values;

create table private.household_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  product text check (product in ('petwell_individual_monthly', 'petwell_family_monthly', 'petwell_unlimited_monthly')),
  valid_until timestamptz,
  verified_at timestamptz not null,
  sandbox boolean not null,
  check ((product is null) = (valid_until is null))
);
-- A sandbox transaction may only affect the specific test/reviewer account.
create table private.household_testers (
  user_id uuid primary key references auth.users(id) on delete cascade
);
revoke all on private.petwell_billing, private.household_access, private.household_testers from public, anon, authenticated;
alter table private.petwell_billing enable row level security;
alter table private.household_access enable row level security;
alter table private.household_testers enable row level security;

-- Called by the service role only. Keep state out of the exposed schema.
create function private.household_status(owner uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare enabled boolean; tester boolean; plan text; pet_count integer; capacity integer;
begin
  select exists(select 1 from private.household_testers where user_id=owner) into tester;
  select enforce_plans or tester into strict enabled from private.petwell_billing;
  select product into plan from private.household_access
    where user_id=owner and valid_until>clock_timestamp()
      and verified_at>clock_timestamp()-interval '10 minutes' and (not sandbox or tester);
  capacity := case plan when 'petwell_individual_monthly' then 1
    when 'petwell_family_monthly' then 4 when 'petwell_unlimited_monthly' then null else 0 end;
  select count(*) into pet_count from public.pet_profiles where owner_id=owner;
  return jsonb_build_object('enabled', enabled, 'product', plan, 'owned', pet_count,
    'canAdd', not enabled or capacity is null or pet_count<capacity);
end $$;

create function private.record_household_status(p_owner uuid, p_product text, p_until timestamptz,
  p_verified_at timestamptz, p_sandbox boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if p_verified_at is null or p_verified_at>clock_timestamp()+interval '30 seconds'
      or p_verified_at<clock_timestamp()-interval '2 minutes' then
    raise exception 'Verification is stale';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_owner::text, 7421));
  if p_sandbox and not exists(select 1 from private.household_testers where user_id=p_owner) then
    raise exception 'Sandbox account not approved';
  end if;
  insert into private.household_access(user_id,product,valid_until,verified_at,sandbox)
  values (p_owner,p_product,p_until,p_verified_at,p_sandbox)
  on conflict(user_id) do update set product=excluded.product,valid_until=excluded.valid_until,
    verified_at=excluded.verified_at,sandbox=excluded.sandbox
  where excluded.verified_at>private.household_access.verified_at;
  return private.household_status(p_owner);
end $$;
revoke all on function private.household_status(uuid), private.record_household_status(uuid,text,timestamptz,timestamptz,boolean)
  from public, anon, authenticated;
grant usage on schema private to service_role;
grant execute on function private.household_status(uuid), private.record_household_status(uuid,text,timestamptz,timestamptz,boolean) to service_role;

create function public.verify_household_access(p_owner uuid,p_product text,p_until timestamptz,
  p_verified_at timestamptz,p_sandbox boolean)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.record_household_status(p_owner,p_product,p_until,p_verified_at,p_sandbox);
$$;
revoke all on function public.verify_household_access(uuid,text,timestamptz,timestamptz,boolean) from public,anon,authenticated;
grant execute on function public.verify_household_access(uuid,text,timestamptz,timestamptz,boolean) to service_role;

create function private.require_pet_capacity()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op='UPDATE' and old.owner_id=new.owner_id then return new; end if;
  -- Serialize changes per owner, including inserts from the two existing create RPCs.
  perform pg_advisory_xact_lock(hashtextextended(new.owner_id::text, 7421));
  if (private.household_status(new.owner_id)->>'canAdd')::boolean is not true then
    raise exception using errcode='P0001', message='PETWELL_PLAN_REQUIRED';
  end if;
  return new;
end $$;
revoke all on function private.require_pet_capacity() from public, anon, authenticated;
create trigger require_pet_capacity before insert or update of owner_id on public.pet_profiles
  for each row execute function private.require_pet_capacity();

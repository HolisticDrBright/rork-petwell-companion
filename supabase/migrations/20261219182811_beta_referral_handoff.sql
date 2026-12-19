-- A web request is a suggestion, never a redemption. Only a verified new account
-- can see its own suggestion. Do not permit a public lookup by email.
create table private.beta_referral_key (
  singleton boolean primary key default true check (singleton),
  secret bytea not null default extensions.gen_random_bytes(32)
);
insert into private.beta_referral_key default values;
create table private.beta_referrals (
  address_key bytea primary key,
  partner_id uuid not null references public.creator_partners(id) on delete cascade,
  code text not null,
  requested_at timestamptz not null default now()
);
create index beta_referrals_age on private.beta_referrals(requested_at);
alter table private.beta_referral_key enable row level security;
alter table private.beta_referrals enable row level security;
revoke all on private.beta_referral_key, private.beta_referrals from public,anon,authenticated;
grant select on private.beta_referral_key to service_role;
grant select,insert,delete on private.beta_referrals to service_role;

create function private.beta_address(p_email text) returns bytea
language sql stable strict security invoker set search_path='' as $key$
  select extensions.hmac(convert_to(lower(trim(p_email)), 'UTF8'),secret,'sha256')
    from private.beta_referral_key where singleton;
$key$;
revoke all on function private.beta_address(text) from public,anon,authenticated;
grant execute on function private.beta_address(text) to service_role;

create function public.stage_beta_referral(p_email text,p_code text) returns boolean
language plpgsql security invoker set search_path='' as $stage$
declare
  who bytea := private.beta_address(p_email);
  candidate public.creator_partners;
begin
  if who is null or length(p_email)>254 or p_email !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
     or p_code is null or p_code !~ '^[A-Z0-9]{3,20}$' then return false; end if;
  delete from private.beta_referrals where requested_at <= now()-interval '30 days';
  select * into candidate from public.creator_partners where code=p_code and active;
  if not found then return false; end if;
  -- A second form submission cannot displace an existing first request.
  insert into private.beta_referrals(address_key,partner_id,code)
    values(who,candidate.id,candidate.code) on conflict(address_key) do nothing;
  return true;
end
$stage$;
revoke all on function public.stage_beta_referral(text,text) from public,anon,authenticated;
grant execute on function public.stage_beta_referral(text,text) to service_role;

create function private.my_beta_referral(p_action text, p_code text) returns jsonb
language plpgsql security definer set search_path='' as $check$
declare
  me uuid := auth.uid();
  owner_key bytea;
  joined timestamptz;
  referral record;
  outcome jsonb;
begin
  if me is null or p_action is null or p_action not in ('view','apply','skip') then return null; end if;
  select private.beta_address(u.email), u.created_at into owner_key,joined
    from auth.users u where u.id=me and u.deleted_at is null and u.email_confirmed_at is not null
    and not coalesce(u.is_anonymous,false);
  if owner_key is null then return null; end if;
  select r.code,p.name,r.requested_at,p.active into referral
    from private.beta_referrals r join public.creator_partners p on p.id=r.partner_id and p.code=r.code
    where r.address_key=owner_key for update of r;
  if not found then return null; end if;
  if not referral.active or referral.requested_at<=now()-interval '30 days' or joined is null or joined<referral.requested_at
     or exists(select from public.creator_attributions where user_id=me) then
    delete from private.beta_referrals where address_key=owner_key;
    return null;
  end if;
  if p_action='view' then return jsonb_build_object('code',referral.code,'name',referral.name); end if;
  if p_code is distinct from referral.code then return null; end if;
  if p_action='apply' then
    outcome:=private.redeem_creator_code(referral.code);
  else
    outcome:=jsonb_build_object('status','skipped');
  end if;
  delete from private.beta_referrals where address_key=owner_key;
  return outcome;
end
$check$;
create function public.my_beta_referral(p_action text, p_code text) returns jsonb
language sql security invoker set search_path='' as $wrapper$
  select private.my_beta_referral(p_action,p_code);
$wrapper$;
revoke all on function private.my_beta_referral(text,text),public.my_beta_referral(text,text) from public,anon,authenticated;
grant execute on function private.my_beta_referral(text,text),public.my_beta_referral(text,text) to authenticated;
notify pgrst, 'reload schema';

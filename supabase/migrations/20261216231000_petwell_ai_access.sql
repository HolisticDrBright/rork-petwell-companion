-- Only server functions can ask about another account. No changes to manual record access.
create function public.household_ai_status(p_owner uuid)
returns text language sql security invoker set search_path = '' as $$
  select case
    when (s->>'enabled')::boolean is false then 'beta'
    when (s->>'enabled')::boolean is true and s->>'product' is not null then 'active'
    else 'verify'
  end from private.household_status(p_owner) as s;
$$;
revoke all on function public.household_ai_status(uuid) from public, anon, authenticated;
grant execute on function public.household_ai_status(uuid) to service_role;

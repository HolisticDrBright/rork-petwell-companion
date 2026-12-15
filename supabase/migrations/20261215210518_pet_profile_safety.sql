-- Additions only. Existing clients keep create_pet_with_conditions unchanged.
create function public.confirm_pet_history(p_pet_id uuid, p_sex text, p_allergies text[], p_medications text[])
returns void language plpgsql security invoker set search_path = '' as $$
begin
  perform 1 from public.pet_profiles where id=p_pet_id and owner_id=auth.uid() for update;
  if not found then raise exception 'Pet not found or access denied' using errcode='42501'; end if;
  if cardinality(p_allergies)>40 or cardinality(p_medications)>40 then
    raise exception 'Too many entries' using errcode='22023';
  end if;
  if p_sex is not null then
    update public.pet_profiles set sex=nullif(p_sex,'unknown') where id=p_pet_id and owner_id=auth.uid();
  end if;
  insert into public.pet_allergies(pet_id,label)
    select p_pet_id, min(trim(item)) from unnest(p_allergies) item
    where trim(item)<>'' and not exists (
      select 1 from public.pet_allergies a where a.pet_id=p_pet_id and lower(a.label)=lower(trim(item)))
    group by lower(trim(item));
  insert into public.pet_medications(pet_id,name)
    select p_pet_id, min(trim(item)) from unnest(p_medications) item
    where trim(item)<>'' and not exists (
      select 1 from public.pet_medications m where m.pet_id=p_pet_id and lower(m.name)=lower(trim(item)))
    group by lower(trim(item));
end; $$;

create function public.create_pet_with_history(input jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare pet jsonb; pid uuid;
begin
  pet := public.create_pet_with_conditions(input - 'allergies' - 'medications');
  pid := (pet->>'id')::uuid;
  perform public.confirm_pet_history(pid,null,
    array(select jsonb_array_elements_text(input->'allergies')),
    array(select jsonb_array_elements_text(input->'medications')));
  return pet || jsonb_build_object('pet_allergies',coalesce((select jsonb_agg(jsonb_build_object('label',label))
    from public.pet_allergies where pet_id=pid),'[]'::jsonb));
end; $$;
revoke all on function public.confirm_pet_history(uuid,text,text[],text[]), public.create_pet_with_history(jsonb) from public,anon;
grant execute on function public.confirm_pet_history(uuid,text,text[],text[]), public.create_pet_with_history(jsonb) to authenticated;

alter table public.timeline_events add constraint valid_logged_weight
  check (category <> 'weight' or value is null or (value > 0 and value < 'Infinity'::numeric)) not valid;

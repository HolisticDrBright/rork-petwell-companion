-- Pet Medical ID: the emergency card.
--
-- WHAT IS STORED HERE, AND WHAT IS NOT
-- The card shows conditions, allergies, current medications and recent
-- vaccines. Petwell already holds every one of those: pet_conditions and
-- pet_allergies on the profile, medication schedules in care_schedules, the
-- profile's own medication list, and vaccine entries in vet_records. A second
-- copy on the card would be a second thing for an owner to keep current, and
-- an emergency card that has drifted from the truth is worse than none. So
-- this table holds only what exists nowhere else: blood type, microchip
-- number, the two vets, the owner's contacts and a short note. Everything else
-- is read from its source every time the card is built.
--
-- One function builds the card (private.pet_medical_id_card). The owner's
-- screen, a caregiver's screen and the signed-out share link all go through
-- it, so they cannot show different cards.
--
-- THE SHARE LINK
-- Same scheme as vet-visit packages: a random 64-hex token carried in the URL
-- fragment, one signed-out read function, revocable. Two deliberate
-- differences:
--   * No expiry by default. The link is printed as a QR code on a wallet
--     card; a card that silently stopped working would fail exactly when it
--     was needed. expires_at exists and is honoured, but nothing sets it.
--   * The token is kept, not just its hash. A visit link is shown once and
--     thrown away. This one has to be printable again next month from a
--     different phone, with the same QR code as the card already in the
--     wallet. So it is stored, in a table no API role can read: the only way
--     to it is the owner-only function below. It is left out of exports.
--
-- CARE CIRCLE
-- No new toggle. "Vet & emergency info" (vet_emergency_contacts) has always
-- been described as covering "the emergency card" and is on by default, so
-- every sitter grant shows the card unless the owner turns that off.
-- Medications follow the owner's own "Medication details" choice: if that is
-- off for someone, their card says medications are not shared rather than
-- listing them.

create table public.pet_medical_ids (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null unique references public.pet_profiles(id) on delete cascade,
  blood_type text check (char_length(blood_type) <= 40),
  microchip_number text check (char_length(microchip_number) <= 40),
  primary_vet jsonb not null default '{}' check (jsonb_typeof(primary_vet) = 'object'),
  emergency_vet jsonb not null default '{}' check (jsonb_typeof(emergency_vet) = 'object'),
  owner_contacts jsonb not null default '[]'
    check (jsonb_typeof(owner_contacts) = 'array' and jsonb_array_length(owner_contacts) <= 4),
  notes text check (char_length(notes) <= 600),
  -- No "updated by": only the owner can write this row, so it would only ever
  -- say the owner, and it would be one more column to null out when an
  -- account is deleted.
  updated_at timestamptz not null default now()
);

create table public.pet_medical_id_links (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.pet_profiles(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  token text not null unique check (token ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  revoked_at timestamptz
);
-- One live link per pet: the QR code on a printed card must keep meaning the
-- same thing until the owner turns it off.
create unique index pet_medical_id_links_one_live on public.pet_medical_id_links(pet_id) where revoked_at is null;

alter table public.pet_medical_ids enable row level security;
alter table public.pet_medical_id_links enable row level security;
revoke all on public.pet_medical_ids, public.pet_medical_id_links from public, anon, authenticated;
-- The stored row is readable by the owner only, which is what their data
-- exports use. Everyone else the card is shared with gets it from
-- public.pet_medical_id, the one place that decides what they may see: a
-- direct read would also put the owner's contact numbers in a sitter's own
-- "export all my data". Every write goes through private.save_pet_medical_id.
grant select on public.pet_medical_ids to authenticated;
create policy medical_id_owner_read on public.pet_medical_ids for select to authenticated
  using (private.pet_role(pet_id) = 'owner');
-- pet_medical_id_links has no policy and no grant on purpose.

-- ── Shared pieces ────────────────────────────────────────────────────────────

create function private.new_share_token() returns text
language sql volatile security invoker set search_path = '' as $$
  select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
$$;

-- A trimmed text field, or null when blank. Refuses anything that is not text
-- or is longer than the card can hold.
create function private.medical_id_text(p_value jsonb, p_label text, p_max integer) returns text
language plpgsql immutable security invoker set search_path = '' as $$
declare cleaned text;
begin
  if p_value is null or jsonb_typeof(p_value) = 'null' then return null; end if;
  if jsonb_typeof(p_value) <> 'string' then
    raise exception '% must be text.', p_label using errcode = '22023';
  end if;
  cleaned := nullif(btrim(p_value #>> '{}'), '');
  if char_length(cleaned) > p_max then
    raise exception '% is too long (% characters at most).', p_label, p_max using errcode = '22023';
  end if;
  return cleaned;
end;
$$;

-- A contact with only the allowed keys, blanks dropped.
create function private.medical_id_contact(p_value jsonb, p_label text, p_allowed text[]) returns jsonb
language plpgsql immutable security invoker set search_path = '' as $$
declare
  k text;
  cleaned text;
  result jsonb := '{}'::jsonb;
begin
  if p_value is null or jsonb_typeof(p_value) = 'null' then return result; end if;
  if jsonb_typeof(p_value) <> 'object' then
    raise exception '% must be an object.', p_label using errcode = '22023';
  end if;
  for k in select jsonb_object_keys(p_value) loop
    if not (k = any (p_allowed)) then
      raise exception '% has an unknown field: %', p_label, k using errcode = '22023';
    end if;
    cleaned := private.medical_id_text(p_value -> k, p_label || ' ' || k,
      case k when 'name' then 120 when 'phone' then 40 when 'address' then 240 else 60 end);
    if cleaned is not null then result := result || jsonb_build_object(k, cleaned); end if;
  end loop;
  return result;
end;
$$;

-- ── The card ─────────────────────────────────────────────────────────────────

create function private.pet_medical_id_card(p_pet_id uuid, p_include_meds boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'version', 1,
    'generated_at', now(),
    'pet', jsonb_build_object('name', p.name, 'species', p.species, 'breed', p.breed,
      'age_years', p.age_years, 'sex', p.sex, 'weight_lb', p.weight_lb),
    'blood_type', m.blood_type,
    'microchip_number', m.microchip_number,
    'primary_vet', coalesce(m.primary_vet, '{}'::jsonb),
    'emergency_vet', coalesce(m.emergency_vet, '{}'::jsonb),
    'owner_contacts', coalesce(m.owner_contacts, '[]'::jsonb),
    'notes', m.notes,
    'updated_at', m.updated_at,
    'chronic_conditions', (
      select coalesce(jsonb_agg(jsonb_build_object('label', c.label, 'detail', c.detail) order by c.created_at, c.id), '[]'::jsonb)
      from public.pet_conditions c where c.pet_id = p.id),
    'allergies', (
      select coalesce(jsonb_agg(jsonb_build_object('label', a.label, 'detail', a.detail, 'severity', a.severity)
        order by a.created_at, a.id), '[]'::jsonb)
      from public.pet_allergies a where a.pet_id = p.id),
    'medications_shared', p_include_meds,
    'current_meds', case when p_include_meds then (
      select coalesce(jsonb_agg(med.item order by lower(med.item ->> 'name'), med.item ->> 'source'), '[]'::jsonb)
      from (
        -- A medication on a live schedule is current by definition.
        select jsonb_build_object('name', btrim(s.title), 'amount', s.dose_portion ->> 'amount',
          'instructions', s.instructions, 'schedule', s.rrule,
          'time', to_char(s.start_local, 'HH24:MI'), 'source', 'schedule') as item
        from public.care_schedules s
        where s.pet_id = p.id and s.kind = 'med' and s.effective_until is null and s.active
        union all
        -- So is one listed on the profile. Leaving these out would print
        -- "no medications" for a pet whose owner recorded them the older way.
        select jsonb_build_object('name', btrim(pm.name), 'amount', pm.dosage,
          'instructions', pm.purpose, 'schedule', pm.schedule, 'time', null, 'source', 'profile')
        from public.pet_medications pm
        where pm.pet_id = p.id and not exists (
          select from public.care_schedules s
          where s.pet_id = p.id and s.kind = 'med' and s.effective_until is null and s.active
            and lower(btrim(s.title)) = lower(btrim(pm.name)))
      ) med) else '[]'::jsonb end,
    'recent_vaccines', (
      select coalesce(jsonb_agg(jsonb_build_object('name', v.title, 'date', v.record_date, 'detail', v.subtitle)
        order by v.created_at desc, v.id), '[]'::jsonb)
      from (
        select r.id, r.title, r.record_date, r.subtitle, r.created_at
        from public.vet_records r
        where r.pet_id = p.id and r.category = 'Vaccines'
        order by r.created_at desc, r.id limit 8
      ) v)
  )
  from public.pet_profiles p
  left join public.pet_medical_ids m on m.pet_id = p.id
  where p.id = p_pet_id;
$$;

-- For someone signed in: the owner and co-owners see everything; a caregiver
-- or viewer needs "Vet & emergency info", and sees medications only with
-- "Medication details".
create function private.get_pet_medical_id(p_pet_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare role text;
begin
  if auth.uid() is null then raise insufficient_privilege; end if;
  role := private.pet_role(p_pet_id);
  if role is null then raise insufficient_privilege; end if;
  -- can_edit tells the app whether to offer the owner's controls. A pet shared
  -- with someone is also in their own pet list, so the owner's screen can be
  -- opened for it. It is a hint for the screen and nothing more: every function
  -- below checks the role for itself.
  if role in ('owner', 'co_owner') then
    return private.pet_medical_id_card(p_pet_id, true) || jsonb_build_object('can_edit', role = 'owner');
  end if;
  if not private.member_section_ok(p_pet_id, 'vet_emergency_contacts') then raise insufficient_privilege; end if;
  return private.pet_medical_id_card(p_pet_id, private.member_section_ok(p_pet_id, 'medication_details'))
    || jsonb_build_object('can_edit', false);
end;
$$;

-- The owner edits the stored fields. Only the fields present in p_fields
-- change, so saving one section of the form cannot blank another.
create function private.save_pet_medical_id(p_pet_id uuid, p_fields jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  k text;
  contact jsonb;
  contacts jsonb := '[]'::jsonb;
begin
  if auth.uid() is null or private.pet_role(p_pet_id) is distinct from 'owner' then raise insufficient_privilege; end if;
  if jsonb_typeof(p_fields) is distinct from 'object' then
    raise exception 'Medical ID fields must be an object.' using errcode = '22023';
  end if;
  for k in select jsonb_object_keys(p_fields) loop
    if k not in ('blood_type', 'microchip_number', 'primary_vet', 'emergency_vet', 'owner_contacts', 'notes') then
      raise exception 'Unknown Medical ID field: %', k using errcode = '22023';
    end if;
  end loop;

  if p_fields ? 'owner_contacts' then
    if jsonb_typeof(p_fields -> 'owner_contacts') <> 'array' or jsonb_array_length(p_fields -> 'owner_contacts') > 4 then
      raise exception 'List up to four contacts.' using errcode = '22023';
    end if;
    for contact in select value from jsonb_array_elements(p_fields -> 'owner_contacts') loop
      contact := private.medical_id_contact(contact, 'Contact', array['name', 'phone', 'relation']);
      -- A relation alone tells a stranger holding the card nothing they can act on.
      if not (contact ? 'name' or contact ? 'phone') then
        raise exception 'Each contact needs a name or a phone number.' using errcode = '22023';
      end if;
      contacts := contacts || jsonb_build_array(contact);
    end loop;
  end if;

  insert into public.pet_medical_ids as card
    (pet_id, blood_type, microchip_number, primary_vet, emergency_vet, owner_contacts, notes)
  values (p_pet_id,
    private.medical_id_text(p_fields -> 'blood_type', 'Blood type', 40),
    private.medical_id_text(p_fields -> 'microchip_number', 'Microchip number', 40),
    private.medical_id_contact(p_fields -> 'primary_vet', 'Primary vet', array['name', 'phone', 'address']),
    private.medical_id_contact(p_fields -> 'emergency_vet', 'Emergency vet', array['name', 'phone', 'address']),
    contacts,
    private.medical_id_text(p_fields -> 'notes', 'Notes', 600))
  on conflict (pet_id) do update set
    blood_type = case when p_fields ? 'blood_type' then excluded.blood_type else card.blood_type end,
    microchip_number = case when p_fields ? 'microchip_number' then excluded.microchip_number else card.microchip_number end,
    primary_vet = case when p_fields ? 'primary_vet' then excluded.primary_vet else card.primary_vet end,
    emergency_vet = case when p_fields ? 'emergency_vet' then excluded.emergency_vet else card.emergency_vet end,
    owner_contacts = case when p_fields ? 'owner_contacts' then excluded.owner_contacts else card.owner_contacts end,
    notes = case when p_fields ? 'notes' then excluded.notes else card.notes end,
    updated_at = now();
  return private.get_pet_medical_id(p_pet_id);
end;
$$;

-- ── The share link ───────────────────────────────────────────────────────────

create function private.live_pet_medical_id_link(p_pet_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', l.id, 'token', l.token, 'created_at', l.created_at, 'expires_at', l.expires_at)
  from public.pet_medical_id_links l
  where l.pet_id = p_pet_id and l.revoked_at is null and (l.expires_at is null or l.expires_at > now());
$$;

create function private.get_pet_medical_id_link(p_pet_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or private.pet_role(p_pet_id) is distinct from 'owner' then raise insufficient_privilege; end if;
  return private.live_pet_medical_id_link(p_pet_id);
end;
$$;

-- Turning sharing on. Asking twice returns the same link: the QR code already
-- printed has to keep working.
create function private.share_pet_medical_id(p_pet_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  link jsonb;
  created uuid;
begin
  if auth.uid() is null or private.pet_role(p_pet_id) is distinct from 'owner' then raise insufficient_privilege; end if;
  link := private.live_pet_medical_id_link(p_pet_id);
  if link is not null then return link; end if;
  -- A link that expired without being turned off still holds the one-live slot.
  update public.pet_medical_id_links set revoked_at = now() where pet_id = p_pet_id and revoked_at is null;
  begin
    insert into public.pet_medical_id_links (pet_id, owner_id, token)
      values (p_pet_id, auth.uid(), private.new_share_token()) returning id into created;
  exception when unique_violation then
    -- Two taps at once: the other one made the link.
    return private.live_pet_medical_id_link(p_pet_id);
  end;
  insert into public.pet_access_log (pet_id, actor_id, action, detail)
    values (p_pet_id, auth.uid(), 'medical_id_shared', jsonb_build_object('link_id', created));
  return private.live_pet_medical_id_link(p_pet_id);
end;
$$;

-- Turning sharing off. Immediate: the next read of the old link finds nothing.
create function private.revoke_pet_medical_id_link(p_pet_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare revoked uuid;
begin
  if auth.uid() is null or private.pet_role(p_pet_id) is distinct from 'owner' then raise insufficient_privilege; end if;
  update public.pet_medical_id_links set revoked_at = now()
    where pet_id = p_pet_id and revoked_at is null returning id into revoked;
  if revoked is not null then
    insert into public.pet_access_log (pet_id, actor_id, action, detail)
      values (p_pet_id, auth.uid(), 'medical_id_link_revoked', jsonb_build_object('link_id', revoked));
  end if;
end;
$$;

-- ── API surface ──────────────────────────────────────────────────────────────

create function public.pet_medical_id(p_pet_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select private.get_pet_medical_id(p_pet_id);
$$;
create function public.save_pet_medical_id(p_pet_id uuid, p_fields jsonb) returns jsonb
language sql security invoker set search_path = '' as $$
  select private.save_pet_medical_id(p_pet_id, p_fields);
$$;
create function public.pet_medical_id_link(p_pet_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select private.get_pet_medical_id_link(p_pet_id);
$$;
create function public.share_pet_medical_id(p_pet_id uuid) returns jsonb
language sql security invoker set search_path = '' as $$
  select private.share_pet_medical_id(p_pet_id);
$$;
create function public.revoke_pet_medical_id_link(p_pet_id uuid) returns void
language sql security invoker set search_path = '' as $$
  select private.revoke_pet_medical_id_link(p_pet_id);
$$;
-- The one function a signed-out reader can call. It shows the whole card: the
-- owner chose to hand this link out.
create function public.get_shared_pet_medical_id(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.pet_medical_id_card(l.pet_id, true)
  from public.pet_medical_id_links l
  where p_token ~ '^[a-f0-9]{64}$' and l.token = p_token
    and l.revoked_at is null and (l.expires_at is null or l.expires_at > now());
$$;

revoke all on function
  private.new_share_token(), private.medical_id_text(jsonb, text, integer), private.medical_id_contact(jsonb, text, text[]),
  private.pet_medical_id_card(uuid, boolean), private.live_pet_medical_id_link(uuid),
  private.get_pet_medical_id(uuid), private.save_pet_medical_id(uuid, jsonb), private.get_pet_medical_id_link(uuid),
  private.share_pet_medical_id(uuid), private.revoke_pet_medical_id_link(uuid),
  public.pet_medical_id(uuid), public.save_pet_medical_id(uuid, jsonb), public.pet_medical_id_link(uuid),
  public.share_pet_medical_id(uuid), public.revoke_pet_medical_id_link(uuid), public.get_shared_pet_medical_id(text)
  from public, anon, authenticated;
grant execute on function
  private.get_pet_medical_id(uuid), private.save_pet_medical_id(uuid, jsonb), private.get_pet_medical_id_link(uuid),
  private.share_pet_medical_id(uuid), private.revoke_pet_medical_id_link(uuid),
  public.pet_medical_id(uuid), public.save_pet_medical_id(uuid, jsonb), public.pet_medical_id_link(uuid),
  public.share_pet_medical_id(uuid), public.revoke_pet_medical_id_link(uuid)
  to authenticated;
grant execute on function public.get_shared_pet_medical_id(text) to anon, authenticated;

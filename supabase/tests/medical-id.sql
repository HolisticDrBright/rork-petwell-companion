-- Medical ID acceptance checks. Run after applying the migrations
-- (./scripts/run-sql-checks.sh medical-id). All fixtures are rolled back.
--
-- What must hold, for a cat and for a dog:
--   * current medications, conditions, allergies and vaccines on the card are
--     read from the records that already hold them, so a changed schedule
--     changes the card with nothing else to update;
--   * a share link is readable signed out, shows the card as it is now, has no
--     expiry by default, and stops working the moment it is turned off;
--   * someone in the Care Circle sees the card by default, loses it when the
--     owner turns off "Vet & emergency info", and never sees medications the
--     owner chose not to share;
--   * only the owner can edit the card or control the link.
begin;
insert into auth.users(id,email) values
  ('f0e0d0c0-b0a0-4000-8000-000000000041','petwell-medid-owner@example.invalid'),
  ('f0e0d0c0-b0a0-4000-8000-000000000042','petwell-medid-sitter@example.invalid'),
  ('f0e0d0c0-b0a0-4000-8000-000000000043','petwell-medid-viewer@example.invalid'),
  ('f0e0d0c0-b0a0-4000-8000-000000000044','petwell-medid-stranger@example.invalid'),
  ('f0e0d0c0-b0a0-4000-8000-000000000046','petwell-medid-coowner@example.invalid');

set local role authenticated;
do $$
declare
  owner constant text := '{"sub":"f0e0d0c0-b0a0-4000-8000-000000000041","role":"authenticated"}';
  sitter constant text := '{"sub":"f0e0d0c0-b0a0-4000-8000-000000000042","role":"authenticated"}';
  viewer constant text := '{"sub":"f0e0d0c0-b0a0-4000-8000-000000000043","role":"authenticated"}';
  stranger constant text := '{"sub":"f0e0d0c0-b0a0-4000-8000-000000000044","role":"authenticated"}';
  coowner constant text := '{"sub":"f0e0d0c0-b0a0-4000-8000-000000000046","role":"authenticated"}';
  sitter_id constant uuid := 'f0e0d0c0-b0a0-4000-8000-000000000042';
  species text;
  pet uuid; schedule uuid; replacement uuid; code text;
  card jsonb; link jsonb; again jsonb;
  start_at constant text := (date_trunc('day', now() at time zone 'UTC') + interval '1 day 8 hours')::text;
begin
  foreach species in array array['cat','dog'] loop
    perform set_config('request.jwt.claims', owner, true);
    pet := (public.create_pet_with_conditions(jsonb_build_object(
      'name', species || ' medical id', 'species', species, 'conditions', jsonb_build_array('Chronic kidney disease')))->>'id')::uuid;
    perform set_config('petwell.medid_pet_' || species, pet::text, true);
    insert into public.pet_allergies(pet_id,label,severity) values (pet,'Chicken','moderate');

    -- The card exists before the owner has typed anything into it.
    card := public.pet_medical_id(pet);
    if card->'pet'->>'name' is distinct from species || ' medical id' or card->'pet'->>'species' is distinct from species
      or card->'chronic_conditions'->0->>'label' is distinct from 'Chronic kidney disease'
      or card->'allergies'->0->>'label' is distinct from 'Chicken'
      or card->'allergies'->0->>'severity' is distinct from 'moderate'
      or jsonb_array_length(card->'current_meds') <> 0 or jsonb_array_length(card->'recent_vaccines') <> 0
      or card->>'blood_type' is not null or (card->>'medications_shared')::boolean is distinct from true then
      raise exception '% card: an untouched card should project the profile and nothing else: %', species, card;
    end if;
    -- The app offers the owner's controls only where the card says it may.
    if (card->>'can_edit')::boolean is distinct from true then
      raise exception '% card: the owner is not told they can edit: %', species, card;
    end if;

    -- Stored fields: only what exists nowhere else in Petwell.
    card := public.save_pet_medical_id(pet, jsonb_build_object(
      'blood_type', '  Type A  ', 'microchip_number', '985112345678903',
      'primary_vet', jsonb_build_object('name','Dr. Rivera','phone','555-0100','address','1 Main St'),
      'emergency_vet', jsonb_build_object('name','All Night Animal ER','phone','555-0199'),
      'owner_contacts', jsonb_build_array(jsonb_build_object('name','Sam','phone','555-0111','relation','Owner')),
      'notes', 'Nervous at the vet'));
    if card->>'blood_type' is distinct from 'Type A' or card->>'microchip_number' is distinct from '985112345678903'
      or card->'primary_vet'->>'phone' is distinct from '555-0100'
      or card->'emergency_vet'->>'name' is distinct from 'All Night Animal ER'
      or card->'owner_contacts'->0->>'relation' is distinct from 'Owner'
      or card->>'notes' is distinct from 'Nervous at the vet' or card->>'updated_at' is null
      or (card->>'can_edit')::boolean is distinct from true then
      raise exception '% card: saved fields did not come back trimmed and intact: %', species, card;
    end if;
    -- Saving part of the card must not wipe the rest.
    card := public.save_pet_medical_id(pet, '{"notes":""}');
    if card->>'notes' is not null or card->>'blood_type' is distinct from 'Type A'
      or card->'primary_vet'->>'name' is distinct from 'Dr. Rivera' then
      raise exception '% card: a partial save changed fields it was not given: %', species, card;
    end if;
    -- The owner's own exports read the stored row.
    if (select count(*) from public.pet_medical_ids where pet_id = pet and blood_type = 'Type A') <> 1 then
      raise exception '% card: the owner cannot read their stored card row for export', species;
    end if;

    -- Live medications: the schedule IS the record.
    schedule := public.save_care_schedule(pet, jsonb_build_object('kind','med','title','Benazepril',
      'dose_portion','{"amount":"5 mg"}'::jsonb,'instructions','With food','rrule','FREQ=DAILY',
      'start_local',start_at,'timezone','UTC'));
    perform public.save_care_schedule(pet, jsonb_build_object('kind','meal','title','Breakfast',
      'rrule','FREQ=DAILY','start_local',start_at,'timezone','UTC'));
    card := public.pet_medical_id(pet);
    if jsonb_array_length(card->'current_meds') <> 1 or card->'current_meds'->0->>'name' is distinct from 'Benazepril'
      or card->'current_meds'->0->>'amount' is distinct from '5 mg'
      or card->'current_meds'->0->>'source' is distinct from 'schedule'
      or card->'current_meds'->0->>'schedule' is distinct from 'FREQ=DAILY'
      or card->'current_meds'->0->>'time' is distinct from '08:00' then
      raise exception '% card: a medication schedule should appear, and a meal should not: %', species, card->'current_meds';
    end if;
    replacement := public.save_care_schedule(pet, jsonb_build_object('kind','med','title','Benazepril',
      'dose_portion','{"amount":"10 mg"}'::jsonb,'rrule','FREQ=DAILY','start_local',start_at,'timezone','UTC'), schedule);
    card := public.pet_medical_id(pet);
    if jsonb_array_length(card->'current_meds') <> 1 or card->'current_meds'->0->>'amount' is distinct from '10 mg' then
      raise exception '% card: a changed schedule did not change the card: %', species, card->'current_meds';
    end if;

    -- A medication listed on the profile counts too, once.
    insert into public.pet_medications(pet_id,name,dosage,schedule) values
      (pet,'Gabapentin','50 mg','Twice daily'), (pet,' benazepril ','10 mg','Daily');
    card := public.pet_medical_id(pet);
    if jsonb_array_length(card->'current_meds') <> 2
      or not exists (select from jsonb_array_elements(card->'current_meds') m
        where m->>'name' = 'Gabapentin' and m->>'source' = 'profile' and m->>'amount' = '50 mg' and m->>'schedule' = 'Twice daily') then
      raise exception '% card: profile medications should be listed once each: %', species, card->'current_meds';
    end if;

    -- A paused schedule is not a current medication.
    perform public.save_care_schedule(pet, jsonb_build_object('kind','med','title','Benazepril','active',false,
      'dose_portion','{"amount":"10 mg"}'::jsonb,'rrule','FREQ=DAILY','start_local',start_at,'timezone','UTC'), replacement);
    card := public.pet_medical_id(pet);
    if exists (select from jsonb_array_elements(card->'current_meds') m where m->>'source' = 'schedule') then
      raise exception '% card: a paused schedule is still listed as current: %', species, card->'current_meds';
    end if;
    delete from public.pet_medications where pet_id = pet and btrim(name) = 'benazepril';
    schedule := public.save_care_schedule(pet, jsonb_build_object('kind','med','title','Benazepril',
      'dose_portion','{"amount":"10 mg"}'::jsonb,'rrule','FREQ=DAILY','start_local',start_at,'timezone','UTC'));

    -- Vaccines come from the records, newest first; other records stay out.
    insert into public.vet_records(pet_id,owner_id,category,title,subtitle,record_date,created_at) values
      (pet,auth.uid(),'Vaccines','Rabies','Due: 2027-03-01','2026-03-01',now() - interval '2 days'),
      (pet,auth.uid(),'Vaccines','Distemper combination',null,'2026-06-01',now() - interval '1 day'),
      (pet,auth.uid(),'Lab results','Creatinine','2.1 mg/dL','2026-06-01',now());
    card := public.pet_medical_id(pet);
    if jsonb_array_length(card->'recent_vaccines') <> 2
      or card->'recent_vaccines'->0->>'name' is distinct from 'Distemper combination'
      or card->'recent_vaccines'->1->>'name' is distinct from 'Rabies'
      or card->'recent_vaccines'->1->>'date' is distinct from '2026-03-01'
      or card->'recent_vaccines'->1->>'detail' is distinct from 'Due: 2027-03-01' then
      raise exception '% card: vaccines should come from the vaccine records only: %', species, card->'recent_vaccines';
    end if;

    -- The card refuses what it cannot store safely.
    begin perform public.save_pet_medical_id(pet, '{"insurance":"x"}'); raise exception 'unknown field accepted';
    exception when sqlstate '22023' then null; end;
    begin perform public.save_pet_medical_id(pet, jsonb_build_object('notes', repeat('n', 601))); raise exception 'overlong note accepted';
    exception when sqlstate '22023' then null; end;
    begin perform public.save_pet_medical_id(pet, '{"primary_vet":{"name":"A","fax":"1"}}'); raise exception 'unknown contact field accepted';
    exception when sqlstate '22023' then null; end;
    begin perform public.save_pet_medical_id(pet, '{"owner_contacts":[{"name":"1"},{"name":"2"},{"name":"3"},{"name":"4"},{"name":"5"}]}');
      raise exception 'a fifth contact was accepted';
    exception when sqlstate '22023' then null; end;
    begin perform public.save_pet_medical_id(pet, '{"owner_contacts":[{"relation":"Friend"}]}'); raise exception 'a contact with no name or phone was accepted';
    exception when sqlstate '22023' then null; end;
    begin perform public.save_pet_medical_id(pet, '[]'); raise exception 'a non-object was accepted';
    exception when sqlstate '22023' then null; end;

    -- Sharing: one link, no expiry, the same link every time until revoked.
    if public.pet_medical_id_link(pet) is not null then raise exception '% card: a link exists before sharing was turned on', species; end if;
    link := public.share_pet_medical_id(pet);
    again := public.share_pet_medical_id(pet);
    if link->>'token' !~ '^[a-f0-9]{64}$' or link->>'expires_at' is not null
      or again->>'token' is distinct from link->>'token'
      or public.pet_medical_id_link(pet)->>'token' is distinct from link->>'token' then
      raise exception '% card: sharing should give one stable link with no expiry: % then %', species, link, again;
    end if;
    perform set_config('petwell.medid_token_' || species, link->>'token', true);

    -- Care Circle: the default grant shows the card.
    code := public.create_pet_invite(pet,'caregiver')->>'code';
    perform set_config('request.jwt.claims', sitter, true);
    perform public.claim_invite(code);
    card := public.pet_medical_id(pet);
    if card->'pet'->>'name' is distinct from species || ' medical id' or (card->>'medications_shared')::boolean is distinct from true
      or jsonb_array_length(card->'current_meds') <> 2 or card->'primary_vet'->>'phone' is distinct from '555-0100'
      or jsonb_array_length(card->'recent_vaccines') <> 2 then
      raise exception '% card: a sitter with the default grant should see the whole card: %', species, card;
    end if;
    -- A shared pet also shows up in the sitter's own pet list, so the owner's
    -- screen can be opened for it. The card must say it is read-only there.
    if (select count(*) from public.pet_profiles where id = pet) <> 1 or (card->>'can_edit')::boolean is distinct from false then
      raise exception '% card: a sitter is told they can edit, or cannot see the shared pet: %', species, card;
    end if;
    -- The stored row is the owner's alone. A sitter gets the card from the
    -- function, which is the one place that decides what they may see; reading
    -- the table directly would also put the owner's contacts in the sitter's own
    -- "export all my data".
    if exists (select from public.pet_medical_ids where pet_id = pet) then
      raise exception '% card: a sitter can read the stored card row directly', species;
    end if;
    begin perform public.save_pet_medical_id(pet, '{"notes":"sitter"}'); raise exception 'a sitter edited the card';
    exception when insufficient_privilege then null; end;
    begin perform public.share_pet_medical_id(pet); raise exception 'a sitter created a link';
    exception when insufficient_privilege then null; end;
    begin perform public.pet_medical_id_link(pet); raise exception 'a sitter read the link';
    exception when insufficient_privilege then null; end;
    begin perform public.revoke_pet_medical_id_link(pet); raise exception 'a sitter revoked the link';
    exception when insufficient_privilege then null; end;

    perform set_config('request.jwt.claims', owner, true);
    code := public.create_pet_invite(pet,'viewer')->>'code';
    perform set_config('request.jwt.claims', viewer, true);
    perform public.claim_invite(code);
    card := public.pet_medical_id(pet);
    if card->'pet'->>'name' is null or (card->>'can_edit')::boolean is distinct from false then
      raise exception '% card: a viewer cannot see the card, or is told they can edit it: %', species, card;
    end if;

    -- A co-owner reads the whole card and still cannot change it or control the
    -- link: the contact numbers on it, and who can reach them, are the owner's call.
    perform set_config('request.jwt.claims', owner, true);
    code := public.create_pet_invite(pet,'co_owner')->>'code';
    perform set_config('request.jwt.claims', coowner, true);
    perform public.claim_invite(code);
    card := public.pet_medical_id(pet);
    if (card->>'medications_shared')::boolean is distinct from true or jsonb_array_length(card->'current_meds') <> 2
      or card->'owner_contacts'->0->>'phone' is distinct from '555-0111' or (card->>'can_edit')::boolean is distinct from false then
      raise exception '% card: a co-owner should read the whole card, read-only: %', species, card;
    end if;
    begin perform public.save_pet_medical_id(pet, '{"notes":"co-owner"}'); raise exception 'a co-owner edited the card';
    exception when insufficient_privilege then null; end;
    begin perform public.share_pet_medical_id(pet); raise exception 'a co-owner created a link';
    exception when insufficient_privilege then null; end;
    begin perform public.pet_medical_id_link(pet); raise exception 'a co-owner read the link';
    exception when insufficient_privilege then null; end;
    begin perform public.revoke_pet_medical_id_link(pet); raise exception 'a co-owner revoked the link';
    exception when insufficient_privilege then null; end;
    if exists (select from public.pet_medical_ids where pet_id = pet) then
      raise exception '% card: a co-owner can read the stored card row directly', species;
    end if;

    perform set_config('request.jwt.claims', stranger, true);
    begin perform public.pet_medical_id(pet); raise exception 'a stranger read the card';
    exception when insufficient_privilege then null; end;
    if exists (select from public.pet_medical_ids where pet_id = pet) then
      raise exception '% card: a stranger can read the stored card row', species;
    end if;

    -- Medications the owner chose not to share stay off the sitter's card.
    perform set_config('request.jwt.claims', owner, true);
    perform public.update_member_sections(pet, sitter_id, '{"medication_details":false}');
    perform set_config('request.jwt.claims', sitter, true);
    card := public.pet_medical_id(pet);
    if (card->>'medications_shared')::boolean is distinct from false or jsonb_array_length(card->'current_meds') <> 0
      or card->'chronic_conditions'->0->>'label' is distinct from 'Chronic kidney disease' then
      raise exception '% card: unshared medications reached the sitter, or the rest of the card went missing: %', species, card;
    end if;

    -- Turning off "Vet & emergency info" takes the card away.
    perform set_config('request.jwt.claims', owner, true);
    perform public.update_member_sections(pet, sitter_id, '{"vet_emergency_contacts":false}');
    perform set_config('request.jwt.claims', sitter, true);
    begin perform public.pet_medical_id(pet); raise exception 'the card stayed visible after the owner turned it off';
    exception when insufficient_privilege then null; end;
    if exists (select from public.pet_medical_ids where pet_id = pet) then
      raise exception '% card: the stored row stayed readable after the owner turned the card off', species;
    end if;

    -- A revoked member is a stranger again.
    perform set_config('request.jwt.claims', owner, true);
    perform public.update_member_sections(pet, sitter_id, '{"vet_emergency_contacts":true,"medication_details":true}');
    perform public.revoke_member(pet, sitter_id);
    perform set_config('request.jwt.claims', sitter, true);
    begin perform public.pet_medical_id(pet); raise exception 'a revoked sitter read the card';
    exception when insufficient_privilege then null; end;

    perform set_config('request.jwt.claims', owner, true);
    if not exists (select from public.pet_access_log where pet_id = pet and action = 'medical_id_shared') then
      raise exception '% card: turning sharing on left no audit entry', species;
    end if;
  end loop;

  if has_table_privilege('authenticated','public.pet_medical_id_links','select')
    or has_table_privilege('authenticated','public.pet_medical_ids','insert')
    or has_table_privilege('authenticated','public.pet_medical_ids','update')
    or has_table_privilege('authenticated','public.pet_medical_ids','delete') then
    raise exception 'A signed-in user can reach the link table or write the card without the checked functions';
  end if;
end $$;

-- Signed out: the link shows the whole card, as it is right now.
set local role anon;
select set_config('request.jwt.claims','',true) is not null;
do $$
declare species text; card jsonb;
begin
  foreach species in array array['cat','dog'] loop
    card := public.get_shared_pet_medical_id(current_setting('petwell.medid_token_' || species));
    if card->'pet'->>'name' is distinct from species || ' medical id' or jsonb_array_length(card->'current_meds') <> 2
      or card->'owner_contacts'->0->>'phone' is distinct from '555-0111'
      or jsonb_array_length(card->'recent_vaccines') <> 2 or (card->>'medications_shared')::boolean is distinct from true then
      raise exception '% link: a valid link should show the whole card signed out: %', species, card;
    end if;
    if coalesce((card->>'can_edit')::boolean, false) then
      raise exception '% link: a signed-out reader is told they can edit: %', species, card;
    end if;
  end loop;
  if public.get_shared_pet_medical_id(repeat('0',64)) is not null or public.get_shared_pet_medical_id('not-a-token') is not null
    or public.get_shared_pet_medical_id(null) is not null then
    raise exception 'A wrong or malformed token returned a card';
  end if;
  if has_table_privilege('anon','public.pet_medical_ids','select') or has_table_privilege('anon','public.pet_medical_id_links','select')
    or has_function_privilege('anon','public.pet_medical_id(uuid)','execute')
    or has_function_privilege('anon','public.save_pet_medical_id(uuid,jsonb)','execute')
    or has_function_privilege('anon','public.share_pet_medical_id(uuid)','execute')
    or has_function_privilege('anon','public.pet_medical_id_link(uuid)','execute')
    or has_function_privilege('anon','public.revoke_pet_medical_id_link(uuid)','execute') then
    raise exception 'Signed-out access reaches more than the one link function';
  end if;
end $$;

-- The link is live: a change made after sharing is what the link shows.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"f0e0d0c0-b0a0-4000-8000-000000000041","role":"authenticated"}',true) is not null;
do $$
declare species text; pet uuid;
begin
  foreach species in array array['cat','dog'] loop
    pet := current_setting('petwell.medid_pet_' || species)::uuid;
    perform public.save_care_schedule(pet, jsonb_build_object('kind','med','title','Maropitant',
      'dose_portion','{"amount":"16 mg"}'::jsonb,'rrule','FREQ=DAILY',
      'start_local',(date_trunc('day', now() at time zone 'UTC') + interval '1 day 9 hours')::text,'timezone','UTC'));
  end loop;
end $$;
set local role anon;
select set_config('request.jwt.claims','',true) is not null;
do $$
declare species text;
begin
  foreach species in array array['cat','dog'] loop
    if not exists (select from jsonb_array_elements(
        public.get_shared_pet_medical_id(current_setting('petwell.medid_token_' || species))->'current_meds') m
        where m->>'name' = 'Maropitant') then
      raise exception '% link: a medication added after sharing is missing from the link', species;
    end if;
  end loop;
end $$;

-- Turning the link off kills it at once. Turning sharing on again makes a new one.
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"f0e0d0c0-b0a0-4000-8000-000000000041","role":"authenticated"}',true) is not null;
do $$
declare species text; pet uuid; fresh jsonb;
begin
  foreach species in array array['cat','dog'] loop
    pet := current_setting('petwell.medid_pet_' || species)::uuid;
    perform public.revoke_pet_medical_id_link(pet);
    if public.pet_medical_id_link(pet) is not null then raise exception '% link: still listed after it was turned off', species; end if;
    if not exists (select from public.pet_access_log where pet_id = pet and action = 'medical_id_link_revoked') then
      raise exception '% link: turning it off left no audit entry', species;
    end if;
    fresh := public.share_pet_medical_id(pet);
    if fresh->>'token' = current_setting('petwell.medid_token_' || species) then
      raise exception '% link: a new link reused the revoked token', species;
    end if;
    perform set_config('petwell.medid_fresh_' || species, fresh->>'token', true);
  end loop;
end $$;
set local role anon;
select set_config('request.jwt.claims','',true) is not null;
do $$
declare species text;
begin
  foreach species in array array['cat','dog'] loop
    if public.get_shared_pet_medical_id(current_setting('petwell.medid_token_' || species)) is not null then
      raise exception '% link: a revoked link is still readable', species;
    end if;
    if public.get_shared_pet_medical_id(current_setting('petwell.medid_fresh_' || species)) is null then
      raise exception '% link: the replacement link is not readable', species;
    end if;
  end loop;
end $$;

-- An expiry is optional, and honoured when one is set.
reset role;
update public.pet_medical_id_links set expires_at = now() - interval '1 minute'
  where token = current_setting('petwell.medid_fresh_cat');
set local role anon;
do $$
begin
  if public.get_shared_pet_medical_id(current_setting('petwell.medid_fresh_cat')) is not null then
    raise exception 'An expired link is still readable';
  end if;
  if public.get_shared_pet_medical_id(current_setting('petwell.medid_fresh_dog')) is null then
    raise exception 'A link with no expiry stopped working';
  end if;
end $$;

-- Deleting the pet takes the card and its link with it.
reset role;
delete from public.pet_profiles where id = current_setting('petwell.medid_pet_dog')::uuid;
do $$
begin
  if exists (select from public.pet_medical_ids where pet_id = current_setting('petwell.medid_pet_dog')::uuid)
    or exists (select from public.pet_medical_id_links where pet_id = current_setting('petwell.medid_pet_dog')::uuid) then
    raise exception 'A deleted pet left its Medical ID or link behind';
  end if;
end $$;
set local role anon;
do $$
begin
  if public.get_shared_pet_medical_id(current_setting('petwell.medid_fresh_dog')) is not null then
    raise exception 'The link of a deleted pet is still readable';
  end if;
end $$;

-- Deleting the account does the same. A second owner with no Care Circle is
-- used for this: Postgres re-checks foreign keys on rows written earlier in
-- the same transaction, so deleting an owner whose sitter joined inside this
-- test fails here in a way it does not once those rows are committed. (That
-- committed case was run by hand against this schema: the owner is deleted
-- and the card, the link and the memberships go with them.)
reset role;
insert into auth.users(id,email) values ('f0e0d0c0-b0a0-4000-8000-000000000045','petwell-medid-leaver@example.invalid');
set local role authenticated;
do $$
declare pet uuid;
begin
  perform set_config('request.jwt.claims', '{"sub":"f0e0d0c0-b0a0-4000-8000-000000000045","role":"authenticated"}', true);
  pet := (public.create_pet_with_conditions(jsonb_build_object('name','leaver medical id','species','cat'))->>'id')::uuid;
  perform public.save_pet_medical_id(pet, '{"owner_contacts":[{"name":"Lee","phone":"555-0122"}]}');
  perform set_config('petwell.medid_pet_leaver', pet::text, true);
  perform set_config('petwell.medid_token_leaver', public.share_pet_medical_id(pet)->>'token', true);
end $$;
set local role anon;
do $$
begin
  if public.get_shared_pet_medical_id(current_setting('petwell.medid_token_leaver'))->'owner_contacts'->0->>'phone' is distinct from '555-0122' then
    raise exception 'The link should be readable before the account is deleted';
  end if;
end $$;
reset role;
delete from auth.users where id = 'f0e0d0c0-b0a0-4000-8000-000000000045';
do $$
begin
  if exists (select from public.pet_medical_ids where pet_id = current_setting('petwell.medid_pet_leaver')::uuid)
    or exists (select from public.pet_medical_id_links where pet_id = current_setting('petwell.medid_pet_leaver')::uuid) then
    raise exception 'A deleted account left a Medical ID or its link behind';
  end if;
end $$;
set local role anon;
do $$
begin
  if public.get_shared_pet_medical_id(current_setting('petwell.medid_token_leaver')) is not null then
    raise exception 'The link of a deleted account is still readable';
  end if;
end $$;
reset role;
rollback;
select 'PASS: Medical ID live projections, validation, Care Circle visibility, signed-out link, revocation, expiry, and pet and account deletion, for cat and dog' as result;

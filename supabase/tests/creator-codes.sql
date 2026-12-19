-- Creator codes and the payout statement. Run after applying the migrations
-- (./scripts/run-sql-checks.sh creator-codes). All fixtures are rolled back.
--
-- What must hold:
--   * a code is checked without signing in, redeemed only when signed in, and
--     the first code an account redeems is the one that stays;
--   * an unknown or retired code attributes nobody, and says so without an error;
--   * nobody but the account itself can read its attribution, and no app user
--     can read the list of creators or the payment ledger;
--   * the statement pays the agreed share of what Petwell received, and only
--     that: 25% by default, for payments inside 12 months of the subscriber's
--     first payment, held for 30 days, with a refund taken off the quarter of
--     the payment it reverses when it arrives inside the hold and off the
--     quarter it arrives in when it arrives later;
--   * only an admin can read a statement;
--   * deleting an account removes its attribution and leaves the money on the
--     statement. The ledger never holds an account id, only a hash of one.
begin;
insert into auth.users(id,email) values
  ('f0e0d0c0-b0a0-4000-8000-000000000061','petwell-creator-admin@example.invalid'),
  ('f0e0d0c0-b0a0-4000-8000-000000000062','petwell-creator-alice@example.invalid'),
  ('f0e0d0c0-b0a0-4000-8000-000000000063','petwell-creator-bob@example.invalid'),
  ('f0e0d0c0-b0a0-4000-8000-000000000064','petwell-creator-carol@example.invalid');

-- The owner's side: make an admin and add three creators, one of them retired.
select set_config('request.jwt.claims','{"role":"service_role"}',true) is not null as as_service;
update public.profiles set is_admin = true where id = 'f0e0d0c0-b0a0-4000-8000-000000000061';
insert into public.creator_partners(id, name, code) values
  ('f0e0d0c0-b0a0-4000-8000-0000000000a1','Sample Creator','SAMPLE'),
  ('f0e0d0c0-b0a0-4000-8000-0000000000a2','Example Rescue','EXAMPLERESCUE');
insert into public.creator_partners(id, name, code, active) values
  ('f0e0d0c0-b0a0-4000-8000-0000000000a3','Retired Creator','RETIRED', false);
do $$
declare terms record;
begin
  select share_percent, term_months, hold_days into terms from public.creator_partners where code = 'SAMPLE';
  if terms.share_percent <> 25 or terms.term_months <> 12 or terms.hold_days <> 30 then
    raise exception 'A new creator must default to 25%% for 12 months with a 30-day hold, got % / % / %',
      terms.share_percent, terms.term_months, terms.hold_days;
  end if;
  -- A code is capitals and digits, three to twenty of them, and no two creators share one.
  begin
    insert into public.creator_partners(name, code) values ('Lowercase', 'ola2');
    raise exception 'A lowercase code was stored';
  exception when check_violation then null; end;
  begin
    insert into public.creator_partners(name, code) values ('Short', 'AB');
    raise exception 'A two-letter code was stored';
  exception when check_violation then null; end;
  begin
    insert into public.creator_partners(name, code) values ('Copy', 'SAMPLE');
    raise exception 'Two creators share a code';
  exception when unique_violation then null; end;
end $$;

-- ── Checking a code, signed out ──────────────────────────────────────────────
set local role anon;
select set_config('request.jwt.claims','',true) is not null as as_anon;
do $$
declare answer jsonb;
begin
  answer := public.check_creator_code('  sample ');
  if answer is distinct from '{"valid": true, "code": "SAMPLE", "name": "Sample Creator"}'::jsonb then
    raise exception 'A code must check out whatever its capitals or spacing, got %', answer;
  end if;
  if public.check_creator_code('NOPE') is distinct from '{"valid": false}'::jsonb
    or public.check_creator_code('RETIRED') is distinct from '{"valid": false}'::jsonb
    or public.check_creator_code('') is distinct from '{"valid": false}'::jsonb
    or public.check_creator_code(null) is distinct from '{"valid": false}'::jsonb
    or public.check_creator_code(repeat('A', 500)) is distinct from '{"valid": false}'::jsonb then
    raise exception 'An unknown, retired, empty or absurd code must simply be not valid';
  end if;
  begin
    perform public.redeem_creator_code('SAMPLE');
    raise exception 'Someone not signed in redeemed a code';
  exception when insufficient_privilege then null; end;
  begin
    perform public.my_creator_code();
    raise exception 'Someone not signed in asked for their code';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from public.creator_partners;
    raise exception 'Someone not signed in read the list of creators';
  exception when insufficient_privilege then null; end;
end $$;

-- ── Redeeming, signed in ─────────────────────────────────────────────────────
set local role authenticated;
do $$
declare
  alice constant text := '{"sub":"f0e0d0c0-b0a0-4000-8000-000000000062","role":"authenticated"}';
  bob constant text := '{"sub":"f0e0d0c0-b0a0-4000-8000-000000000063","role":"authenticated"}';
  answer jsonb; n int;
begin
  perform set_config('request.jwt.claims', alice, true);
  if public.my_creator_code() is not null then raise exception 'A new account already has a code'; end if;
  answer := public.redeem_creator_code(' sample ');
  if answer->>'status' is distinct from 'attributed' or answer->>'code' is distinct from 'SAMPLE'
    or answer->>'name' is distinct from 'Sample Creator' or answer->>'attributed_at' is null then
    raise exception 'Redeeming a code must attribute the account, got %', answer;
  end if;
  if public.my_creator_code()->>'code' is distinct from 'SAMPLE' then raise exception 'The account does not show its code'; end if;

  -- The first code stays. A second one changes nothing and says which code is held.
  answer := public.redeem_creator_code('EXAMPLERESCUE');
  if answer->>'status' is distinct from 'already' or answer->>'code' is distinct from 'SAMPLE' or answer->>'name' is distinct from 'Sample Creator' then
    raise exception 'A second code must not replace the first, got %', answer;
  end if;
  answer := public.redeem_creator_code('SAMPLE');
  if answer->>'status' is distinct from 'already' then raise exception 'Redeeming the same code twice must be harmless, got %', answer; end if;
  select count(*) into n from public.creator_attributions;
  if n <> 1 then raise exception 'Alice must see exactly her own attribution, saw %', n; end if;

  -- The account cannot rewrite or remove its own attribution, or write one directly.
  begin
    update public.creator_attributions set partner_id = 'f0e0d0c0-b0a0-4000-8000-0000000000a2';
    raise exception 'An account changed its own attribution';
  exception when insufficient_privilege then null; end;
  begin
    delete from public.creator_attributions;
    raise exception 'An account deleted its own attribution';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.creator_attributions(user_id, partner_id, code)
      values ('f0e0d0c0-b0a0-4000-8000-000000000062', 'f0e0d0c0-b0a0-4000-8000-0000000000a2', 'EXAMPLERESCUE');
    raise exception 'An account wrote an attribution directly';
  exception when insufficient_privilege then null; end;
  -- Nor can it see the creators, the terms, or anyone's payments.
  begin
    perform 1 from public.creator_partners;
    raise exception 'An account read the list of creators';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from public.subscription_payments;
    raise exception 'An account read the payment ledger';
  exception when insufficient_privilege then null; end;
  begin
    perform * from public.admin_creator_payouts('2026-10-01');
    raise exception 'An account that is not an admin read a statement';
  exception when insufficient_privilege then null; end;
  begin
    perform * from public.admin_creator_partners();
    raise exception 'An account that is not an admin listed the creators';
  exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claims', bob, true);
  select count(*) into n from public.creator_attributions;
  if n <> 0 then raise exception 'Bob can see % attributions that are not his', n; end if;
  if public.redeem_creator_code('NOPE')->>'status' is distinct from 'unknown'
    or public.redeem_creator_code('RETIRED')->>'status' is distinct from 'unknown'
    or public.redeem_creator_code('')->>'status' is distinct from 'unknown'
    or public.redeem_creator_code(null)->>'status' is distinct from 'unknown' then
    raise exception 'An unknown, retired or empty code must attribute nobody and raise nothing';
  end if;
  if public.my_creator_code() is not null then raise exception 'A refused code left an attribution behind'; end if;
  if public.redeem_creator_code('examplerescue')->>'code' is distinct from 'EXAMPLERESCUE' then raise exception 'Bob could not redeem a valid code'; end if;
end $$;
reset role;

-- ── The ledger and the statement ─────────────────────────────────────────────
-- Payments are written by the server only. These stand in for what the payment
-- webhook records. The statement is read as of 15 February 2027.
select set_config('request.jwt.claims','{"role":"service_role"}',true) is not null as as_service;
insert into public.subscription_payments(event_id, kind, subscriber_key, partner_id, transaction_id, gross_usd, proceeds_usd, occurred_at) values
  -- Alice, with Sample's code: three payments in the last quarter of 2026.
  ('a1','payment','k-alice','f0e0d0c0-b0a0-4000-8000-0000000000a1','tx-a1', 10.00,  8.50,'2026-10-10 12:00+00'),
  ('a2','payment','k-alice','f0e0d0c0-b0a0-4000-8000-0000000000a1','tx-a2', 10.00,  8.50,'2026-11-10 12:00+00'),
  ('a3','payment','k-alice','f0e0d0c0-b0a0-4000-8000-0000000000a1','tx-a3', 10.00,  8.50,'2026-12-28 12:00+00'),
  -- The December payment is refunded eight days later: inside the hold, so it comes off the same quarter.
  ('a3r','refund','k-alice','f0e0d0c0-b0a0-4000-8000-0000000000a1','tx-a3',-10.00, -8.50,'2027-01-05 12:00+00'),
  -- The October payment is refunded four months later: after the hold, so it comes off the quarter it arrives in.
  ('a1r','refund','k-alice','f0e0d0c0-b0a0-4000-8000-0000000000a1','tx-a1',-10.00, -8.50,'2027-02-10 12:00+00'),
  -- Carol used no code. Her payment belongs to no creator.
  ('c1','payment','k-carol',null,'tx-c1', 20.00, 17.00,'2026-10-15 12:00+00'),
  -- Bob, with Example Rescue's code: one yearly payment in December, one in February that is still inside the hold.
  ('b1','payment','k-bob','f0e0d0c0-b0a0-4000-8000-0000000000a2','tx-b1', 50.00, 35.00,'2026-12-20 12:00+00'),
  ('b2','payment','k-bob','f0e0d0c0-b0a0-4000-8000-0000000000a2','tx-b2', 50.00, 35.00,'2027-02-01 12:00+00'),
  -- A subscriber of more than one year: the term has run out.
  ('o1','payment','k-old','f0e0d0c0-b0a0-4000-8000-0000000000a1','tx-o1', 10.00,  8.50,'2025-09-01 12:00+00'),
  ('o2','payment','k-old','f0e0d0c0-b0a0-4000-8000-0000000000a1','tx-o2', 10.00,  8.50,'2026-10-05 12:00+00'),
  -- The edge of the term: 12 months after 20 October 2025.
  ('e1','payment','k-edge','f0e0d0c0-b0a0-4000-8000-0000000000a1','tx-e1', 10.00,  8.50,'2025-10-20 00:00+00'),
  ('e2','payment','k-edge','f0e0d0c0-b0a0-4000-8000-0000000000a1','tx-e2', 10.00,  8.50,'2026-10-19 23:59+00'),
  ('e3','payment','k-edge','f0e0d0c0-b0a0-4000-8000-0000000000a1','tx-e3', 10.00,  8.50,'2026-10-20 00:00+00'),
  -- A payment the store reported no proceeds for. It is counted, flagged, and earns nothing until that is known.
  ('n1','payment','k-np','f0e0d0c0-b0a0-4000-8000-0000000000a2','tx-n1',  9.99, null,'2026-11-01 12:00+00');
do $$
begin
  -- A retried delivery carries the same event id, and the ledger takes each event once.
  begin
    insert into public.subscription_payments(event_id, kind, subscriber_key, gross_usd, occurred_at) values ('a1','payment','k-alice', 10.00, now());
    raise exception 'The same event was recorded twice';
  exception when unique_violation then null; end;
  -- A payment is money in and a refund is money out. Nothing else is recorded.
  begin
    insert into public.subscription_payments(event_id, kind, subscriber_key, gross_usd, occurred_at) values ('bad1','payment','k', -1.00, now());
    raise exception 'A negative payment was recorded';
  exception when check_violation then null; end;
  begin
    insert into public.subscription_payments(event_id, kind, subscriber_key, gross_usd, occurred_at) values ('bad2','refund','k', 1.00, now());
    raise exception 'A positive refund was recorded';
  exception when check_violation then null; end;
  -- One attribution per account, even for the server.
  begin
    insert into public.creator_attributions(user_id, partner_id, code, share_percent, term_months, hold_days)
      values ('f0e0d0c0-b0a0-4000-8000-000000000062', 'f0e0d0c0-b0a0-4000-8000-0000000000a2', 'EXAMPLERESCUE', 25, 12, 30);
    raise exception 'An account was attributed twice';
  exception when unique_violation then null; end;
end $$;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"f0e0d0c0-b0a0-4000-8000-000000000061","role":"authenticated"}',true) is not null as as_admin;
do $$
declare
  as_of constant timestamptz := '2027-02-15 00:00+00';
  sample record; rescue record; retired record; n int;
begin
  -- The last quarter of 2026.
  -- Check the three fixtures even when the database already has unrelated creators.
  select count(*) into n from public.admin_creator_payouts('2026-10-01', as_of)
    where code in ('SAMPLE', 'EXAMPLERESCUE', 'RETIRED');
  if n <> 3 then raise exception 'A statement lists every creator, earning or not: expected 3 rows, got %', n; end if;
  select * into sample from public.admin_creator_payouts('2026-10-01', as_of) where code = 'SAMPLE';
  -- Counted: Alice's three payments and the edge subscriber's last payment inside the term. The December
  -- refund comes off here. Not counted: the old subscriber, the payment on the day the term ended, and
  -- the late refund, which belongs to the next quarter.
  if sample.subscribers <> 2 or sample.payments_usd <> 40.00 or sample.refunds_usd <> -10.00
    or sample.settled_proceeds_usd <> 25.50 or sample.held_proceeds_usd <> 0 or sample.payable_usd <> 6.38 or sample.held_usd <> 0
    or sample.unpriced_payments <> 0 or sample.share_percent <> 25 or sample.name <> 'Sample Creator' then
    raise exception 'Sample, Q4 2026: %', row_to_json(sample);
  end if;
  select * into rescue from public.admin_creator_payouts('2026-10-01', as_of) where code = 'EXAMPLERESCUE';
  if rescue.subscribers <> 2 or rescue.payments_usd <> 59.99 or rescue.refunds_usd <> 0
    or rescue.settled_proceeds_usd <> 35.00 or rescue.payable_usd <> 8.75 or rescue.held_usd <> 0 or rescue.unpriced_payments <> 1 then
    raise exception 'Example Rescue, Q4 2026: %', row_to_json(rescue);
  end if;
  select * into retired from public.admin_creator_payouts('2026-10-01', as_of) where code = 'RETIRED';
  if retired.subscribers <> 0 or retired.payments_usd <> 0 or retired.payable_usd <> 0 or retired.held_usd <> 0 then
    raise exception 'A creator with no subscribers must read as zero: %', row_to_json(retired);
  end if;

  -- Any date inside a quarter names that quarter.
  select * into sample from public.admin_creator_payouts('2026-11-17', as_of) where code = 'SAMPLE';
  if sample.payable_usd <> 6.38 then raise exception 'A date inside the quarter must give the same statement, got %', sample.payable_usd; end if;

  -- A statement read as of a moment knows only what had happened by then. On 1 January the December
  -- payment is on hold and its refund has not happened yet.
  select * into sample from public.admin_creator_payouts('2026-10-01', '2027-01-01 00:00+00') where code = 'SAMPLE';
  if sample.payments_usd <> 40.00 or sample.refunds_usd <> 0 or sample.settled_proceeds_usd <> 25.50 or sample.held_proceeds_usd <> 8.50
    or sample.payable_usd <> 6.38 or sample.held_usd <> 2.13 then
    raise exception 'Sample, Q4 2026 read on 1 January: %', row_to_json(sample);
  end if;
  -- On 10 January the refund has arrived while the payment is still on hold. The two cancel inside the
  -- held amount: money that was refunded before it was ever payable is not shown as held, and it is
  -- not taken off what is already payable either.
  select * into sample from public.admin_creator_payouts('2026-10-01', '2027-01-10 00:00+00') where code = 'SAMPLE';
  if sample.refunds_usd <> -10.00 or sample.settled_proceeds_usd <> 25.50 or sample.held_proceeds_usd <> 0 or sample.payable_usd <> 6.38 or sample.held_usd <> 0 then
    raise exception 'Sample, Q4 2026 read on 10 January: a refund of a held payment cancels it where it stands: %', row_to_json(sample);
  end if;
  -- And the late refund is not on the next quarter's statement before it happens.
  select * into sample from public.admin_creator_payouts('2027-01-01', '2027-02-01 00:00+00') where code = 'SAMPLE';
  if sample.refunds_usd <> 0 or sample.settled_proceeds_usd <> 0 or sample.payable_usd <> 0 then
    raise exception 'Sample, Q1 2027 read on 1 February: the refund of 10 February has not happened: %', row_to_json(sample);
  end if;

  -- The first quarter of 2027, read on the same day: Alice's late refund comes off, and Bob's
  -- February payment is still inside its 30 days.
  select * into sample from public.admin_creator_payouts('2027-01-01', as_of) where code = 'SAMPLE';
  if sample.subscribers <> 0 or sample.payments_usd <> 0 or sample.refunds_usd <> -10.00 or sample.settled_proceeds_usd <> -8.50 or sample.payable_usd <> -2.13 then
    raise exception 'Sample, Q1 2027: a refund after the hold comes off the quarter it arrives in: %', row_to_json(sample);
  end if;
  select * into rescue from public.admin_creator_payouts('2027-01-01', as_of) where code = 'EXAMPLERESCUE';
  if rescue.subscribers <> 1 or rescue.payments_usd <> 50.00 or rescue.settled_proceeds_usd <> 0 or rescue.held_proceeds_usd <> 35.00
    or rescue.payable_usd <> 0 or rescue.held_usd <> 8.75 then
    raise exception 'Example Rescue, Q1 2027 on 15 February: the payment is on hold: %', row_to_json(rescue);
  end if;
  -- Thirty days after the payment, to the second, it is payable.
  select * into rescue from public.admin_creator_payouts('2027-01-01', '2027-03-03 11:59:59+00') where code = 'EXAMPLERESCUE';
  if rescue.payable_usd <> 0 or rescue.held_usd <> 8.75 then raise exception 'A payment was released a second early: %', row_to_json(rescue); end if;
  select * into rescue from public.admin_creator_payouts('2027-01-01', '2027-03-03 12:00:00+00') where code = 'EXAMPLERESCUE';
  if rescue.payable_usd <> 8.75 or rescue.held_usd <> 0 then raise exception 'A payment was not released after its 30 days: %', row_to_json(rescue); end if;

  -- The list of creators, for the admin, with how many accounts hold each code.
  select count(*) into n from public.admin_creator_partners()
    where code in ('SAMPLE', 'EXAMPLERESCUE', 'RETIRED');
  if n <> 3 then raise exception 'The admin must see all three creators, saw %', n; end if;
  if (select subscribers from public.admin_creator_partners() where code = 'SAMPLE') <> 1
    or (select active from public.admin_creator_partners() where code = 'RETIRED') then
    raise exception 'The creator list is wrong';
  end if;
end $$;
reset role;

-- Updating the offer applies to future referrals only, including the hold.
select set_config('request.jwt.claims','{"role":"service_role"}',true) is not null as as_service;
update public.creator_partners set share_percent = 50, hold_days = 60 where code = 'EXAMPLERESCUE';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"f0e0d0c0-b0a0-4000-8000-000000000061","role":"authenticated"}',true) is not null as as_admin;
do $$
declare rescue record;
begin
  select * into rescue from public.admin_creator_payouts('2026-10-01', '2027-02-15 00:00+00') where code = 'EXAMPLERESCUE';
  if rescue.payable_usd <> 8.75 or rescue.held_usd <> 0 or rescue.share_percent <> 50
    or rescue.included_hold_days <> 30 then
    raise exception 'New terms changed a prior commission or hold: %', row_to_json(rescue);
  end if;
end $$;
reset role;

-- ── Refunds the store reported unevenly ──────────────────────────────────────
-- The store may say what it kept on a payment and not on its refund, or the other way round. A refund
-- takes back what its payment earned, no more and no less, whichever of the two was reported.
select set_config('request.jwt.claims','{"role":"service_role"}',true) is not null as as_service;
insert into public.creator_partners(id, name, code) values ('f0e0d0c0-b0a0-4000-8000-0000000000a4','Edge Cases','EDGE');
insert into public.subscription_payments(event_id, kind, subscriber_key, partner_id, transaction_id, gross_usd, proceeds_usd, occurred_at) values
  -- Proceeds on the payment, none on its refund: the refund takes back all the payment earned.
  ('x1', 'payment','k-x1','f0e0d0c0-b0a0-4000-8000-0000000000a4','tx-x1', 10.00,  8.50,'2026-11-01 12:00+00'),
  ('x1r','refund', 'k-x1','f0e0d0c0-b0a0-4000-8000-0000000000a4','tx-x1',-10.00,  null,'2026-11-05 12:00+00'),
  -- None on the payment, some on its refund: the payment earned nothing, so the refund takes nothing back.
  ('x2', 'payment','k-x2','f0e0d0c0-b0a0-4000-8000-0000000000a4','tx-x2', 10.00,  null,'2026-11-02 12:00+00'),
  ('x2r','refund', 'k-x2','f0e0d0c0-b0a0-4000-8000-0000000000a4','tx-x2',-10.00, -8.50,'2026-11-06 12:00+00'),
  -- A quarter of a payment refunded, with nothing reported on the refund: it takes back a quarter of what the payment earned.
  ('x3', 'payment','k-x3','f0e0d0c0-b0a0-4000-8000-0000000000a4','tx-x3', 20.00, 17.00,'2026-11-03 12:00+00'),
  ('x3r','refund', 'k-x3','f0e0d0c0-b0a0-4000-8000-0000000000a4','tx-x3', -5.00,  null,'2026-11-07 12:00+00');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"f0e0d0c0-b0a0-4000-8000-000000000061","role":"authenticated"}',true) is not null as as_admin;
do $$
declare edge record;
begin
  select * into edge from public.admin_creator_payouts('2026-10-01', '2027-02-15 00:00+00') where code = 'EDGE';
  -- 8.50 - 8.50, then 0 - 0, then 17.00 - 4.25.
  if edge.subscribers <> 3 or edge.payments_usd <> 40.00 or edge.refunds_usd <> -25.00
    or edge.settled_proceeds_usd <> 12.75 or edge.payable_usd <> 3.19 or edge.unpriced_payments <> 1 then
    raise exception 'A refund must take back what its payment earned, whichever of the two the store reported on: %', row_to_json(edge);
  end if;
end $$;
reset role;

-- ── Deleting an account ──────────────────────────────────────────────────────
select set_config('request.jwt.claims','{"role":"service_role"}',true) is not null as as_service;
delete from auth.users where id = 'f0e0d0c0-b0a0-4000-8000-000000000062';
do $$
declare n int;
begin
  select count(*) into n from public.creator_attributions where user_id = 'f0e0d0c0-b0a0-4000-8000-000000000062';
  if n <> 0 then raise exception 'A deleted account kept its attribution'; end if;
  select count(*) into n from public.subscription_payments where subscriber_key = 'k-alice';
  if n <> 5 then raise exception 'Deleting an account removed payments from the ledger: % left', n; end if;
  -- The ledger was never given the account's id, so there is nothing in it to point back.
  select count(*) into n from information_schema.columns
    where table_schema = 'public' and table_name = 'subscription_payments'
      and (column_name ~ '(^|_)(user|owner|account|profile)(_|$)' or data_type = 'uuid' and column_name not in ('id', 'partner_id'));
  if n <> 0 then raise exception 'The payment ledger has a column that could hold an account id'; end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"f0e0d0c0-b0a0-4000-8000-000000000061","role":"authenticated"}',true) is not null as as_admin;
do $$
declare sample record;
begin
  select * into sample from public.admin_creator_payouts('2026-10-01', '2027-02-15 00:00+00') where code = 'SAMPLE';
  if sample.payable_usd <> 6.38 or sample.subscribers <> 2 then
    raise exception 'Deleting a subscriber''s account changed what the creator is owed: %', row_to_json(sample);
  end if;
end $$;
reset role;

-- A delayed purchase links a prior refund without replacing its event.
insert into public.creator_partners(id, name, code)
  values ('f0e0d0c0-b0a0-4000-8000-0000000000a5', 'Pilot Creator', 'PILOT');
insert into public.subscription_payments(event_id, kind, subscriber_key, store, transaction_id, gross_usd, occurred_at)
  values ('pilot-refund', 'refund', 'k-pilot', 'APP_STORE', 'pilot-1', -10, '2026-08-10T12:00:00Z');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"f0e0d0c0-b0a0-4000-8000-000000000061","role":"authenticated"}',true);
do $$
begin
  if (select unmatched_adjustments from public.admin_creator_payouts('2026-07-01', '2026-11-01T00:00:00Z')
    where code = 'PILOT') <> 1 then raise exception 'A missing purchase did not flag the statement'; end if;
end $$;
reset role;

insert into public.subscription_payments(event_id, kind, subscriber_key, partner_id, store, transaction_id, gross_usd, proceeds_usd, occurred_at)
  values ('pilot-buy', 'payment', 'k-pilot', 'f0e0d0c0-b0a0-4000-8000-0000000000a5', 'APP_STORE', 'pilot-1', 10, 8, '2026-04-01T12:00:00Z');
insert into public.creator_payout_payments(partner_id, quarter_start, paid_usd, paid_at, payment_reference)
  values ('f0e0d0c0-b0a0-4000-8000-0000000000a5', '2026-04-01', 2, '2026-07-31T12:00:00Z', 'fixture-payout-1');
update public.creator_partners set share_percent = 50, term_months = 4, hold_days = 60 where code = 'PILOT';
insert into public.subscription_payments(event_id, kind, subscriber_key, partner_id, store, transaction_id, gross_usd, proceeds_usd, occurred_at)
  values ('pilot-next', 'payment', 'k-pilot', 'f0e0d0c0-b0a0-4000-8000-0000000000a5', 'APP_STORE', 'pilot-2', 20, 16, '2026-10-01T12:00:00Z');
insert into public.subscription_payments(event_id, kind, subscriber_key, store, transaction_id, gross_usd, occurred_at)
  values ('pilot-reversal', 'refund_reversal', 'k-pilot', 'APP_STORE', 'pilot-1', 10, '2026-12-20T12:00:00Z'),
         ('pilot-reversal-extra', 'refund_reversal', 'k-pilot', 'APP_STORE', 'pilot-1', 10, '2026-12-21T12:00:00Z');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"f0e0d0c0-b0a0-4000-8000-000000000061","role":"authenticated"}',true);
do $$
declare pilot record;
begin
  select * into pilot from public.admin_creator_payouts('2026-04-01', '2027-02-01T00:00:00Z') where code = 'PILOT';
  if pilot.payable_usd <> 2 or pilot.paid_usd <> 2 or pilot.balance_usd <> 0 then
    raise exception 'The recorded payout or original $2 commission changed: %', row_to_json(pilot);
  end if;
  select * into pilot from public.admin_creator_payouts('2026-07-01', '2027-02-01T00:00:00Z') where code = 'PILOT';
  if pilot.refunds_usd <> -10 or pilot.balance_usd <> -2 or pilot.unmatched_adjustments <> 0 then
    raise exception 'The late refund did not link to the original purchase: %', row_to_json(pilot);
  end if;
  select * into pilot from public.admin_creator_payouts('2026-10-01', '2026-12-10T00:00:00Z') where code = 'PILOT';
  if pilot.payable_usd <> 4 or pilot.prior_balance_usd <> -2 or pilot.balance_usd <> 2 then
    raise exception 'The next quarter did not offset the refund using the original terms: %', row_to_json(pilot);
  end if;
  select * into pilot from public.admin_creator_payouts('2026-10-01', '2027-02-01T00:00:00Z') where code = 'PILOT';
  if pilot.refunds_reversed_usd <> 10 or pilot.balance_usd <> 4 then
    raise exception 'The reversal must restore the exact original commission at most once: %', row_to_json(pilot);
  end if;
end $$;
reset role;
rollback;
select 'PASS: creator codes are checked signed out, redeemed once, private, and paid at the agreed share inside the term, after the hold, net of refunds' as result;

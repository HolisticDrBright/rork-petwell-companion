-- Creator codes: who sent a subscriber, and what that creator is owed.
--
-- THE ARRANGEMENT
-- A creator or a rescue is given a code. Someone they send to Petwell enters it
-- when creating an account, or later on the Pro screen. Petwell then pays the
-- creator a share of what it receives from that person's Pro payments: 25% by
-- default, of the amount left after the store's commission, tax and refunds,
-- for the first 24 months from the subscriber's first payment. Each creator's
-- row holds their own share, term and hold, so one creator can be on other
-- terms without touching anyone else's.
--
-- THREE TABLES
--   creator_partners      the creators, their codes and their terms
--   creator_attributions  which account holds which code. One row per account,
--                         written once: the first code an account redeems is
--                         the one it keeps
--   subscription_payments every payment and refund the store reports, with the
--                         creator it is credited to. Written only by the
--                         payment webhook
--
-- WHAT THE LEDGER DOES NOT HOLD
-- No account id, no email, no name. A subscriber is told apart from the next
-- by a one-way hash of the account id, so the statement can count subscribers
-- and find each one's first payment. Deleting an account removes its
-- attribution and leaves the money on the statement. The hash cannot be turned
-- back into an id. Someone who already holds an id could work out its hash, so
-- treat the ledger as pseudonymous, not anonymous.
--
-- WHO CAN SEE WHAT
-- An account can read its own attribution, which is what its data export
-- uses. Nobody using the app can read the creators, their terms or the ledger.
-- An admin reads the statement through a function. The webhook writes the
-- ledger as the service role.

create table public.creator_partners (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  -- Capitals and digits only, so a code reads the same aloud, typed and on a poster.
  code text not null unique check (code ~ '^[A-Z0-9]{3,20}$'),
  share_percent numeric(5,2) not null default 25 check (share_percent > 0 and share_percent <= 100),
  term_months integer not null default 24 check (term_months between 1 and 120),
  hold_days integer not null default 30 check (hold_days between 0 and 180),
  -- Turned off, a code stops taking new accounts. The accounts that already hold it still count.
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.creator_attributions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  partner_id uuid not null references public.creator_partners(id),
  -- The code as it stood when it was redeemed, so the account's own export reads without a lookup.
  code text not null,
  attributed_at timestamptz not null default now()
);
create index creator_attributions_partner on public.creator_attributions(partner_id);

create table public.subscription_payments (
  id uuid primary key default gen_random_uuid(),
  -- The store event's own id. A delivery that is retried carries the same one, so it is recorded once.
  event_id text not null unique,
  kind text not null check (kind in ('payment', 'refund')),
  subscriber_key text not null check (char_length(subscriber_key) between 1 and 128),
  partner_id uuid references public.creator_partners(id),
  store text,
  product_id text,
  transaction_id text,
  original_transaction_id text,
  -- What the subscriber paid, in US dollars. Negative for a refund.
  gross_usd numeric(12,2) not null,
  -- What Petwell receives of it, after the store's commission and tax as the
  -- store reports them. Null when the store did not report them: the statement
  -- counts such a payment and pays nothing on it until the figure is filled in.
  proceeds_usd numeric(12,2),
  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),
  check ((kind = 'payment' and gross_usd > 0) or (kind = 'refund' and gross_usd < 0))
);
create index subscription_payments_partner on public.subscription_payments(partner_id, occurred_at);
create index subscription_payments_subscriber on public.subscription_payments(subscriber_key, occurred_at);
create index subscription_payments_transaction on public.subscription_payments(transaction_id);

alter table public.creator_partners enable row level security;
alter table public.creator_attributions enable row level security;
alter table public.subscription_payments enable row level security;
revoke all on public.creator_partners, public.creator_attributions, public.subscription_payments from public, anon, authenticated;
-- An account reads its own attribution and nothing else. Every write goes
-- through private.redeem_creator_code, which is what makes the first code stay.
grant select on public.creator_attributions to authenticated;
create policy creator_attribution_own_read on public.creator_attributions for select to authenticated
  using (user_id = (select auth.uid()));
-- creator_partners and subscription_payments have no policy and no grant to
-- app users on purpose. The payment webhook reads and writes as the service role.
grant select on public.creator_partners, public.creator_attributions to service_role;
grant select, insert on public.subscription_payments to service_role;
-- The webhook also asks whether an account still exists, which it reads from profiles.
grant select on public.profiles to service_role;

-- ── Codes ────────────────────────────────────────────────────────────────────

-- A code as it is stored, whatever was typed: "sample", " SAMPLE " and "s-a-m-p-l-e" are all SAMPLE.
create function private.creator_code_canonical(p_code text) returns text
language sql immutable security invoker set search_path = '' as $$
  select upper(regexp_replace(coalesce(left(p_code, 200), ''), '[^A-Za-z0-9]', '', 'g'));
$$;

-- The first code stays. A second one changes nothing, and the answer says
-- which code the account holds. An unknown or retired code attributes nobody.
create function private.redeem_creator_code(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me constant uuid := auth.uid();
  wanted public.creator_partners;
  held record;
  fresh boolean := false;
begin
  if me is null then raise insufficient_privilege; end if;
  select * into wanted from public.creator_partners p
    where p.active and p.code = private.creator_code_canonical(p_code);
  if found then
    insert into public.creator_attributions (user_id, partner_id, code)
      values (me, wanted.id, wanted.code)
      on conflict (user_id) do nothing;
    fresh := found;
  end if;
  select a.attributed_at, p.code, p.name into held
    from public.creator_attributions a join public.creator_partners p on p.id = a.partner_id
    where a.user_id = me;
  if not found then return jsonb_build_object('status', 'unknown'); end if;
  return jsonb_build_object(
    'status', case when fresh then 'attributed' else 'already' end,
    'code', held.code, 'name', held.name, 'attributed_at', held.attributed_at);
end;
$$;

create function private.my_creator_code() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('code', p.code, 'name', p.name, 'attributed_at', a.attributed_at)
    from public.creator_attributions a join public.creator_partners p on p.id = a.partner_id
    where a.user_id = auth.uid();
$$;

-- ── The statement ────────────────────────────────────────────────────────────
--
-- One row per creator for one calendar quarter (UTC), as things stood at
-- p_as_of. The rules, in the order they are applied:
--
--   1. Only what had happened by p_as_of is on the statement.
--   2. Only lines credited to the creator count. The webhook credits a payment
--      when the subscriber already held the creator's code as they paid.
--   3. A refund is judged by the payment it reverses, found by the store's
--      transaction id. If that payment is not on file it is judged by itself.
--   4. A line counts only inside the term: within term_months of the
--      subscriber's first payment to Petwell, whoever it was credited to.
--   5. A refund that arrives inside the hold comes off the quarter of the
--      payment it reverses, so the two are netted before anything is paid. One
--      that arrives later comes off the quarter it arrives in.
--   6. A payment is payable once hold_days have passed since it was made.
--      Until then it is shown as held. A refund that arrived inside the hold
--      is released with its payment, so the two cancel wherever the payment
--      stands. A later refund comes off what is payable at once.
--   7. The creator's share is share_percent of proceeds: what Petwell receives
--      after the store's commission and tax. A payment the store reported no
--      proceeds for is counted and earns nothing until that is filled in.
--   8. A refund takes back what its payment earned, no more and no less. If
--      the store reported no proceeds for the refund, they are worked out from
--      the payment's, in proportion to the amount refunded. If it reported
--      none for the payment, the payment earned nothing and the refund takes
--      nothing back.
create function private.creator_payouts(p_quarter_start date, p_as_of timestamptz)
returns table (
  code text, name text, share_percent numeric, term_months integer, hold_days integer, active boolean,
  subscribers bigint, payments_usd numeric, refunds_usd numeric,
  settled_proceeds_usd numeric, held_proceeds_usd numeric,
  payable_usd numeric, held_usd numeric, unpriced_payments bigint
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not private.is_admin() then raise insufficient_privilege; end if;
  return query
  with bounds as (
    select (date_trunc('quarter', p_quarter_start::timestamp) at time zone 'UTC') as q_start,
           ((date_trunc('quarter', p_quarter_start::timestamp) + interval '3 months') at time zone 'UTC') as q_end
  ),
  first_paid as (
    select sp.subscriber_key, min(sp.occurred_at) as first_paid_at
      from public.subscription_payments sp
     where sp.kind = 'payment'
     group by sp.subscriber_key
  ),
  lines as (
    select sp.kind, sp.subscriber_key, sp.gross_usd, sp.occurred_at, sp.partner_id,
           case
             when sp.kind = 'payment' or reversed.occurred_at is null then sp.proceeds_usd
             when reversed.proceeds_usd is null then 0
             else coalesce(sp.proceeds_usd, round(reversed.proceeds_usd * sp.gross_usd / reversed.gross_usd, 2))
           end as proceeds_usd,
           cp.term_months as line_term_months, cp.hold_days as line_hold_days,
           fp.first_paid_at, reversed.occurred_at as reversed_at
      from public.subscription_payments sp
      join public.creator_partners cp on cp.id = sp.partner_id
      left join first_paid fp on fp.subscriber_key = sp.subscriber_key
      left join lateral (
        select o.occurred_at, o.proceeds_usd, o.gross_usd
          from public.subscription_payments o
         where sp.kind = 'refund' and o.kind = 'payment' and o.transaction_id = sp.transaction_id
         order by o.occurred_at
         limit 1
      ) reversed on true
     where sp.occurred_at <= p_as_of
  ),
  -- A day of the hold is 24 hours, so the hold ends at the time of day the payment was made.
  timed as (
    select l.*,
           l.reversed_at is not null
             and l.occurred_at <= l.reversed_at + make_interval(hours => 24 * l.line_hold_days) as with_its_payment
      from lines l
  ),
  placed as (
    select t.*,
           coalesce(t.reversed_at, t.occurred_at) as term_at,
           case when t.with_its_payment then t.reversed_at else t.occurred_at end as statement_at,
           case when t.kind = 'payment' then t.occurred_at + make_interval(hours => 24 * t.line_hold_days)
                when t.with_its_payment then t.reversed_at + make_interval(hours => 24 * t.line_hold_days)
                else t.occurred_at end as release_at
      from timed t
  ),
  counted as (
    select p.*
      from placed p cross join bounds b
     where p.statement_at >= b.q_start and p.statement_at < b.q_end
       and (p.first_paid_at is null
         or p.term_at < ((p.first_paid_at at time zone 'UTC') + make_interval(months => p.line_term_months)) at time zone 'UTC')
  ),
  totals as (
    select c.partner_id,
           count(distinct c.subscriber_key) filter (where c.kind = 'payment') as subscribers,
           coalesce(sum(c.gross_usd) filter (where c.kind = 'payment'), 0) as payments_usd,
           coalesce(sum(c.gross_usd) filter (where c.kind = 'refund'), 0) as refunds_usd,
           coalesce(sum(coalesce(c.proceeds_usd, 0)) filter (where c.release_at <= p_as_of), 0) as settled,
           coalesce(sum(coalesce(c.proceeds_usd, 0)) filter (where c.release_at > p_as_of), 0) as held,
           count(*) filter (where c.kind = 'payment' and c.proceeds_usd is null) as unpriced
      from counted c
     group by c.partner_id
  )
  select cp.code, cp.name, cp.share_percent, cp.term_months, cp.hold_days, cp.active,
         coalesce(t.subscribers, 0)::bigint,
         coalesce(t.payments_usd, 0)::numeric,
         coalesce(t.refunds_usd, 0)::numeric,
         coalesce(t.settled, 0)::numeric,
         coalesce(t.held, 0)::numeric,
         round(coalesce(t.settled, 0) * cp.share_percent / 100, 2),
         round(coalesce(t.held, 0) * cp.share_percent / 100, 2),
         coalesce(t.unpriced, 0)::bigint
    from public.creator_partners cp
    left join totals t on t.partner_id = cp.id
   order by cp.name, cp.code;
end;
$$;

-- The creators, for the admin: their codes, their terms, and how many accounts hold each code.
create function private.creator_partner_list()
returns table (code text, name text, share_percent numeric, term_months integer, hold_days integer, active boolean, subscribers bigint, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not private.is_admin() then raise insufficient_privilege; end if;
  return query
  select cp.code, cp.name, cp.share_percent, cp.term_months, cp.hold_days, cp.active,
         (select count(*) from public.creator_attributions a where a.partner_id = cp.id)::bigint,
         cp.created_at
    from public.creator_partners cp
   order by cp.name, cp.code;
end;
$$;

-- ── API surface ──────────────────────────────────────────────────────────────

-- The one function someone who is not signed in can call: is this a code, and
-- whose is it. It is how the sign-up form catches a mistyped code before the
-- account exists. Codes are public by nature, so this gives nothing away.
create function public.check_creator_code(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select jsonb_build_object('valid', true, 'code', p.code, 'name', p.name)
       from public.creator_partners p
      where p.active and p.code = private.creator_code_canonical(p_code)),
    jsonb_build_object('valid', false));
$$;
create function public.redeem_creator_code(p_code text) returns jsonb
language sql security invoker set search_path = '' as $$
  select private.redeem_creator_code(p_code);
$$;
create function public.my_creator_code() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select private.my_creator_code();
$$;
create function public.admin_creator_payouts(p_quarter_start date, p_as_of timestamptz default now())
returns table (
  code text, name text, share_percent numeric, term_months integer, hold_days integer, active boolean,
  subscribers bigint, payments_usd numeric, refunds_usd numeric,
  settled_proceeds_usd numeric, held_proceeds_usd numeric,
  payable_usd numeric, held_usd numeric, unpriced_payments bigint
)
language sql stable security invoker set search_path = '' as $$
  select * from private.creator_payouts(p_quarter_start, p_as_of);
$$;
create function public.admin_creator_partners()
returns table (code text, name text, share_percent numeric, term_months integer, hold_days integer, active boolean, subscribers bigint, created_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select * from private.creator_partner_list();
$$;

revoke all on function
  private.creator_code_canonical(text), private.redeem_creator_code(text), private.my_creator_code(),
  private.creator_payouts(date, timestamptz), private.creator_partner_list(),
  public.check_creator_code(text), public.redeem_creator_code(text), public.my_creator_code(),
  public.admin_creator_payouts(date, timestamptz), public.admin_creator_partners()
  from public, anon, authenticated;
grant execute on function
  private.redeem_creator_code(text), private.my_creator_code(),
  private.creator_payouts(date, timestamptz), private.creator_partner_list(),
  public.redeem_creator_code(text), public.my_creator_code(),
  public.admin_creator_payouts(date, timestamptz), public.admin_creator_partners()
  to authenticated;
grant execute on function public.check_creator_code(text) to anon, authenticated;

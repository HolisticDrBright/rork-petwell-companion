-- Creator codes: who sent a subscriber, and what that creator is owed.
--
-- THE ARRANGEMENT
-- A creator or a rescue is given a code. Someone they send to Petwell enters it
-- when creating an account, or later on the Pro screen. Petwell then pays the
-- creator a share of what it receives from that person's Pro payments: 25% by
-- default, of the amount left after the store's commission, tax and refunds,
-- for the first 12 months from the subscriber's first payment. A referral
-- keeps the terms that applied when its code was redeemed.
--
-- TABLES
--   creator_partners      the creators, their codes and their terms
--   creator_attributions  which account holds which code. One row per account,
--                         written once: the first code an account redeems is
--                         the one it keeps
--   subscription_payments payments, refunds and refund reversals reported by
--                         the store
--   creator_payout_payments actual payouts confirmed by the operator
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
  term_months integer not null default 12 check (term_months between 1 and 120),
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
  share_percent numeric(5,2) not null check (share_percent > 0 and share_percent <= 100),
  term_months integer not null check (term_months between 1 and 120),
  hold_days integer not null check (hold_days between 0 and 180),
  attributed_at timestamptz not null default now()
);
create index creator_attributions_partner on public.creator_attributions(partner_id);

create table public.subscription_payments (
  id uuid primary key default gen_random_uuid(),
  -- The store event's own id. A delivery that is retried carries the same one, so it is recorded once.
  event_id text not null unique,
  kind text not null check (kind in ('payment', 'refund', 'refund_reversal')),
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
  share_percent numeric(5,2) check (share_percent > 0 and share_percent <= 100),
  term_months integer check (term_months between 1 and 120),
  hold_days integer check (hold_days between 0 and 180),
  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),
  check ((kind in ('payment', 'refund_reversal') and gross_usd > 0) or (kind = 'refund' and gross_usd < 0)),
  check (kind <> 'payment' or partner_id is null or
    (share_percent is not null and term_months is not null and hold_days is not null))
);
create index subscription_payments_partner on public.subscription_payments(partner_id, occurred_at);
create index subscription_payments_subscriber on public.subscription_payments(subscriber_key, occurred_at);
create index subscription_payments_transaction on public.subscription_payments(transaction_id, store)
  where kind = 'payment';

create table public.creator_payout_payments (
  partner_id uuid not null references public.creator_partners(id),
  quarter_start date not null check (quarter_start = date_trunc('quarter', quarter_start::timestamp)::date),
  paid_usd numeric(12,2) not null check (paid_usd > 0),
  paid_at timestamptz not null default now(),
  payment_reference text not null unique check (char_length(btrim(payment_reference)) between 1 and 200),
  primary key (partner_id, quarter_start)
);

alter table public.creator_partners enable row level security;
alter table public.creator_attributions enable row level security;
alter table public.subscription_payments enable row level security;
alter table public.creator_payout_payments enable row level security;
revoke all on public.creator_partners, public.creator_attributions, public.subscription_payments from public, anon, authenticated;
revoke all on public.creator_payout_payments from public, anon, authenticated, service_role;
-- An account reads its own attribution and nothing else. Every write goes
-- through private.redeem_creator_code, which is what makes the first code stay.
grant select (id, user_id, partner_id, code, attributed_at) on public.creator_attributions to authenticated;
create policy creator_attribution_own_read on public.creator_attributions for select to authenticated
  using (user_id = (select auth.uid()));
-- creator_partners and subscription_payments have no policy and no grant to
-- app users on purpose. The payment webhook reads and writes as the service role.
grant select on public.creator_partners, public.creator_attributions to service_role;
grant select, insert on public.subscription_payments to service_role;
-- The webhook also asks whether an account still exists, which it reads from profiles.
grant select on public.profiles to service_role;

-- A purchase with a verified referral arrives with its saved terms. A later
-- purchase reported after account deletion can reuse the earlier saved terms.
create function private.snapshot_creator_payment_terms() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.kind = 'payment' and new.partner_id is not null and new.share_percent is null then
    select sp.share_percent, sp.term_months, sp.hold_days
      into new.share_percent, new.term_months, new.hold_days
      from public.subscription_payments sp
     where sp.kind = 'payment' and sp.partner_id = new.partner_id and sp.subscriber_key = new.subscriber_key
       and sp.occurred_at <= new.occurred_at
     order by sp.occurred_at, sp.event_id limit 1;
    if not found then
      select p.share_percent, p.term_months, p.hold_days
        into new.share_percent, new.term_months, new.hold_days
        from public.creator_partners p where p.id = new.partner_id;
    end if;
  end if;
  return new;
end;
$$;
create trigger snapshot_creator_payment_terms before insert on public.subscription_payments
  for each row execute function private.snapshot_creator_payment_terms();
revoke all on function private.snapshot_creator_payment_terms() from public, anon, authenticated;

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
    insert into public.creator_attributions (user_id, partner_id, code, share_percent, term_months, hold_days)
      values (me, wanted.id, wanted.code, wanted.share_percent, wanted.term_months, wanted.hold_days)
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
-- Terms come from the original purchase's referral record. Match an adjustment
-- to the original purchase by store and transaction at statement time, so
-- delayed or retried deliveries cannot lose the creator's credit or debit.
create function private.creator_payouts(p_quarter_start date, p_as_of timestamptz)
returns table (
  code text, name text, share_percent numeric, term_months integer, hold_days integer, active boolean,
  subscribers bigint, payments_usd numeric, refunds_usd numeric,
  settled_proceeds_usd numeric, held_proceeds_usd numeric,
  payable_usd numeric, held_usd numeric, unpriced_payments bigint,
  refunds_reversed_usd numeric, prior_balance_usd numeric, paid_usd numeric, balance_usd numeric,
  unmatched_adjustments bigint, included_hold_days integer
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not private.is_admin() then raise insufficient_privilege; end if;
  return query
  with bounds as (
    select date_trunc('quarter', p_quarter_start::timestamp)::date as q_start
  ),
  first_paid as (
    select sp.subscriber_key, min(sp.occurred_at) as first_paid_at
      from public.subscription_payments sp
     where sp.kind = 'payment' and sp.occurred_at <= p_as_of
     group by sp.subscriber_key
  ),
  matched as (
    select adj.kind, adj.event_id, adj.occurred_at, adj.gross_usd, original.id as purchase_id,
           original.partner_id, original.subscriber_key, original.gross_usd as purchase_gross,
           original.proceeds_usd as purchase_proceeds, original.occurred_at as purchase_at,
           original.share_percent, original.term_months, original.hold_days
      from public.subscription_payments adj
      left join lateral (
        select p.*
          from public.subscription_payments p
         where p.kind = 'payment' and p.transaction_id = adj.transaction_id
           and p.store is not distinct from adj.store and p.occurred_at <= adj.occurred_at
         order by p.occurred_at, p.event_id
         limit 1
      ) original on true
     where adj.kind in ('refund', 'refund_reversal') and adj.occurred_at <= p_as_of
  ),
  -- Limit a reversal to the amount refunded for that purchase, and refunds to
  -- the principal of the purchase. Each entry applies only its change in balance.
  running_adjustments as (
    select m.*, sum(m.gross_usd) over (
      partition by m.purchase_id order by m.occurred_at,
        case when m.kind = 'refund' then 0 else 1 end, m.event_id
      rows between unbounded preceding and current row
    ) as running_gross
      from matched m
     where m.purchase_id is not null and m.partner_id is not null
  ),
  deltas as (
    select r.*,
           greatest(-r.purchase_gross, least(0, r.running_gross)) -
           greatest(-r.purchase_gross, least(0, r.running_gross - r.gross_usd)) as applied_gross
      from running_adjustments r
  ),
  placed as (
    select p.kind, p.partner_id, p.subscriber_key, p.gross_usd, p.proceeds_usd,
           p.share_percent, p.term_months, p.hold_days, p.occurred_at as term_at,
           p.occurred_at as statement_at,
           p.occurred_at + make_interval(hours => 24 * p.hold_days) as release_at
      from public.subscription_payments p
     where p.kind = 'payment' and p.partner_id is not null and p.occurred_at <= p_as_of
    union all
    select d.kind, d.partner_id, d.subscriber_key, d.applied_gross,
           round(d.purchase_proceeds * d.applied_gross / d.purchase_gross, 2),
           d.share_percent, d.term_months, d.hold_days, d.purchase_at,
           case when d.occurred_at <= d.purchase_at + make_interval(hours => 24 * d.hold_days)
                then d.purchase_at else d.occurred_at end,
           greatest(d.occurred_at, d.purchase_at + make_interval(hours => 24 * d.hold_days))
      from deltas d
     where d.applied_gross <> 0
  ),
  counted as (
    select p.*, date_trunc('quarter', p.statement_at at time zone 'UTC')::date as statement_quarter
      from placed p join first_paid f on f.subscriber_key = p.subscriber_key
     where p.term_at < ((f.first_paid_at at time zone 'UTC') + make_interval(months => p.term_months)) at time zone 'UTC'
  ),
  totals as (
    select c.partner_id, c.statement_quarter,
           count(distinct c.subscriber_key) filter (where c.kind = 'payment') as subscribers,
           coalesce(sum(c.gross_usd) filter (where c.kind = 'payment'), 0) as payments,
           coalesce(sum(c.gross_usd) filter (where c.kind = 'refund'), 0) as refunds,
           coalesce(sum(c.gross_usd) filter (where c.kind = 'refund_reversal'), 0) as reversed,
           coalesce(sum(c.proceeds_usd) filter (where c.release_at <= p_as_of), 0) as settled,
           coalesce(sum(c.proceeds_usd) filter (where c.release_at > p_as_of), 0) as held,
           coalesce(round(sum(c.proceeds_usd * c.share_percent / 100) filter (where c.release_at <= p_as_of), 2), 0) as commission,
           coalesce(round(sum(c.proceeds_usd * c.share_percent / 100) filter (where c.release_at > p_as_of), 2), 0) as held_commission,
           count(*) filter (where c.kind = 'payment' and c.proceeds_usd is null) as unpriced,
           max(c.hold_days) as maximum_hold
      from counted c cross join bounds b
     where c.statement_quarter <= b.q_start
     group by c.partner_id, c.statement_quarter
  ),
  past as (
    select t.partner_id, sum(t.commission) as commission, sum(t.unpriced) as unpriced
      from totals t cross join bounds b where t.statement_quarter < b.q_start
     group by t.partner_id
  ),
  remitted as (
    select p.partner_id,
           coalesce(sum(p.paid_usd) filter (where p.quarter_start < b.q_start), 0) as earlier,
           coalesce(sum(p.paid_usd) filter (where p.quarter_start = b.q_start), 0) as current_quarter
      from public.creator_payout_payments p cross join bounds b
     where p.paid_at <= p_as_of and p.quarter_start <= b.q_start
     group by p.partner_id
  ),
  unmatched as (
    select count(*) as total from matched where purchase_id is null
  )
  select cp.code, cp.name, cp.share_percent, cp.term_months, cp.hold_days, cp.active,
         coalesce(t.subscribers, 0), coalesce(t.payments, 0), coalesce(t.refunds, 0),
         coalesce(t.settled, 0), coalesce(t.held, 0), coalesce(t.commission, 0),
         coalesce(t.held_commission, 0), (coalesce(t.unpriced, 0) + coalesce(p.unpriced, 0))::bigint,
         coalesce(t.reversed, 0), coalesce(p.commission, 0) - coalesce(r.earlier, 0),
         coalesce(r.current_quarter, 0),
         coalesce(p.commission, 0) + coalesce(t.commission, 0) - coalesce(r.earlier, 0) - coalesce(r.current_quarter, 0),
         u.total, coalesce(t.maximum_hold, cp.hold_days)
    from public.creator_partners cp cross join bounds b cross join unmatched u
    left join totals t on t.partner_id = cp.id and t.statement_quarter = b.q_start
    left join past p on p.partner_id = cp.id
    left join remitted r on r.partner_id = cp.id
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
  payable_usd numeric, held_usd numeric, unpriced_payments bigint,
  refunds_reversed_usd numeric, prior_balance_usd numeric, paid_usd numeric, balance_usd numeric,
  unmatched_adjustments bigint, included_hold_days integer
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

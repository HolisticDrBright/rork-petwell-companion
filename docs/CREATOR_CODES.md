# Creator codes and payouts

A creator or a rescue is given a code. Someone they send to Petwell enters it, and
Petwell pays the creator a share of what it receives from that person's Petwell Pro
payments.

The terms this was built to, agreed on 2 December 2026: **25% of what Petwell receives
after store fees, tax and refunds, for 24 months per subscriber, paid quarterly.** Each
creator's row holds their own share, term and hold, so one creator can be on other terms
without touching anyone else's.

| Piece | Status |
| --- | --- |
| Code box at sign-up and on the Pro screen | Built. Hidden until the migration is applied |
| Which account holds which code | Built. Migration staged in the repository, not applied to any Supabase project |
| Recording payments and refunds | Built. The function is in the repository, not deployed. Never run against RevenueCat |
| Quarterly statement for admins | Built. Settings, Admin, "Creator codes & payouts" |
| Adding and retiring creators | By SQL, below. There is no screen for it |
| Paying creators | By hand, from the statement. Nothing sends money |

Nothing in this document has been run against the live database or a live RevenueCat
project. The section [What has not been proven](#what-has-not-been-proven) lists what
that leaves open.

## What a subscriber sees

- **Creating an account.** An optional box, "Creator code (optional)", under the
  password. A mistyped code is caught before the account is made. Leaving the box says
  whose code it is.
- **The Pro screen.** An account with no code can enter one. An account with a code is
  told which one it holds.
- **The first code stays.** There is no way to change or remove a code in the app.
- **What the box says.** "If you subscribe to Petwell Pro, Petwell shares part of what
  you pay with them. Your price stays the same." It promises no discount and does not
  call the payment a gift to a charity, and a test holds the wording to that
  (`expo/tests/creatorCode.test.ts`).
- **Never on Home.** The same test fails if anything about creator codes is added to
  the home screen.

## The rules

### Which payments count for a creator

1. A payment counts for a creator when the account **already held that creator's code
   when the payment was made**. A payment made before the code was entered never counts.
2. A refund goes to whoever was credited for the payment it reverses. If that payment
   is not on file, nobody is charged for the refund.
3. Only production payments are recorded. Sandbox purchases, free trials and access
   shared by a family member move no money from that person and are ignored.
4. A refund is a cancellation with a negative price, or one whose reason is a refund by
   the store's support, whichever way its amount is signed. A cancellation that only
   turns renewal off moves no money and is ignored.
5. For an account that exists, the database is the only word on which code it holds.
   If the account has been deleted and the subscription keeps paying, the code attached
   to the purchase record at RevenueCat is used, under the same rule: it must have been
   attached before the payment was made.

### What a creator is owed

Worked out by the database function `private.creator_payouts`, one quarter at a time.

1. **Proceeds, not price.** The share is taken from what Petwell receives: the price,
   less the store's commission and tax as RevenueCat reports them, in US dollars.
2. **The term.** A payment counts for `term_months` (24) from the subscriber's **first
   payment to Petwell**. See [Choices you can change](#choices-you-can-change).
3. **The hold.** A payment becomes payable `hold_days` (30) after it was made. Until
   then it is shown as on hold.
4. **Refunds inside the hold** come off the quarter of the payment they reverse, so the
   two cancel before anything is paid.
5. **Refunds after the hold** come off the quarter they arrive in. That quarter can
   come out negative for a creator. Take it off their next payment.
6. **Quarters** are calendar quarters in UTC.
7. **No proceeds reported.** If the store did not report what it kept, the payment is
   recorded with its proceeds empty. It is counted, flagged on the statement, and earns
   nothing until the figure is filled in. It is never guessed.
8. **A refund takes back what its payment earned.** If the store reported no proceeds
   for the refund, they are worked out from the payment's, in proportion to the amount
   refunded. If it reported none for the payment, the refund takes nothing back.

A quarter is **closed** 30 days after its last day (the hold). The statement says
"Closed on" with the date. From then its amounts change only if you fill in missing
proceeds or change the creator's terms. Pay from closed quarters.

Worked example, the one the database test uses (`supabase/tests/creator-codes.sql`):
three $10.00 payments at $8.50 proceeds each, the third refunded eight days later, plus
one payment from a second subscriber. Payments $40.00, refunds -$10.00, proceeds
$25.50, share at 25% **$6.38**.

### Choices you can change

These were my calls where the agreement did not say. Each is a small change in the
migration or the webhook, with a test to update alongside it.

| Choice | As built | The alternative |
| --- | --- | --- |
| When the 24 months start | At the subscriber's first payment to Petwell, whoever it was credited to | At the first payment credited to the creator. Costs more for people who subscribed first and entered a code later |
| An existing subscriber enters a code | Later payments count, inside the term above | Refuse a code once the account has paid |
| Refund after the hold | Comes off the quarter it arrives in | Claw back from the original quarter and reissue its statement |
| Tax | Taken off before the share, with the commission | Share calculated before tax |
| Payments from someone with no code | Recorded, credited to nobody | Not recorded at all. Then the term can only start at the first credited payment |

## Setting it up

Do these in order. The app can ship before any of them: it shows no code box until
step 1 is done.

### 1. Apply the migration

`supabase/migrations/20261202180000_creator_codes.sql`, after the Medical ID migration.
Staging first.

Then paste `supabase/verify/creator-codes.sql` into the SQL editor. It reads the catalog
and changes nothing. All 16 rows should say `ok = true`.

### 2. Choose the webhook secret

RevenueCat sends one fixed `Authorization` header with every call. The function refuses
any request that does not carry exactly that value.

```bash
# Makes the value. Run it yourself, and keep the output out of chat, email and git.
echo "Bearer $(openssl rand -hex 32)"
```

Set that whole line, `Bearer` included, as the function secret:

```bash
supabase secrets set PETWELL_REVENUECAT_WEBHOOK_SECRET='Bearer <the value>'
```

Until the secret is set the function answers every request with 503, which makes
RevenueCat try again later. No payment is lost to a half-finished setup.

### 3. Deploy the function

```bash
supabase functions deploy revenuecat-webhook --no-verify-jwt
```

`--no-verify-jwt` is required: RevenueCat is not a signed-in Petwell user, so Supabase's
own check would turn it away. The function does its own check, on every request, before
it reads anything.

### 4. Point RevenueCat at it

In the RevenueCat dashboard, add a webhook under the project's integrations:

- **URL**: `https://<project-ref>.supabase.co/functions/v1/revenuecat-webhook`
- **Authorization header value**: the same whole line from step 2
- **Environment**: production. Sandbox events are ignored if they are sent
- **Events**: all

Use RevenueCat's "send test event". The delivery should show **200** with the response
`{"recorded":false,"reason":"not a payment or a refund"}`. That proves the URL and the
secret. A 401 means the two values differ. A 503 means step 2 has not been done.

The field names above are from RevenueCat's documentation as read on 2 December 2026.
If the page looks different, the three things to set are the URL, the Authorization
value and production events.

### 5. Add creators

In the SQL editor. A code is 3 to 20 capital letters and digits, and no two creators
can share one.

```sql
-- On the standard terms: 25%, 24 months, 30-day hold.
insert into public.creator_partners (name, code) values ('Sample Creator', 'SAMPLE');

-- On other terms.
insert into public.creator_partners (name, code, share_percent, term_months, hold_days)
values ('Example Rescue', 'EXAMPLERESCUE', 20, 12, 30);

-- Retire a code. It takes no new accounts. Accounts that hold it still count.
update public.creator_partners set active = false where code = 'SAMPLE';
```

Do not delete a creator who has payments on file. Retire them.

### 6. Turn Pro sales on

Unchanged by this work, and still off: `PRO_SALES_ENABLED` in
`expo/lib/purchases/config.ts`. Codes can be collected before then. Accounts that enter
one now are credited from their first payment.

## Reading the statement

Settings, Admin, "Creator codes & payouts". One quarter at a time, with arrows to step
back. For each creator: payable now, on hold, paying subscribers, payments, refunds, and
how many accounts have entered the code. "Export this quarter (.csv)" gives a file a
spreadsheet opens.

It works in the web build too, which is easier for this than a phone.

**When to pay.** When the quarter says "Closed on". Pay "Payable now".

**Payments with no proceeds on file.** The statement points these out. Find them, look
up what the store paid for each in its own financial report, and fill it in:

```sql
select s.id, s.occurred_at, s.gross_usd, s.store, s.product_id, s.transaction_id, p.code
  from public.subscription_payments s
  join public.creator_partners p on p.id = s.partner_id
 where s.kind = 'payment' and s.proceeds_usd is null
 order by s.occurred_at;

update public.subscription_payments set proceeds_usd = 6.99 where id = '<the id>';
```

**Is the webhook recording?** The most recent lines, newest first:

```sql
select s.received_at, s.kind, s.gross_usd, s.proceeds_usd, p.code as credited_to, s.store, s.product_id
  from public.subscription_payments s
  left join public.creator_partners p on p.id = s.partner_id
 order by s.received_at desc
 limit 20;
```

**Someone entered the wrong creator's code.** The app cannot change it. You can, from
the account id shown under Authentication in the Supabase dashboard. Payments already
recorded stay with the creator they were credited to. Deleting the row instead takes the
code off the account, and later payments are then credited to nobody.

```sql
update public.creator_attributions
   set partner_id = (select id from public.creator_partners where code = 'EXAMPLERESCUE'),
       code = 'EXAMPLERESCUE'
 where user_id = '<the account id>';
```

## What is stored, and who can read it

| Table | Holds | Who can read it |
| --- | --- | --- |
| `creator_partners` | Creators, codes, terms | Admins through the statement. No app user directly |
| `creator_attributions` | Which account holds which code, and since when | The account itself. It is in "Export all my data" |
| `subscription_payments` | Every production payment and refund: date, amount, proceeds, plan, store, transaction number, creator credited | Admins through the statement, as totals. No app user directly |

The ledger holds **no account id, email or name**. A subscriber is told apart from the
next by a one-way hash of the account id. Deleting an account removes its code and
leaves its payments on the statement. Someone who already has an account id could work
out its hash, so treat the ledger as pseudonymous, not anonymous.

A code typed at sign-up waits in the new account's metadata until the first sign-in,
because a new account usually has to confirm its email first. It is then redeemed and
cleared.

The code is also attached to the subscriber's record at RevenueCat (attribute
`creator_code`).

## Before this is published or relied on

**Yours to approve.** I have not published anything or signed anything.

- **Privacy Policy and Terms text.** `expo/lib/legal/content.ts` and the staged
  `web-legal/privacy.html` and `web-legal/terms.html` now describe the creator code, the
  payment records Petwell keeps, that they are kept after an account is deleted, and
  what a creator is told. That text needs your approval, and ideally counsel's, before a
  build carrying it ships or the pages are published.
- **Store privacy forms.** The rows to add are in
  [`STORE_LISTING.md`](STORE_LISTING.md) section 5d.
- **Creator agreements.** The app does not make one. Each creator needs a written
  agreement covering the share, the term, the hold, negative quarters, how and when they
  are paid, and their duty to disclose the relationship in every post (FTC endorsement
  rules in the US). Define the share on revenue received, as built, not on "profits".
- **Tax forms and payment method** for each creator. Outside the app.

## What has not been proven

- **Nothing here has touched the live database.** This session cannot reach the Petwell
  project. The migration ran against a throwaway Postgres 16 with every repository
  migration applied.
- **The webhook has never received a real RevenueCat event.** The event fields it reads
  (`price`, `commission_percentage`, `tax_percentage`, `purchased_at_ms`,
  `subscriber_attributes` and the rest) are from RevenueCat's documentation, read on
  2 December 2026. The first real production payment is the first true test. Check it
  with the "Is the webhook recording?" query, and compare the proceeds with the store's
  own report.
- **The function has not been deployed.** It is written for Supabase's Deno runtime and
  tested under Bun.
- **The code box on a phone.** Tested in the production web build in a browser. Not on
  an iPhone or Android device.
- **Attaching the code at RevenueCat** (`Purchases.setAttributes`). The call is in the
  native build only and has not run.
- **Proceeds are RevenueCat's estimate.** The store's actual payout can differ by
  currency conversion and by commission tier. Reconcile against the store's reports
  before the first payout.

## What is not built

- A screen for adding, retiring or re-terming creators. SQL, above.
- Anything a creator can log in to. They see what you send them.
- Payouts. The statement says what is owed; paying is by hand.
- A refund that is later reversed by the store. The reversal is ignored, so the creator
  stays charged for the refund. Rare; correct it by hand if it happens.
- Carrying a negative quarter forward. Take it off the next payment by hand.
- Terms with a start date. The statement is worked out afresh each time it is read,
  from the creator's terms as they stand. Changing a creator's share, term or hold
  changes every quarter's statement, the ones already paid included. Export each
  quarter when you pay it and keep the file as the record of what was paid.
- One subscriber under two names. Someone who buys without an account and creates one
  later can be counted as two subscribers, which can start their 24 months again.
  The production app asks for an account before anything else, so this should be rare.
- A statement run from the SQL editor. The statement function answers only to a
  signed-in admin, so read it in the app.

## Where each rule is tested

| Rule | Test |
| --- | --- |
| Codes, first code stays, who can read what, the payout arithmetic, terms per creator, account deletion | `supabase/tests/creator-codes.sql` |
| The release check itself | `supabase/tests/verify-creator-codes.sql` |
| The webhook: who is listened to, what counts as money, who is credited, retries, no account id in the ledger | `supabase/tests/revenuecat-webhook.test.ts` |
| The code's shape, reading the server's answers, the sign-up code's journey, wording, where the box is and is not | `expo/tests/creatorCode.test.ts` |
| The screens, in the production web build | `expo/e2e/production/creator-code.production.ts` |

Run the database ones with `./scripts/run-sql-checks.sh creator`.

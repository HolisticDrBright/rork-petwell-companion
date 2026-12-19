# Creator codes and payouts

A creator or a rescue is given a code. Someone they send to Petwell enters it, and
Petwell pays the creator a share of what it receives from that person's Petwell Pro
payments.

The terms this was built to, agreed on 2 December 2026: **25% of what Petwell receives
after store fees, tax and refunds, for 12 months per subscriber, paid quarterly.** Each
creator's row holds their own share, term and hold, so one creator can be on other terms
without touching anyone else's.

| Piece | Status |
| --- | --- |
| Code box at sign-up and on the Pro screen | Available on a configured server. Tested in the browser |
| Which account holds which code | Migration applied to Petwell on 2026-12-15. All 16 release checks passed |
| Recording payments and refunds | Active for production events from Petwell on the App Store. On 19 December 2026 RevenueCat received HTTP 200 for its TEST event. Petwell recorded no payment. An invalid authorization value returned 401. |
| Quarterly statement for admins | Built. Settings, Admin, "Creator codes & payouts" |
| Adding and retiring creators | The application approval workflow issues the affiliate code. The operator can also maintain entries with the queries below. |
| Paying creators | By hand, from the statement. Nothing sends money |

The database and receiving endpoint are ready for integration testing. No real creator or paid transaction was added during deployment. The section [What has not been proven](#what-has-not-been-proven) lists what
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
2. Refunds and refund reversals match their original payment by store and transaction ID.
   If an adjustment arrives before that payment, the statement flags the missing payment
   and applies the adjustment once it arrives.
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

1. **Estimated proceeds.** RevenueCat estimates the store commission and tax in US dollars.
   Reconcile the statement against the store reports before paying.
2. **The term.** A payment counts for `term_months` (12) from the subscriber's **first
   payment to Petwell**. Changing the offer only affects newly redeemed codes.
3. **The hold.** A payment becomes payable `hold_days` (30) after it was made. Until
   then it is shown as on hold.
4. **Refunds inside the hold** come off the quarter of the payment they reverse, so the
   two cancel before anything is paid.
5. **Refunds after the hold** come off the quarter they arrive in. A negative balance
   automatically offsets future earnings for that creator.
6. **Quarters** are calendar quarters in UTC.
7. **No proceeds reported.** If the store did not report what it kept, the payment is
   recorded with its proceeds empty. It is counted, flagged on the statement, and earns
   nothing until the figure is filled in. It is never guessed.
8. **Refund reversals restore commission.** The ledger uses the original payment's
   proceeds and rate for the amount refunded or restored. A reversal can restore up
   to the amount already refunded.

The screen shows when the quarter's hold ends. Delayed adjustments can still change the
calculated balance. Keep a copy of the reconciled statement and record the actual transfer.

Worked example, the one the database test uses (`supabase/tests/creator-codes.sql`):
three $10.00 payments at $8.50 proceeds each, the third refunded eight days later, plus
one payment from a second subscriber. Payments $40.00, refunds -$10.00, proceeds
$25.50, share at 25% **$6.38**.

An existing subscriber who enters a code can earn commission on later payments within
12 months of their first Petwell payment. Payments before the referral stay unattributed.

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

For website applicants, review the public name and preferred code in the contact's first
Petwell application note. Once terms are agreed, move the Petwell Affiliates card to
Approved. Leave the referral field empty for a new applicant. The approval service
registers a unique code, saves it on the contact and sends the partner their link.
The applicant's requested code is optional and availability is checked at approval.
The link displays the code and can carry it to the signup form. On iPhone beta
requests the website can also save the referral for a new account. Manual entry
remains available before payment.

#### First-install verification

- The website validates one active code. The mobile **Open in Petwell** action uses
  `petwell://join?ref=CODE`. Verify cold and warm launches, a prefilled signup
  form, an editable choice and a first sign-in that mirrors the assigned code.
  A visit alone must never change an existing account.
- With the app uninstalled, follow a real affiliate link. Request beta access with
  matching selected. In the new build create an account with the same email
  within 30 days, verify the address and sign in. Confirm the displayed partner
  with one tap. Verify the assigned partner on Pro and repeat the sign-in.
  Repeat on a fresh test identity and skip the referral. Check opt-out, different
  email, old accounts, manual entry taking priority, outages and the expired case.
- Site intake calls petwell-referral-intake only after the normal beta request succeeds.
  The intake checks the dedicated inter-service key. The private lookup stores a
  keyed digest of the normalized email, the partner, the code and the request time.
  The first request stays until consumed or expired. Access expires at 30 days.
  Expired rows are removed on subsequent intake or lookup. The verified account
  must be new and eligible. Applying uses the existing first-code rule in one
  transaction. No ad ID, clipboard read, IP matching or silent email claim is used.
- The current website offers iPhone beta access. When the Google Play listing is
  available, mark its official details anchor with `data-petwell-play`. Verify
  that the nested Play referrer contains `utm_source=petwell_partner&ref=CODE`.
  Test through Play on a fresh installation and confirm that clearing the code
  or signing out prevents reuse by another account on the same installation.
- A public iOS App Store launch needs its own handoff. A normal store URL has no
  guaranteed delivery of an arbitrary referral. For selected partners, an approved
  custom product page can open the join URL on iOS 18 or newer when the customer
  taps Open from that page. Retain the email option and manual fallback.
- Before announcing availability, verify on physical devices with a released
  build, then check attribution on a sandbox purchase and refund. The existing
  TestFlight binary does not include these changes.

This requires migration `20261219180000_affiliate_approval.sql`, the private
`petwell-affiliate-issuer` service and the verified approval workflow. Approving
again does not resend a completed welcome. Existing manually assigned codes stay
under manual management. Do not pre-create a website applicant's code in SQL.

For separately managed creators only, the SQL editor examples below illustrate
direct registration and retirement. Codes are unique and contain 3 to 20 uppercase
letters or digits.

```sql
-- On the standard terms: 25%, 12 months, 30-day hold.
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
back. Each row shows quarter commission, prior balance, recorded payout, and remaining
balance. The CSV includes these figures and separately shows refunds and reversals.

It works in the web build too, which is easier for this than a phone.

**When to pay.** After the hold ends, clear any unmatched adjustments and fill in any
missing proceeds. Compare estimates with the App Store and Google Play reports. Pay
the reconciled positive remaining balance, then record the transfer by its unique
payment reference. A negative balance offsets the next eligible payout.

```sql
-- Use the actual amount, payment reference, and quarter from the reconciled statement.
insert into public.creator_payout_payments
  (partner_id, quarter_start, paid_usd, paid_at, payment_reference)
select id, date '2027-01-01', 20.00, now(), 'replace-with-actual-reference'
  from public.creator_partners where code = 'SAMPLE';
```

Keep the reconciled CSV with the transfer receipt. The database allows one recorded
transfer per creator per quarter and rejects reuse of a payment reference.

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
update public.creator_attributions a
   set partner_id = p.id, code = p.code, share_percent = p.share_percent,
       term_months = p.term_months, hold_days = p.hold_days,
       attributed_at = now()
  from public.creator_partners p
 where a.user_id = '<the account id>' and p.code = 'EXAMPLERESCUE' and p.active;
```

## What is stored, and who can read it

| Table | Holds | Who can read it |
| --- | --- | --- |
| `creator_partners` | Creators, codes, terms | Admins through the statement. No app user directly |
| `creator_attributions` | Which account holds which code, when it was redeemed, and its saved terms | The account can export its code and date. The terms are available to the payment server |
| `subscription_payments` | Production payments, refunds and reversals, with store transaction identifiers and saved creator terms | Admins through the statement, as totals |
| `creator_payout_payments` | Actual payout amount, quarter, date and unique transfer reference | Admins see amounts in the statement. Only a database operator can enter transfers |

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

- **No live transaction has been reconciled.** Keep new sales paused until the store and payment integration pass acceptance.
- **The first paid event still needs verification.** The test delivery confirmed the route
  and authentication. Compare the first real transaction, renewal and refund with the
  statement and the Apple financial report before approving a transfer. RevenueCat's
  commission and tax figures are estimates. TestFlight purchases earn nothing.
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
- Automatic transfers. The operator sends the payout and records the actual transfer.
- One subscriber under two names. Someone who buys without an account and creates one
  later can be counted as two subscribers, which can restart the 12-month period.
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

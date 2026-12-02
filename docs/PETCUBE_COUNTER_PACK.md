# Petwell Petcube counter-pack

Seven additions on top of the competitive upgrades in
[`COMPETITIVE_UPGRADES.md`](COMPETITIVE_UPGRADES.md), built one slice at a time. This
file records what each built slice does, what releasing it needs, and where it departs
from the build prompt.

| Slice | Status |
| --- | --- |
| 1. Medical ID | Built. The migration is staged in the repository and has not been applied to a Supabase project |
| 2. Home restructure, status line, feed allowlist | Built. No migration: it reads tables and functions that already exist |
| 3. Nudge rules and cards | Not started |
| 4. Ask Petwell bar | Not started |
| 5. Onboarding momentum card | Not started |
| 6. Expenses | Not started |
| 7. Consult outcome loop | Not started |

## Release setup

### The database first

A build from this branch is written against eight migrations that the launch-fix branch
(`fix/commercial-readiness-blockers`) does not have: seven from the upgrade pack and one
from this pack. Apply them in filename order, on a staging project first, before a
build from this branch is uploaded. `main` is three further behind; those three are the
launch fixes' own (`20261119231508`, `20261119233700`, `20261120003500`).

| Migration | From | Without it |
| --- | --- | --- |
| `20261120020753_recurring_care_schedules` | Upgrade pack | Home says "Couldn’t load scheduled tasks." No recurring schedules |
| `20261120021546_health_score_explanations` | Upgrade pack | The Health Score screen cannot save a score or read its history, so Home never shows a trend |
| `20261120021902_vet_record_ingestion` | Upgrade pack | No import of vet documents |
| `20261120022253_vetted_veterinary_sources` | Upgrade pack | Not traced for this document |
| `20261120022255_vet_visit_packages` | Upgrade pack | No vet-visit share links |
| `20261120023100_capability_disclosures_and_pet_export` | Upgrade pack | "Export pet records" fails: the function it calls is not there |
| `20261120023900_atomic_vet_document_attachment` | Upgrade pack | Not traced for this document |
| `20261130150000_pet_medical_id` | This pack, slice 1 | The Medical ID screen says "Couldn’t load the Medical ID". It is the first shortcut on Home |

Where this stood on 2 December 2026, as the owner reported it: the seven upgrade-pack
migrations are live on the production database, and the Medical ID migration is the
only one still to apply. This document's author could not look at that database.

The "Without it" column for the upgrade pack is read from this pack's own screens and
from the migration's contents. It is not a test of the upgrade pack on an older
database, which this pack did not run.

A ninth migration on this branch, `20261202180000_creator_codes`, is not part of this
pack. It belongs to creator codes and payouts, which
[`CREATOR_CODES.md`](CREATOR_CODES.md) covers along with its own release check. A build
that arrives before it shows no creator code box and is otherwise unaffected.

To see which of the eight a database has, run this in its SQL editor. It reads the
schema and changes nothing:

```sql
select * from (values
  ('20261120020753_recurring_care_schedules', to_regclass('public.care_schedules') is not null),
  ('20261120021546_health_score_explanations', exists (select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'health_scores' and column_name = 'confidence')),
  ('20261120021902_vet_record_ingestion', to_regclass('public.record_ingestions') is not null),
  ('20261120022253_vetted_veterinary_sources', to_regclass('public.vet_sources') is not null),
  ('20261120022255_vet_visit_packages', to_regclass('public.vet_visit_packages') is not null),
  ('20261120023100_capability_disclosures_and_pet_export', to_regclass('public.capability_disclosures') is not null),
  ('20261120023900_atomic_vet_document_attachment', to_regprocedure('public.attach_vet_document(uuid,text,text,integer)') is not null),
  ('20261130150000_pet_medical_id', to_regclass('public.pet_medical_ids') is not null)
) as t(migration, applied);
```

**If a build does arrive before its migration**, the features in the table above do
not work, and nothing older breaks because of the Medical ID:

- "Export all my data" still works. A table the server answers it does not have holds
  nothing of the person's, so the export carries on and lists those tables in the file
  under `notOnServer`. That covers the Medical ID's table and the upgrade pack's.
- "Export pet records" still works on a server without the Medical ID, with no Medical
  ID in the file. It does need the upgrade pack's `export_pet_data` function.
- Only the server's "no such table" and "no such function" answers are read this way
  (`PGRST205`, `PGRST202`, `42P01`, `42883`). A refusal, a dropped connection or a
  server error still stops an export, because then there may be rows the file lacks.
- `supabase/tests/export-tables.sql` checks that, with every migration applied, every
  table the export reads exists, has the `id` column it is paged by, and has row-level
  security on. So a missing table can only mean a server that is behind.

### Slice 1: Medical ID

- Apply `supabase/migrations/20261130150000_pet_medical_id.sql` after the upgrade
  migrations it builds on, on a staging project first. `./scripts/run-sql-checks.sh`
  applies every migration to a throwaway local Postgres and runs the checks in
  `supabase/tests/`; CI runs it on every push. It does not touch a Supabase project and
  does not prove anything about Supabase Auth, Storage or Realtime.
- Ship the migration before the app build. Until the database has it, the Medical ID
  screen says it could not load, and a sitter's view falls back to the conditions and
  allergies list it showed before. Both exports keep working: see "The database first"
  above.
- After applying it, paste `supabase/verify/medical-id.sql` into that project's SQL
  editor. It reads the catalog and changes nothing. Every one of its 15 rows should say
  `ok = true`: the two tables and their row-level security, that the table of link
  tokens is closed to every API role, the six functions, and that someone who is not
  signed in can run only the one that opens a shared card. CI runs the same file
  against a migrated database, and against deliberately broken ones, on every push.
  If the app still says "Couldn’t load the Medical ID" straight afterwards, the API has
  not picked the change up yet: run `notify pgrst, 'reload schema';` once.
- Share links use the web viewer that vet-visit links use. The host that serves
  `/vet-visit-share` must also serve `/medical-id-share` with the same fallback to the
  web app. `EXPO_PUBLIC_PETWELL_SHARE_WEB_URL` is unchanged. A build without it still
  has the Medical ID: the screen says links are unavailable and the wallet card prints
  without a code.
- The link's token is in the URL fragment. Keep it out of analytics, logs and
  referrers on the viewer host. The viewer route starts without Sentry.
- Verify on a physical iPhone and an Android phone: the wallet card through the print
  and share sheet, printed at 100% scale, measured (each face should be 3⅜ inches, 86 mm,
  wide) and scanned with a phone camera; the call links on the card; a share link opened
  signed out, then turned off. The print size is the part of this slice a browser
  cannot prove: see "Wallet card" below.
- Before a build with the Medical ID is submitted, add the contact data types to both
  store privacy forms and the iOS privacy manifest. The rows and entries are in
  [`STORE_LISTING.md`](STORE_LISTING.md) §5c. The in-app Privacy Policy text already
  describes the feature and needs owner approval with the rest of that policy.

### Slice 2: Home

- Nothing to apply to the database. The screen reads `timeline_events`,
  `health_scores`, `triage_results` and the care-schedule functions from the upgrade
  pack. `supabase/tests/home-status-reads.sql` checks, against the migrations, that the
  two reads this slice adds still have the columns, the single foreign key and the
  privacy the app relies on. It does not exercise the API layer: the read of a symptom
  check together with its session has run against a test stand-in and not against a
  Supabase project.
- Verify on a physical iPhone and an Android phone: swipe the row of pets and see the
  pet it comes to rest on become the selected one; tap a pet at the edge; add a pet
  from the end of the row; tick a scheduled task; have VoiceOver and TalkBack read the
  status line and a task. The browser tests drive the row with a wheel scroll and the
  browser's own snapping, which is not a finger on a phone's scroll view.
- On a phone in a United States time zone, make a log in the evening, after the UTC
  date has moved on (4 pm Pacific in winter, 5 pm in summer). It should sit under
  "Today" on the Timeline with today's date, and Home should list it under the same
  date. Leave the app open across midnight, or reopen it the next morning: the log
  should then be under "Yesterday", and "Today's care" should show the new day's tasks.
- Retake the store screenshot of the Today tab from the build that ships this slice
  (`expo/scripts/store-screenshots.mjs`). The note in
  [`STORE_LISTING.md`](STORE_LISTING.md) §9a about a floating "Log / Scan / Ask" button
  describes the launch build; this slice has no floating button.
- [`LAUNCH_REPORT_P0P1.md`](LAUNCH_REPORT_P0P1.md) P1-4 cites the "Vet telehealth,
  Coming soon" tile on the Today tab. With this slice the tile is on the Tools screen
  (`expo/app/tools.tsx`). The finding and the decision it asks for are unchanged.

## Medical ID

An emergency card for each pet. It is one tap from the home screen, prints as a
wallet-size card, and can be read signed out through a link the owner controls.

**Stored on the card** (`pet_medical_ids`, one row per pet, written only by the owner):
blood type, microchip number, primary vet and emergency vet (name, phone, address), up
to four people to call (name, phone, relation), and a note of up to 600 characters.

**Read live every time the card is built**, never copied onto it:

| On the card | Read from |
| --- | --- |
| Conditions | `pet_conditions` |
| Allergies | `pet_allergies` |
| Current medications | Active, current-revision `care_schedules` rows with `kind = 'med'`, plus `pet_medications` entries not already covered by a schedule of the same name |
| Recent vaccines | The eight newest `vet_records` rows in the `Vaccines` category |

One database function builds the card for every reader, so the owner's screen, a
sitter's screen, the printed card and the share link cannot disagree. A list with
nothing in it says "No medications recorded in Petwell", never "none": the card reports
what Petwell holds, not what is true of the animal.

**Who sees it**

| Reader | Sees |
| --- | --- |
| Owner | The whole card. Can edit it, print it, and turn the share link on and off |
| Co-owner | The whole card, read-only |
| Caregiver or viewer | The whole card by default. The owner's "Vet & emergency info" toggle turns the card off for that person; "Medication details" off replaces the medication list with "Medications are not shared with you" |
| Anyone with the share link | The whole card as it is at that moment, with no sign-in |
| Anyone else | Nothing |

**Share link.** Off until the owner turns it on. One live link per pet, so the code on a
printed card keeps meaning the same thing. It has no expiry: it works until the owner
turns it off, which takes two taps and takes effect at once. Turning sharing on again
makes a new link, and the old code stays dead. Deleting the pet or the account ends the
link. Turning it on and off is written to `pet_access_log`.

**Wallet card.** Two faces, each 3.375 × 2.125 inches, on one page: cut on the dashed
line, fold on the dotted line. The front is who to call: up to four contacts and both
vets, each number set apart so a long name cannot push it off the line. The back is
medications, conditions, allergies and vaccines beside the code. The card and the link
are read again when Print is pressed, so the paper shows the pet as it is then, and
prints that date. The QR code is on the card only while sharing is on.

Every entry is one line, and the lists have a fixed budget (`WALLET_CARD_LINES`: three
medications, two each of conditions, allergies and vaccines). A longer list prints
"(3 of 9, scan for all)" beside its heading. A test draws the fullest card a pet can
have and fails if anything leaves its face.

The card is laid out in tenths of a printed inch, not CSS inches, because the two are
not the same everywhere. `expo-print` on an iPhone renders a US Letter page 612 units
wide, 72 to the inch, where a browser and Android's print service use 96; a card sized
in CSS inches would print a third too large there and lose its second face off the
sheet. The screen tells the card which it is on. This comes from reading the
`expo-print` source and from rendering both scales in a browser. It has not been
printed from a phone.

**When the connection is bad.** A card already on screen stays there if a refresh
fails, and says what time it was loaded. It is taken away only when the server answers
that the reader may no longer see it. A share link that cannot reach the server says
"Couldn't load this card", not that the link is dead. The in-app card needs a connection
the first time it is opened in a session; the printed card is the offline copy.

### Version 1 card

`public.pet_medical_id(p_pet_id)` for a signed-in reader and
`public.get_shared_pet_medical_id(p_token)` for a share link return the same JSON. The
app's `MedicalIdCard` type and `isMedicalIdCard` function in `expo/lib/medicalId.ts`
define and validate it.

| Field | Content |
| --- | --- |
| `version` | Integer `1` |
| `generated_at` | When the card was built |
| `pet` | `name`, `species` (`cat` or `dog`), `breed`, `age_years`, `sex`, `weight_lb` |
| `blood_type`, `microchip_number`, `notes` | Text or null |
| `primary_vet`, `emergency_vet` | Objects with optional `name`, `phone`, `address` |
| `owner_contacts` | Up to four objects with optional `name`, `phone`, `relation` |
| `updated_at` | When the owner last saved the stored fields, or null |
| `chronic_conditions` | Items with `label`, `detail` |
| `allergies` | Items with `label`, `detail`, `severity` |
| `medications_shared` | False when the owner has not shared medication details with this reader |
| `current_meds` | Items with `name`, `amount`, `instructions`, `schedule` (an RRULE for a schedule, the owner's words for a profile entry), `time`, `source` (`schedule` or `profile`) |
| `recent_vaccines` | Items with `name`, `date`, `detail` |
| `can_edit` | Signed-in readers only: true for the owner. A hint for the screen; the write functions check the role themselves |

### Where slice 1 departs from the prompt

1. **Conditions and allergies are not stored on `pet_medical_ids`.** The prompt lists
   `chronic_conditions[]` and `allergies[]` as columns. The profile already holds both,
   so storing them again would be the second copy the prompt rules out for medications.
   They are read live like the rest.
2. **Current medications include profile medications**, not only schedules with
   `kind = 'med'`. A pet whose medications were entered on the profile before schedules
   existed would otherwise print as taking nothing.
3. **The share token is stored, not just its hash.** A vet-visit link is shown once.
   This one has to print the same code again next month from another phone. It is kept
   in a table no API role can read, reachable only through owner-only functions, and it
   is left out of data exports.
4. **No new flag on the sitter grant.** The existing "Vet & emergency info" toggle is on
   by default and was already described as covering the emergency card, so it is the
   flag. The Shared Care schema is untouched.
5. **The printable card is HTML sent to the platform's print path**, as the vet-visit
   PDF is: `expo-print` on a phone, the browser's print dialog on the web.
6. **Only the owner can read the stored row directly.** Everyone else gets the card
   from the function. A direct read would have put the owner's contact numbers in a
   sitter's own "Export all my data".

### Found while building, not changed

These are in Shared Care or CI, outside this slice. Each was seen in a test run, not
inferred.

- A pet shared with someone is also in that person's own pet list, because the list
  reads every profile row-level security lets them see. The owner screens therefore
  open for a shared pet. The Medical ID screen handles it: a non-owner gets the card
  read-only. Other owner screens were not checked.
- Someone with no pet of their own lands on "Add your first pet" and has no route to
  "Shared with me", so a sitter cannot enter an invite code without first adding a pet.
- Reloading the caregiver view or "Shared with me" in a browser shows "Access ended" or
  "Sign in to join" to a signed-in member. Both screens read the sign-in state once,
  before it is restored. Opening them from inside the app works.
- `tests/competitive.test.ts`, which runs each check for a cat and for a dog, was in
  `bun run test` but not in CI. It is now a CI step.
- The recurring-schedule checklist on the caregiver view sat inside the emergency
  section and disappeared with it. It is now its own block. This one was fixed because
  the section it sat in is the one this slice replaced.

## Home

The home screen shows the state of one animal. From the top:

1. **A row of three buttons.** Tools on the left; Log and Reminders on the right.
2. **The pets.** Round photos in a row, the selected one large in the middle with its
   name, species, breed and age under it. Swiping the row or tapping a photo selects a
   pet, and the selected pet drives everything below. The last place in the row adds a
   pet. A pet with no photo shows its initial.
3. **Three shortcuts.** Medical ID, Scan a symptom, Ask Petwell. Each opens a screen
   that already existed (`/medical-id`, the Scan tab, `/ai-assistant`).
4. **The feed.** The status line, then today's care, then the pet's record.

### Status line

One or two sentences, put together by fixed templates in `expo/lib/home/statusLine.ts`
from data the app already holds. No model writes it and nothing is stored for it; the
same inputs always give the same words. Tapping it opens the Health Score screen, which
shows what the score was computed from.

The first sentence is about the score. The score is computed on the phone, by the same
function and from the same logs as the Health Score screen, so the two cannot show
different numbers.

| When | The line says |
| --- | --- |
| Fewer than two logged areas, so no score | "Still learning Luna’s baseline." Never a number |
| The logs did not load | "Luna’s logs didn’t load, so there is no score to show." |
| Two or three logged areas | "Luna’s health score is 72 so far, from 2 logged areas." No trend |
| Four or more, and an earlier saved score to compare with | "Luna’s health score is 84, up 5 since Nov 24." Or "down 5", or "steady" when the two are within 2 points |
| Four or more, and nothing to compare with | "Luna’s health score is 84." |
| The logs are still loading | Nothing is stated. The row reads "Reading Luna’s logs…" |

A trend needs coverage at both ends. Today's score and the earlier one must each rest
on four or more logged areas, because with fewer the areas being scored can differ from
one day to the next. The earlier score is the most recent one saved 1 to 30 days before
today. Petwell saves a score only when the Health Score screen is opened, once per pet
per day, so an owner who has not opened that screen on an earlier day sees a score with
no trend.

The second sentence carries up to two facts, joined by a semicolon:

- **Symptom checks**: "Symptom check Nov 28: Vomiting, monitor at home", with ", plus 2
  more" when there are several. Nothing records a check as resolved, so "open" means
  made in the last 14 days (`OPEN_WATCH_DAYS`). The most urgent is named first, then
  the newest. Signed in, these are read from `triage_results`; without a backend, from
  the checks the owner added to the timeline. A check is readable only by the account
  that ran it, so one person's check is not on another person's line for the same pet.
- **Today's care**: "2 of 3 care tasks done today", or "no care tasks today".

A fact that could not be read is left out. It is never reported as zero. The colour
bar beside the line is the worse of the score's band and the most urgent open check,
so a calm colour never sits beside "same-day vet".

### The feed and its allowlist

Everything under the shortcuts is an item in one feed, and an item is one of four
kinds, listed in `expo/lib/home/feed.ts` as `HOME_FEED_TYPES`:

| Kind | What it is |
| --- | --- |
| `status` | The status line |
| `care_task` | Something to do for the pet today: a row of the daily checklist, or one occurrence of a recurring schedule. A scheduled task can be ticked once it is due, and ticking it calls `complete_care_schedule`, the same function the Reminders checklist uses |
| `nudge` | Reserved for slice 3. Nothing produces one yet and the component draws nothing for it |
| `record_event` | The three newest entries on the pet's timeline. Demo pets also show their sample upcoming items |

The list is closed, and it is closed in four places:

1. **The type.** `HomeFeedItem` is a union of the four. A fifth does not compile. The
   test file holds a promo item under `@ts-expect-error`, so the typecheck fails if the
   union is ever widened to admit it.
2. **Where a feed is built.** `buildHomeFeed` throws on anything else.
3. **Where a feed is drawn.** `HomeFeed` filters what it is handed through the list
   before drawing, whatever the caller's types said, and its renderers are a map keyed
   by the list, so there is no code path that draws a fifth kind.
4. **The screen around the feed.** `expo/tests/homeFeed.test.ts` reads the source of
   the home screen and pins the components it may draw, their order, and the files in
   `components/home/`. It fails on an import of the paywall, the marketplace or the AI
   client, and on selling words in the screen or the feed. CI runs it as its own step,
   "Home status line and closed feed allowlist".

Adding a kind means editing the list and the test that pins it, in the same change,
where a reviewer sees both.

### What left the home screen

| Was on Home | Now |
| --- | --- |
| Greeting ("Good morning. Luna has 2 care items today.") | Removed. The count of tasks done is on the status line |
| "Health status" card showing the profile's status, recent-change and risk-watch text | Removed. That text is typed in or defaulted ("Stable", "New"), not measured. The status line replaces it |
| Smart insight card | Removed. For a real pet it only ever said to keep logging |
| Patterns preview | On the Timeline tab, where it already was, and under Tools |
| Weekly digest card | Moved to the Timeline tab |
| Quick actions and the Integrative care grid | Moved to a new Tools screen (`/tools`), one tap from Home |
| Trends row | Removed. The Timeline tab draws the same series larger. The appetite series was fed by no log category and is no longer drawn anywhere |
| "Today's care" and the recurring checklist | The `care_task` rows of the feed. The 14-day checklist is still on Reminders |
| "Upcoming" | The `record_event` rows of the feed |
| Floating "Log / Scan / Ask" button | Log is a button in the top row. Scan and Ask are shortcuts |
| A dot on the Reminders bell, always lit | Removed. It did not mean anything was waiting |

The components and data that only the old screen used were deleted with it:
`HealthScoreBadge`, `MiniTrend`, `Sparkline`, and the provider's `smartInsight` with
its sample text.

### Where slice 2 departs from the prompt

1. **The status line is the first item of the feed**, of kind `status`, not a separate
   block above it. The prompt lists `status` among the feed's item types, so it is one.
2. **"Open watch items" means symptom checks from the last 14 days.** There is no
   field that marks a check as resolved.
3. **A trend is stated only with coverage at both ends**, and only against a score
   saved 1 to 30 days earlier. The prompt asks for the score's trend "with its
   confidence rules"; the rules say a score from two or three areas has low confidence,
   and a difference between two such scores is not a trend.
4. **Record events are the three newest timeline entries.** The prompt names the kind
   and not its contents.
5. **The tool directory moved to its own screen.** The prompt's layout has no place
   for it and the allowlist does not admit it.
6. **A row of three buttons sits above the pets**: Tools, Log and Reminders. The prompt
   puts the pets at the top and does not say where logging, reminders or the rest of
   the app are reached from. Log was a floating button, and on a 320-point phone that
   button sat on top of the status line.

### Found while building, not changed

- React Native Web 0.21 ignores `accessibilityState`. In a browser the old care rows,
  and the blood-type choices on the Medical ID screen, are not announced as checked or
  selected. The new task rows use `aria-checked`, which both platforms read. Other
  screens were not swept.
- The backend client retries a `503` or `520` three times, and the query layer retries
  three times on top of that. A read that keeps failing takes about 35 seconds to be
  shown as failed; a `500` takes about 7.
- "Today" was the UTC date, and a log was stamped with it. This has since been changed:
  see "Dates" below.
- Upcoming items exist only for the demo pets. For a real pet the old "Upcoming"
  section was always empty.
- The daily checklist (`care_tasks`) has no screen that creates a task for a real pet.
  Real care tasks come from recurring schedules.
- The pet switcher on the other tabs still shows the profile's status text ("Stable",
  "New") beside each pet.

## Dates

"Today" is the calendar date on the phone. It is the date a log is filed under, the
day "Today's care" covers, and the day the Timeline calls Today.

It used to be three different things. Logs were dated from the UTC clock, so a log
made at 8:30 in the evening in California was filed under the next day. The recurring
checklist already counted the phone's own day, midnight to midnight. The Timeline
compared a day's midnight with the current time and rounded, which called every log
made that afternoon "Yesterday". All of it now goes through `expo/lib/localDate.ts`:

| What | Rule |
| --- | --- |
| Today (`todayIso` from the provider) | The phone's calendar date, kept current by `useLocalToday`: a timer set for midnight, a check every 30 seconds, and a check on coming back to the app |
| The date on a new log, scan, food result, symptom check added to the timeline, or saved score | Today, as above. The database stores the date the app sends |
| "Today's care" and the Reminders checklist | From the start of today on the phone to the start of tomorrow |
| The Timeline's "Today" and "Yesterday" | A comparison of calendar dates with today. A date after today is shown as its date and never called Today |
| A symptom check on the status line | The date it was on this phone when the check was made |
| The vet report's "last 7 days", and a program's start date | Counted from the phone's date |
| The demo pets | Unchanged. They keep their fixed sample date in demo mode |

Day arithmetic is done on the calendar, not by adding 24 hours, so the two days a year
that are 23 and 25 hours long count as one day each. `expo/tests/localDate.test.ts` runs
the rules in seven time zones, and `expo/e2e/production/local-day.production.ts` runs
the app in a browser set to California at 8:30 pm and then past midnight.

What this does not change:

- **Logs already saved keep the date they were saved under.** One made on a past
  evening stays filed a day late. Nothing stored says what time zone it was made in, so
  it cannot be corrected safely.
- **A document photo added under Records is dated by the database**, in UTC
  (`attach_vet_document` uses `current_date`). Moving that to the phone's date needs a
  change to that function, which means a migration.
- **The server's own jobs and AI functions** still reckon in UTC. None of them files
  anything under a day the owner sees.

## Export failures

When an export does not finish, the screen says which part failed and offers to try
again. There are two parts, and they leave the owner in different places:

| What failed | The message |
| --- | --- |
| The records could not be read from the server | "Couldn’t load Miso’s records from Petwell, so nothing was exported. Check your connection and try again." |
| The records arrived and the file could not be made | "Miso’s records loaded, but the JSON file couldn’t be saved on this device. Try again." For a PDF: "… but the PDF couldn’t be created on this device." |

"Export pet records" used to show the message of a form that failed to save ("Couldn’t
save. Your entry is still here."). "Export all my data" used to put its result at the
foot of the Settings screen, out of sight of the button; it is now directly under the
button, with "Try again" beside a failure.


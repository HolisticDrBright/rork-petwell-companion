# Petwell Petcube counter-pack

Seven additions on top of the competitive upgrades in
[`COMPETITIVE_UPGRADES.md`](COMPETITIVE_UPGRADES.md), built one slice at a time. This
file records what each built slice does, what releasing it needs, and where it departs
from the build prompt.

| Slice | Status |
| --- | --- |
| 1. Medical ID | Built. The migration is staged in the repository and has not been applied to a Supabase project |
| 2. Home restructure, status line, feed allowlist | Not started |
| 3. Nudge rules and cards | Not started |
| 4. Ask Petwell bar | Not started |
| 5. Onboarding momentum card | Not started |
| 6. Expenses | Not started |
| 7. Consult outcome loop | Not started |

## Release setup

- Apply `supabase/migrations/20261130150000_pet_medical_id.sql` after the upgrade
  migrations it builds on, on a staging project first. `./scripts/run-sql-checks.sh`
  applies every migration to a throwaway local Postgres and runs the checks in
  `supabase/tests/`; CI runs it on every push. It does not touch a Supabase project and
  does not prove anything about Supabase Auth, Storage or Realtime.
- Ship the migration before the app build. "Export all my data" and "Export pet
  records" read the new table and fail without it. The Medical ID screen itself says it
  could not load, and a sitter's view falls back to the conditions and allergies list
  it showed before.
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

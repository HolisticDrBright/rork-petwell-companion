# Petwell — App Store & Google Play store listing

Store-listing copy and metadata for **Petwell** (iOS App Store + Google Play).

**December 30, 2026 · US paid release candidate.** Use these descriptions after validating the store release. [Build 16](STORE_RELEASE_CHECKS.md#ios-build-16) is an internal checkout test. The private photo preview must stay out of store submissions.

Use https://www.getpetwell.app/ and info@getpetwell.app. Verify the four hosted pages in section 6 against the release, including the subscription terms. Confirm reviewer access and store credentials before submission.

This repository is **public**. Never write a reviewer password, or any other
credential, into this file.

The copy is written to match what the app actually does and to use conservative,
honest language. It avoids diagnosis claims, purity or "safest" claims, and any
"lab-verified" language that public lab evidence does not support.

---

## 1. App name & taglines

- **App name:** Petwell
  - Several other App Store apps use "PetWell" or "Pet Well" in their names. Record the
    exact name App Store Connect accepted, and use that same spelling on the public
    pages — Google checks that the deletion page names the app as the listing does.
- **Subtitle (iOS, ≤30 chars):** `Pet health, tracked with care` (29)
  - Alternates (all ≤30): `Pet care, records & triage` (26) · `Calmer pet health tracking` (26) · `Your pet's health companion` (27)
- **Promotional text (iOS, ≤170 chars):**
  > Track daily care, log symptoms for possible-cause guidance, keep one health timeline, and export a vet-ready report. Honest about what we can and can't tell you.
  - (161 chars. Promotional text can be updated anytime without a new build.)

---

## 2. Descriptions

Use plain text in both stores and verify US pricing at submission. Exclude experimental symptom interpretation from public previews and screenshots.

### 2a. App Store — full description (≤4,000 chars)

> Petwell brings your dog’s or cat’s health history, nutrition and daily care together. When something changes, you can look back at what happened, decide what to ask and bring a clearer history to your vet.
>
> Notice a change
> Answer guided questions about the signs you see. Review possible explanations, warning signs and questions to discuss with your veterinarian. Save a photo and notes to your pet’s timeline. The guided check uses your answers. A photo cannot rule out an emergency.
>
> Explore food and supplements
> Open Tools and choose Trusted picks to compare ingredients, evidence and cautions for your pet. Product links open the seller’s site. Petwell may earn a commission through marked affiliate links at no extra cost to you.
>
> Record a diet change and follow appetite, stool and other observations over time. Talk to your veterinarian before changing treatment, food or supplements.
>
> Keep a separate record for each pet
> Log weight, medications, visits and reminders. Share a summary with your vet. Give another caregiver access to the records you choose.
>
> Control your data
> AI tools are optional and off by default. With your permission, Petwell sends the information you submit to OpenAI to explain results or draft a summary. Processing files requires separate permission. Review all AI output for errors. Use Settings to manage permissions, export data or delete your account.
>
> Petwell Pro
> Sign in with email and password. Adding pets you own and starting AI analyses require an active subscription or trial. When a plan ends you can still view existing records, log care manually, use emergency guidance, export data and delete your account.
>
> US monthly prices
> Individual covers one pet for $9.99.
> Family covers up to four pets for $14.99.
> Unlimited covers any number of pets for $19.99.
> Shared pets do not count. AI usage limits apply to all plans.
>
> Eligible subscribers can try Pro free for 14 days. Check the offer before confirming. Without a trial, billing starts when you confirm. Otherwise, billing starts after the trial. Plans renew monthly unless canceled. Manage or cancel in your App Store account at least 24 hours before renewal.
>
> Petwell is for adults caring for dogs and cats. It provides educational information. It cannot diagnose, prescribe or replace a veterinarian. For a possible emergency, contact an emergency veterinarian immediately.
>
> Terms of Use https://www.getpetwell.app/terms.html
> Privacy Policy https://www.getpetwell.app/privacy.html

### 2b. Google Play — short description (≤80 chars)

> `Holistic dog and cat care with symptom guidance, food checks and vet records.` (77)

Alternate (≤80): `Track your pet's health honestly: care, triage, records & food checks.` (70)

### 2c. Google Play — full description (≤4,000 chars)

> Petwell brings your dog’s or cat’s health history, nutrition and daily care together. When something changes, you can look back at what happened, decide what to ask and bring a clearer history to your vet.
>
> Notice a change
> Answer guided questions about the signs you see. Review possible explanations, warning signs and questions to discuss with your veterinarian. Save a photo and notes to your pet’s timeline. The guided check uses your answers. A photo cannot rule out an emergency.
>
> Explore food and supplements
> Open Tools and choose Trusted picks to compare ingredients, evidence and cautions for your pet. Product links open the seller’s site. Petwell may earn a commission through marked affiliate links at no extra cost to you.
>
> Record a diet change and follow appetite, stool and other observations over time. Talk to your veterinarian before changing treatment, food or supplements.
>
> Keep a separate record for each pet
> Log weight, medications, visits and reminders. Share a summary with your vet. Give another caregiver access to the records you choose.
>
> Control your data
> AI tools are optional and off by default. With your permission, Petwell sends the information you submit to OpenAI to explain results or draft a summary. Processing files requires separate permission. Review all AI output for errors. Use Settings to manage permissions, export data or delete your account.
>
> Petwell Pro
> Sign in with email and password. Adding pets you own and starting AI analyses require an active subscription or trial. When a plan ends you can still view existing records, log care manually, use emergency guidance, export data and delete your account.
>
> US monthly prices
> Individual covers one pet for $9.99.
> Family covers up to four pets for $14.99.
> Unlimited covers any number of pets for $19.99.
> Shared pets do not count. AI usage limits apply to all plans.
>
> Eligible subscribers can try Pro free for 14 days. Check the offer before confirming. Without a trial, billing starts when you confirm. Otherwise, billing starts after the trial. Plans renew monthly unless canceled. Manage or cancel in your Google Play account at least 24 hours before renewal.
>
> Petwell is for adults caring for dogs and cats. It provides educational information. It cannot diagnose, prescribe or replace a veterinarian. For a possible emergency, contact an emergency veterinarian immediately.
>
> Terms of Use https://www.getpetwell.app/terms.html
> Privacy Policy https://www.getpetwell.app/privacy.html

## 3. Keywords & tags

### 3a. App Store keywords (≤100 chars, comma-separated, no spaces after commas)

```
pet health,dog,cat,pet care,symptom,vet records,reminders,pet food,wellness,health tracker,pet log
```
*(Avoid competitor names and unsubstantiated terms like "clean" or "toxin-free.")*

### 3b. Google Play

- Play has no keyword field — relevance comes from the title, short description, and full description above.
- **Category:** see §4a. Do not tag the app as a diagnostic or medical-device tool.

---

## 4. Category & age rating

### 4a. Category — recommended: Lifestyle (primary), Health & Fitness (secondary)

This reverses the earlier recommendation of **Medical**. Three reasons:

1. Apple reviews the Medical category against Guideline 1.4.1, which says medical apps
   that "could be used for diagnosing or treating patients may be reviewed with greater
   scrutiny." Petwell's own position is that it does neither.
2. Choosing Medical while the description says "not a medical device" is a
   contradiction a reviewer can see on one screen.
3. Pet-care trackers conventionally sit in Lifestyle, which is where an owner looks.

**Either health category triggers one more declaration.** Since March 2026 Apple asks
any app whose primary or secondary category is Health & Fitness or Medical — or that
answers "frequent" to medical or treatment information in the age rating — to declare
whether it is a regulated medical device before it can be distributed in the US, UK or
EEA. Apple's help page lists what counts, such as FDA clearance or registration, or UK
self-certification. Nothing in this repository suggests Petwell has any of those, so
the expected answer is **No** — confirm that before declaring. It is answered under
App Information → App Store Regulations & Permits, by the Account Holder or an Admin.

The category is the owner's decision. On Google Play choose the closest equivalent and
keep the "informational guidance, not a diagnosis, not a medical device" framing
identical to the review notes (§8).

### 4b. Age rating — expect 16+ on Apple, not 4+

The earlier target of 4+ was written against the old questionnaire. Apple replaced it
in 2025; the tiers are now 4+, 9+, 13+, 16+ and 18+. The question that decides
Petwell's rating is **Medical or Treatment Information**, which Apple defines as
"content that provides diagnoses or guidance around the management of medical
conditions or health and wellness." *Infrequent* maps to 13+ and *Frequent* to 16+.

Symptom guidance, condition protocols and a toxin reference are what Petwell is for,
so the honest answer is **Frequent**. Petwell already describes itself as an app for
adults, so 16+ costs it nothing. Answering lower risks a rejection under Guideline
2.3.6, which requires the questions to be answered honestly.

*The definition and the tier mapping above were read from Apple's age-ratings reference
on 2026-11-20 through a summarising reader, not copied verbatim. App Store Connect
computes the rating as you answer, so treat the console as the authority and record
what it shows.*

**Answers to give (record what you actually submitted):**

| Question area | Answer | Why |
| --- | --- | --- |
| Parental controls · Age assurance | No | The app has neither |
| Unrestricted web access | No | Outbound links open specific pages (FDA notices, brand pages, hotlines); there is no browser |
| User-generated content | No | Care Circle shares one owner's records with people they invite. There is no feed and no public content. If the in-console definition covers any user-to-user sharing, answer Yes — it cannot push the rating above 16+ |
| Messaging and chat | No | No user-to-user messaging. The AI assistant is a user-to-AI helper; read the in-console definition before answering |
| Advertising | No | No ads and no ad SDK. Affiliate store links are disclosed where they appear |
| Violence · Sexual content · Profanity · Horror | None | |
| Alcohol, tobacco or drug use or references | Infrequent | The toxin reference has entries for alcohol, marijuana/THC, nicotine and human medicines, as things that poison pets |
| Medical or treatment information | **Frequent** | Core purpose of the app (see above) |
| Health or wellness topics | Yes | Care checklists, diet and supplement information |
| Gambling, contests, loot boxes | None | |
| In-app purchases | Yes | Include all three US monthly subscriptions with the first Apple version. |

- **Target audience (Play):** adults. State that the app is **not directed at children
  under 13** (matches the privacy policy) and do **not** opt into "Designed for
  Families."
- **Google Play:** IARC returned ESRB Teen for North America on December 22. The intended Play audience is 18 and over. The optional Google block on minors is off. Petwell discloses online content, invited user interaction, purchases, and written safety references in the toxin guide.

---

## 5. Privacy declarations

Use this to fill Apple's **App Privacy** questionnaire and Google Play's **Data safety**
form. Petwell does not use any data for tracking or third-party advertising, and shows
no ads.

Two rows depend on how the production build is configured, which the repository does
not record. **Confirm both before filing** (report rows P1-6 and Q5):

- **Purchase History** is collected only if the RevenueCat key is set in the production
  build environment.
- **Diagnostics** are collected only if the Sentry DSN is set there.

### 5a. Apple — App Privacy questionnaire, answer by answer

**"Tracking" is No for every row.** Petwell does not use an ad SDK or advertising identifier.
RevenueCat provides subscription analytics. Its [Apple privacy guidance](https://www.revenuecat.com/docs/platform-resources/apple-platform-resources/apple-app-privacy)
and [country reporting](https://www.revenuecat.com/docs/dashboard-and-metrics/customer-profile)
cover purchase history and the country inferred from the IP address.

| Apple data category | Collect | Linked | Purposes | What it is in this build |
| --- | --- | --- | --- | --- |
| Contact Info → **Email Address** | Yes | Yes | App Functionality | Every user. An account is required, and the address is also used to send confirmation and reset emails |
| Identifiers → **User ID** | Yes | Yes | App Functionality | The account ID the backend assigns to each user. Apple's definition of this type covers an account ID that a developer assigns |
| User Content → **Photos or Videos** | Yes | Yes | App Functionality | Pet profile photo, scan and label photos, record images |
| User Content → **Other User Content** | Yes | Yes | App Functionality | Pet profiles, logs, records and documents, triage answers, notes, reminders, and what the user submits to AI when AI is on |
| Purchases → **Purchase History** | Yes | Yes | App Functionality, Analytics, Other Purposes | Subscription access, restoration, renewals, refunds, reporting and commission accounting |
| Location → **Coarse Location** | Yes | Yes | Analytics | Country inferred from IP for subscription reporting. No GPS permission is needed. |
| Diagnostics → **Crash Data** | Yes *(if configured)* | **No** | App Functionality | Sentry, with `sendDefaultPii: false` and user, request and content fields stripped before sending |
| Diagnostics → **Performance Data** | Yes *(if configured)* | **No** | App Functionality | Sentry traces at a 10% sample (`tracesSampleRate: 0.1`) |
| Diagnostics → **Other Diagnostic Data** | Yes *(if configured)* | **No** | App Functionality | Sentry error events that are not crashes |

**Not collected — answer No:** Precise Location, Contacts, Browsing
History, Search History, Device ID or advertising identifier, Financial Info, Sensitive
Info, Audio Data, Usage Data, Gameplay Content.

**Health & Fitness → Health is a judgment call.** Apple defines it as "health and
medical data … or any other user provided health or medical data" and does not mention
animals. Petwell stores the *pet's* health records, not the user's, so they are
declared above as Other User Content. Adding Health as well (linked, App Functionality)
is permitted over-declaration; it would tell users the app collects *their* health
data, which it does not. Decide once and keep the answer.

The Apple draft has 13 data types as of December 22, 2026. The iOS privacy manifest
in `expo/app.json` covers subscription analytics, account identifiers, diagnostics
and the contact fields used by Medical ID, among other data types.
Verify the combined privacy report from the archived iOS build before submission.

### 5b. Google Play Data safety

Saved to the US Play draft on December 22, 2026. The form lists email/password sign-in, encryption in transit and [account deletion](https://www.getpetwell.app/delete-account.html). The categories below are collected, with no independent third-party use declared. They are treated as retained beyond the immediate request. Review the actual Android release against [Google's definitions](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en) and [RevenueCat’s guidance](https://www.revenuecat.com/docs/platform-resources/google-platform-resources/google-plays-data-safety) before submission.

| Data type | Collection | Purpose |
| --- | --- | --- |
| Email address, user IDs | Required | App functionality and account management |
| Purchase history | Required | App functionality, account management and analytics |
| Approximate location | Required | Analytics. Conservative selection for country inferred from IP. No GPS sharing. |
| Crash logs, diagnostics, app interactions | Required | Analytics. Verify actual Sentry events and any installation identifiers. |
| Photos, files and docs | Optional | App functionality, including attachments and opted-in AI |
| Other in-app messages | Optional | App functionality for AI chat |
| Contacts | Optional | App functionality for manually entered Medical ID contacts |
| Other user-generated content | Optional | App functionality and personalization for pet records |
| Other actions | Optional | Account management for creator codes |

Pet health records are user-generated content. The app does not ask for a person's health or fitness history. Account deletion, data export, scan photo deletion and AI history controls are in Settings. Verify the Android package, actual data transfers, consent screens and SDK versions. In particular, confirm IP-derived country, device identifiers, search history, performance tracing and the optional document workflow. Correct the draft and update the policy if any behavior differs. Do not use a test phone with real records.

### 5c. Medical ID

The release includes [Medical ID](PETCUBE_COUNTER_PACK.md). The published policy describes optional veterinary clinic details, emergency contacts, invited caregivers and share links. Names and numbers are entered manually. The app does not request the device address book. Google’s Contacts entry covers the people and clinics entered by the owner. Recheck any user-initiated transfer exemption before submission.

Apple’s privacy manifest includes Name, Phone Number and Physical Address, linked to the account for app functionality. Include these optional fields when reconciling the App Store Connect form. They may belong to another person or a clinic. Include the pet's microchip number, blood type and notes under Other User Content.

### 5d. Creator codes and purchase history

The release includes [creator codes](CREATOR_CODES.md). The app stores the optional code with the account, and RevenueCat processes it on Petwell's behalf. A payment or refund is recorded under a pseudonymous subscriber identifier. Creators receive totals. Account deletion removes the account association while the transaction ledger remains for accounting. Reassess sharing if an individual subscriber's details ever reach a creator.

On Apple, linked Purchase History covers App Functionality, Analytics and Other Purposes. The optional creator code falls under linked Other Data Types for Other Purposes. Neither entry is used for tracking. Check both against the current App Store Connect form. The Google form includes both rows in section 5b. Confirm each field before any submission.

---

## 6. URLs & contact

The four pages were published and verified on December 22, 2026. For future updates,
generate them with `bun run export:legal` from `expo/`. Upload only `privacy.html`,
`terms.html`, `support.html` and `delete-account.html` to the getpetwell.app
document root. Preserve the existing homepage, affiliates and redirects.

| Console field | Value |
| --- | --- |
| Support URL | https://www.getpetwell.app/support.html |
| Privacy Policy URL | https://www.getpetwell.app/privacy.html |
| Account deletion URL | https://www.getpetwell.app/delete-account.html |
| Terms of Use | https://www.getpetwell.app/terms.html |
| Marketing URL | https://www.getpetwell.app/ |
| Support email | info@getpetwell.app |
| Copyright | 2026 The Holistic Approach LLC |

The homepage returned HTTP 200 on December 3. The four companion pages returned
404 before upload. Verify each link before saving the store fields.

**After the pages are live,** run this and paste its table into the report:

```
./scripts/check-public-urls.sh <the base URL>
```

It fetches each page anonymously as a desktop and as a phone, and fails if a page is
missing, is not HTML, still carries a draft marker, or if the deletion page lacks the
parts Google asks for.

---

## 7. "What's New" (release notes template)

**Version 1.0.0 (initial release)**
> Welcome to Petwell — a calmer way to care for your pet's health.
> - Daily care hub with reminders for meals, meds, refills, vaccines, and appointments
> - Adaptive symptom guidance that shows possible causes and next steps (never a diagnosis)
> - One health timeline: logs, trends, patterns, records, and documents in one place
> - Food intelligence graded by real evidence — honest "no public test found" when that's the truth
> - Vet-ready reports, with free data export
> - Privacy you control: export and delete built in

*(Add a support address to the last line only once the mailbox in §6 is confirmed.)*

**Subsequent updates (template):**
> What's new in this update:
> - <highlight 1 — user-facing benefit, plain language>
> - <highlight 2>
> - Fixes and refinements to make Petwell faster and steadier.
> As always: Petwell offers guidance, not a diagnosis, and is not for emergencies.

---

## 8. App Review notes

### 8a. Where the reviewer's sign-in goes

The build requires an account, and Guideline 2.1 asks for "demo account info" when an
app includes a login.

- **Apple:** App Store Connect → the version → App Review Information → tick *Sign-in
  required* → *User name* and *Password*.
- **Google:** Play Console → App content → App access → *All or some functionality is
  restricted* → add instructions and credentials.
- **TestFlight external testing**, when it is opened later: Test Information → Beta
  App Review Information has its own sign-in fields.

**The password goes in those fields and nowhere else** — not this file, not a chat,
not an issue. This repository is public.

The account must be confirmed in advance (a reviewer cannot receive its confirmation
email) and should hold one sample pet with a few logs, so no screen is empty. It must
not be anyone's real account. Confirm sign-in and sample data again before submitting.

Reviewers routinely test account deletion, which destroys the review account. Check
that it still exists before every resubmission.

Google has a separate, non-admin reviewer with two fictional pets and six timeline entries. Its access follows the account ID even if plan enforcement changes. It can use subscriber features without a trial. The private clinical photo preview is excluded. Use the private credentials already entered in Play Console. The Apple reviewer is separate. Neither password belongs in this repository.

### 8b. Notes to paste (≤4,000 chars)

> **What Petwell is:** An informational pet-health companion: daily care, reminders, adaptive symptom guidance, a health timeline, food evidence lookup, and vet-ready reports. It provides guidance only. It does not diagnose, is not a medical device, and is not for emergencies. Emergencies and suspected poisoning route out to a veterinarian, an emergency clinic, the ASPCA Animal Poison Control Center (888-426-4435) and the Pet Poison Helpline (855-764-7661) by one-tap calling.
>
> **Sign-in (required):** Petwell requires an account (email and password). A review account is in the Sign-In Information fields. It is confirmed and contains fictional examples. To see sign-up instead, create an account with any email address: we send a confirmation link from the sender "Petwell"; open it on the device, then sign in.
>
> **Account deletion (5.1.1(v)):** Records tab → gear icon at the top right → Settings → scroll to the bottom → "Delete account & data" → "Delete everything". Deletion is immediate and permanent: the account, pets, logs, photos, documents and reports are removed and the same sign-in stops working. If you delete the review account and need another, reply to this submission and we will supply one.
>
> **Purchases** — Open Settings → Petwell Pro. Individual covers one owned pet, Family covers four, and Unlimited has no pet limit. Each monthly plan offers eligible users a 14-day trial. Use the store test environment to check access, restore and manage subscriptions. Without a plan you can view records, log care, use emergency guidance, export data and delete the account. Adding pets or requesting new AI analyses needs a plan or trial. Optional creator codes have no effect on the price or access.
>
> **Symptom photos** — Save photos to the timeline and use the guided check. The public version excludes experimental symptom photo interpretation. Food label reading is separate.
>
> **AI (optional, off by default):** AI helpers are off until the user turns them on in Settings → AI; document processing is a separate toggle. The notice beside the toggle states that submitted text or files are sent to our AI provider (OpenAI) through our backend. With AI off, the app directs you to settings before starting analysis. AI never diagnoses or prescribes, and the emergency and poison routing is deterministic and shows regardless of model output. No model API key ships in the app.
>
> **Permissions:** Camera — to photograph a pet-food label (Scan tab → Food Intelligence → Photo). Photos — to choose a pet photo, a label image or a record image. Notifications — local reminders the user creates (Settings → Reminders). There is no push-notification server.
>
> **Privacy:** Users can export all data as JSON, delete stored scan photos, delete AI history, and delete their account in the app. We do not sell data, show ads or track users. Crash reporting runs with personal data stripped.
>
> **Product comparisons** — With a pet selected, open Tools → Trusted picks. This marketplace compares physical products and displays cautions. An urgent concern can pause recommendations. Retail links open external sellers. Petwell labels affiliate links and does not sell or fulfill these products. The subscription is purchased separately through the app store.
>
> **Devices** — Petwell does not pair wearables or import collar data. The sample controls are for development only. A direct link to the retired Devices shortcut explains that syncing is unavailable.

**Add this paragraph only if the telehealth entry is still in the submitted build**
(report row P1-4 recommends removing the entry instead):

> **Vet telehealth:** This entry is labelled "coming soon" and offers only a "Notify me when booking opens" request. No telehealth service is provided in this version.

---

## 9. Assets

### 9a. Screenshots

The English (US) Apple draft has six 1179 × 2556 previews for iPhone with
Dynamic Island (medium display). These use the web version with fictional records.
See [the screenshot guide](store-screenshots/README.md) for reproducible capture
steps. The iOS configuration has `supportsTablet` set to false.

Compare the previews with the tested iPhone release. Replace any mismatched
screens and exclude private previews. Separately, capture the actual purchase
screen for each [subscription review](https://developer.apple.com/help/app-store-connect/reference/in-app-purchase-information/).

The Google draft has six phone previews captured from the web version with
fictional data. Compare them with the actual Android build before submission.
Replace any that misrepresent the app or omit important controls.

### 9b. Icon & splash

| Asset | File | Current | Needed |
| --- | --- | --- | --- |
| App icon | `expo/assets/images/icon.png` | 1024×1024 | ✅ correct |
| Android adaptive icon | `expo/assets/images/adaptive-icon.png` | — | foreground art with the safe zone respected (the outer ~18% gets masked) |
| Splash | `expo/assets/images/splash-icon.png` | **512×512** | ⚠️ ask the designer for a **1024×1024** export |

The splash asset is a polish item. At `resizeMode: "contain"` a 512px image is
upscaled on large phones, so it can look soft. It won't fail review.

---

## 10. Pre-submission checklist (metadata)

- [ ] Public pages are live and `./scripts/check-public-urls.sh` passes against them (§6).
- [ ] Someone has received a test message at the support mailbox (§6).
- [ ] The review account exists, is confirmed, holds a sample pet, and its password is only in the console (§8a).
- [ ] Attach all three monthly plans to the first Apple submission with review screenshots and check US availability.
- [ ] Subtitle ≤30, promo text ≤170, App Store keywords ≤100, Play short description ≤80, full descriptions ≤4,000.
- [ ] App Privacy (Apple) and Data safety (Play) match §5 **and** the production build's configuration; Tracking is No.
- [ ] The iOS privacy manifest in `expo/app.json` matches §5a.
- [ ] Category set per §4a, and the regulated-medical-device question answered "No".
- [x] Google Play age questionnaire completed. North America received ESRB Teen. Audience is 18 and over.
- [ ] Verify the Apple age questionnaire and record the resulting rating.
- [ ] Screenshots regenerated from the fixed build (§9a).
- [ ] Copyright carries the seller's legal name.
- [ ] Review notes (§8b) pasted, with the telehealth paragraph included or omitted to match the build.

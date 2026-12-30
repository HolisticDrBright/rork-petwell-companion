# Petwell US store release

Updated December 30, 2026, Pacific time. The latest checks covered the archived iOS package, the release source and the four hosted pages. Android internal testing was updated on December 24. The Apple and reviewer account checks below were last run on December 22. This record does not authorize public release.

## What is ready

- Apple version 1.0 is in Prepare for Submission with manual release and US availability only. The US download price is $0.00. The monthly starting prices are $9.99 for Individual, $14.99 for Family and $19.99 for Unlimited. Each introductory offer shows two free weeks for eligible subscribers from December 19, 2026 with no end date. Confirm eligibility on the device.
- The English (US) listing retained six 1179 × 2556 screenshots after reload. Home, Timeline, Tools, Food Intelligence, toxin search and Patterns appear in that order. They show the web app with fictional records. Compare them with the release on iPhone and capture the separate checkout screens for review.
- The unpublished Apple privacy draft retained 13 data types. Purchase history and country inferred from IP are linked to the account for subscription analytics, with no tracking. The iOS manifest and in-app policy have matching updates for the next build. The public privacy page was updated and all 12 sections were checked. Verify the combined privacy report from the final archive before publishing the Apple answers.
- The public release profile checks the correct store key, monthly offering, price and trial. It disables the two-person symptom photo preview. Checkout requires an eligible account on the server. Public enforcement remains off during testing.
- The Apple reviewer signed in with one fictional dog and three example entries. Both reviewers have customer access without a trial or paid plan. Only the Apple account is also an approved checkout tester. On iOS the next release uses the server's appleReviewCheckout flag to keep the subscription sheet available during review. Build 16 predates this flow. Do not submit that build. Test switching accounts and refreshing access on the next iPhone candidate.
- A separate Google reviewer signed in, read Clover and Fig and six fictional timeline entries, and refreshed access using the app's live service. The account has no administrator role, no paid plan, no requirement to purchase, and no private preview grant. Google confirmed the private review form was saved. The grant in private.store_review_access is bound to one account ID. It is removed on deletion. Recheck both reviewer logins before submission and after any deletion test.
- Both photo endpoints route an uncertain exposure to emergency help without a plan, image or AI call. The public interface provides manual photo records and guided checks. The 33 draft guides show observation prompts, referral warnings and vet questions. Keep proposed actions out of user flows until reviewed.
- Build 16 demonstrated the Individual trial, conversion and a subsequent paid-period test renewal. Petwell also refreshed the active test period. This account has no affiliate code. Its transactions must never accrue commission.
- RevenueCat has a separate Android offering with all three monthly products attached to Petwell Pro. Google Play recognizes the merchant profile. Each Google product below has an active, US-only monthly base plan and one active 14-day free trial for users who have never had any Petwell subscription on Google Play. The offer runs indefinitely. Store configuration is verified. On-device payments are unverified.
- On December 24 after internal release, RevenueCat displayed **Valid credentials** for com.holisticdrbright.petwell. All three checks passed, including validating subscription purchases, reading the in-app catalog and reading the subscription catalog and base plans. The earlier package lookup error cleared without expanding the service account beyond Petwell. Google developer notifications are connected. The last notification at 23:15 UTC on December 22 was a connectivity test. End-to-end transactions still need verification.
- Google cleared all 11 initial setup tasks and lists the default English listing as ready to send for review. The listing includes the app icon, feature graphic, Lifestyle category, website, support email and privacy URL. The six approved phone captures show the web rendering at 1080 × 1920 with fictional records. Google ordered them Home, Tools, toxin search, Timeline, Patterns and food scan. Compare each with Android before sending the listing. Replace any inaccurate screen.
- The owner confirmed the developer policy and export declarations. The government app, financial services and ads answers are No. Health is Other with pet wellness described. IARC returned ESRB Teen for North America. The intended audience is 18 and over. The optional minor restriction was left off. Data safety has 13 entries. Check them against the Android release as described in STORE_LISTING.md.
- Google Play lists Android 1.0.0 (version code 3, commit `63a90a9`) as available to internal testers. Only the approved one-person list is selected for internal testing and Play license testing. Google may display the temporary unreviewed package name. There is no public rollout. Closed testing – Alpha still contains the old draft build 2. Replace that draft with a verified, approved candidate before closed testing. Do not distribute build 2.
- Published privacy.html, terms.html, support.html and delete-account.html from web-legal to www.getpetwell.app. All four returned HTTP 200 and matched the prepared content after accounting for the hosting script. The homepage and affiliate page remained available.
- The Petwell RevenueCat production webhook now includes Apple and Google. The deployed handler accepts only the three monthly products per store. A real RevenueCat test event returned HTTP 200 with no payment recorded. No payouts were created. Keep the store and product checks if adding other apps to this project.

## What the tests establish

The December 22 (Pacific) verification covered sign-in, sample records and a live plan refresh for each store. Both accounts could add pets. Neither had a paid product or an administrator role. The Apple reviewer credentials were saved in the private App Review form. Manual release is selected. Only the United States is available on release. Public plan enforcement stays off while testing.

The score service is deployed with a dedicated job token. GitHub runs the scheduler at 09:15 UTC daily on main. The [first manual run](https://github.com/HolisticDrBright/rork-petwell-companion/actions/runs/51214637996) completed without any qualifying scores saved. Missing or invalid job tokens were rejected. Check for one row per eligible pet per UTC date and model after sufficient logging. Urgent flags and linked follow-ups are included in score inputs. A lack of evidence must never create a score.

All sixteen creator checks passed. The deployed issuer and approval function matched the local copies, including 25 percent for 12 months with a 30-day hold. A live referred transaction and refund were not tested in this pass. Confirm that the private affiliate files are included in any independent backend restore.

The web checks exercised 55 production-mode scenarios with simulated services. An additional opt-in photo scenario was checked separately. The 16 database checks ran in a local PostgreSQL-compatible test environment. Simulated payments exercised all three tiers, trial exclusion, renewals, the 30-day hold, refunds and reversals. These tests did not exercise a real store refund or a referred store purchase. The live reviewer check used a dedicated account with fictional data.

All 33 release test files and TypeScript checks passed for the Android 3 candidate. The app now requests the specific Google Play option reviewed by the user, recognizes monthly base-plan IDs, shows pending orders and directs subscription management to the store that billed the account. On a phone, confirm that a changed price or withdrawn trial stops checkout. On failed refresh the app must clear stale plan details. No new iOS build was uploaded.

### iOS build 16

**Internal checkout testing only.** Use a later approved release candidate for App Review. Build 16 predates the final trial eligibility check, camera workflow, reviewer access flow and safety changes.

| Verified December 30, 2026 | Evidence |
| --- | --- |
| [Expo build record](https://expo.dev/accounts/holisticdrbright/projects/petwell-companion/builds/14d1628f-003e-4820-894f-c21cfa8a7c2c) | iOS 1.0.0 (16), `ios-checkout-test`, completed December 19 |
| Git revision recorded by Expo | [65dbb8df0f93868a51b3581677c081118f57069f](https://github.com/HolisticDrBright/rork-petwell-companion/commit/65dbb8df0f93868a51b3581677c081118f57069f) on the history of `release/petwell-ios-commercial-20261216` |
| Downloaded Expo IPA | `com.holisticdrbright.petwell`, 1.0.0 (16). SHA-256 `35023cb47cbe5a7de511d2483e2bd2585bd297589bbf0d14d745fb49c064d088` |
| Policy bundled with 16 | December 19. Includes referral matching and the current support address. The December 22 purchase-history and country analytics paragraph is absent. |
| Current public pages | Privacy, terms, support and account deletion returned HTTP 200. Their HTML matched the release export after normalizing line endings and excluding the host's appended script. The December 22 app policy and website use the same source. |

The [remote version source](https://docs.expo.dev/build-reference/app-versions/) and auto-increment in `expo/eas.json` keep the build number out of `app.json`. For future uploads, record the Expo ID, Git SHA, build profile and native version here. Confirm the SHA is on the release line and check the archive itself. The recorded SHA alone cannot rule out local changes at build time.

With a pet selected, build 16 exposes **Tools → Trusted picks** (`/marketplace`) and **Records → Devices** (`/devices`). Devices shows an unavailable message in production. Settings already hides that preview. The next release hides the Records shortcut as well. Keep wearable claims out of both public descriptions. See [store copy and reviewer notes](STORE_LISTING.md). Verify the paths on the actual submission candidate before release.

The navigation checks passed with a fictional dog and cat in local production-mode browser exports of both the recorded revision and the updated release. The archived build's Records gear had no accessibility label, so that test used the control next to the pet switcher. The updated test locates Settings by name. The archive inspection and browser tests do not establish native iPhone behavior.

### Android build checks

The signed Android 3 bundle has the same upload certificate as build 2. Its final manifest removed coarse and precise location, overlay and broad storage reads with no new permissions. Storage writes stop at API 28. The camera and Play billing permissions remain. Google attached native debug symbols and reported one nonblocking warning about a missing deobfuscation file. The Expo template defaults to no release minification and the project has no override. If R8 is enabled later, retain that build's mapping file. Test taking photos and choosing individual images on Android 9 and a current phone.

## Finish before release

1. Recheck the four public pages after any changes to prices, features or data collection. Preserve the homepage, affiliate pages and redirects.
2. Use the descriptions and review notes in STORE_LISTING.md. Verify privacy, age rating, app access, contact details, store URLs and permitted US territories in each console. Use actual device screenshots from the candidate, including subscription review screenshots. Attach all three first subscriptions to the Apple version.
3. Install Android 3 via the internal track with the approved license tester. Use [Google's test payment method](https://developer.android.com/google/play/billing/test) only. If the account, trial or test payment option is wrong, stop. Verify the transaction and a renewal in RevenueCat, a fresh Play notification, the Petwell Pro entitlement and matching account access after restart. Verify sandbox payments result in zero payable commissions. Check Google reviewer access without a purchase or trial. Compare Android screens and disclosures with the draft listing. For this developer account, a separate closed test needs at least 12 continuously opted-in testers for 14 days before applying for production access. See [Google's testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en).

| Google Play subscription ID | Monthly base plan | Trial offer ID | USD per month | Owned pets |
|---|---|---|---|---|
| petwell_individual_monthly | monthly | trial-14d | 9.99 | 1 |
| petwell_family_monthly | monthly | trial-14d | 14.99 | 4 |
| petwell_unlimited_monthly | monthly | trial-14d | 19.99 | Unlimited |

Use US auto-renewing base plans with one free 14-day phase for eligible new subscribers across the app. The Android offering petwell_android_household is separate from petwell_ios_household. All six products use the Petwell Pro entitlement. Validate the store-returned price, trial and identifiers on a real device.

4. In test purchases verify the latest simulated refund, cancellation, restore, grace period, billing failure, tier changes, plan expiry and 1/4/unlimited pet limits. Check shared pets and over-limit households. After loss of access, existing records, manual logs, exports, emergency help and account deletion must still work. Never use real funds for these tests.
5. Test camera and library permissions, account recovery, save retry, account deletion, offline emergency help, phone accessibility and app startup on both platforms. Recheck the private two-person preview separately. Never submit its binary. Veterinary review remains pending. Use PHOTO_CLINICAL_REVIEW.md and CARE_GUIDE_REVIEW.csv.
6. Validate a referred purchase separately. Reconcile store proceeds and refunds before approving any payout. The agreed share is 25% of net proceeds for 12 months, with a 30-day hold and manual payout approval.
7. Before opening sales, retest the actual release on a regular account, then coordinate server plan enforcement with the store rollout. Do not lock earlier testers out while their version cannot buy. Recheck the review account and both a subscribed and unsubscribed household.

## Recovery

Keep the private test list separate from paid customers. If access checks fail, pause sales and revert the affected service from its pre-release backup after checking for newer deployments. Keep the public clinical review control unset. Do not restore the older ungated photo service as a workaround.

# Petwell US store release

December 21, 2026, Pacific time. Supersedes the purchase and review-account notes in earlier launch snapshots. This document records testing and open gates. It does not authorize a release.

## What is ready

- The public release profile checks the correct store key, monthly offering, price and trial. It disables the two-person symptom photo preview. Checkout requires an eligible account on the server. Public enforcement remains off during testing.
- The dedicated store reviewer signed in and could read Maple, a fictional dog with three example entries. The account can use store test transactions. No paid plan was granted. Keep the login in the store's private review fields. Recheck it after deletion testing.
- Both photo endpoints route an uncertain exposure to emergency help without a plan, image or AI call. The public interface provides manual photo records and guided checks. The 33 draft guides show observation prompts, referral warnings and vet questions. Keep proposed actions out of user flows until reviewed.
- Build 16 demonstrated the Individual trial, conversion and a subsequent paid-period test renewal. Petwell also refreshed the active test period. This account has no affiliate code. Its transactions must never accrue commission.
- RevenueCat has a separate Android offering with all three monthly products attached to Petwell Pro. Both store configuration checks passed. This verifies the app settings only. The Google Play app, live catalog and credentials still need to be completed.

## What the tests establish

The web checks exercised 55 production-mode scenarios with simulated services. An additional opt-in photo scenario was checked separately. The 16 database checks ran in a local PostgreSQL-compatible test environment. Simulated payments exercised all three tiers, trial exclusion, renewals, the 30-day hold, refunds and reversals. These tests did not exercise a real store refund or a referred store purchase. The live reviewer check used a dedicated account with fictional data.

When reviewing a subscription, confirm that a changed price or withdrawn trial stops checkout. On failed refresh the app must clear stale plan details. Recheck both cases on phones. A new release is required for these client changes. No candidate was uploaded as part of these checks.

## Finish before release

1. Publish only privacy.html, terms.html, support.html and delete-account.html from web-legal to the getpetwell.app document root. Preserve the existing homepage, affiliate pages and redirects. Check all four URLs after publishing. The last public check returned HTTP 200 for each page, but all four differed from the prepared files. Support still stated that purchases were paused.
2. Use the descriptions and review notes in STORE_LISTING.md. Verify privacy, age rating, app access, contact details, store URLs and permitted US territories in each console. Use actual device screenshots from the candidate, including subscription review screenshots. Attach all three first subscriptions to the Apple version.
3. For Google Play use package com.holisticdrbright.petwell. Use the existing RevenueCat Android app in the Petwell project. Complete Google's policy and export declarations only after the owner has reviewed them. Configure the Google service account and developer notifications. Confirm the payment webhook includes Android purchases and refunds before promotion.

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

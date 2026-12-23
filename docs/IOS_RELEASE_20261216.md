# Petwell iOS handoff · 16 December 2026

> Historical snapshot. See the [build 16 checkout record](IOS_CHECKOUT_16.md) for the current Apple, RevenueCat and affiliate setup.

This candidate follows TestFlight 1.0.0 (14). It has not been built for iPhone, submitted or released. Use this document for the current monthly catalog in place of earlier example identifiers, annual pricing or test-store defaults.

## Subscription setup

| Monthly tier | Owned pets | U.S. price | Apple product and RevenueCat package ID |
| --- | --- | --- | --- |
| Individual | 1 | $9.99 | petwell_individual_monthly |
| Family | 4 | $14.99 | petwell_family_monthly |
| Unlimited | Unlimited | $19.99 | petwell_unlimited_monthly |

- RevenueCat validated the in-app purchase credentials for com.holisticdrbright.petwell. All three Apple product records are attached to Petwell Pro and grouped in the named offering `petwell_ios_household`. Do not use the default Test Store catalog. The app selects this offering by its identifier, including immediately before a purchase.
- The public iOS SDK identifier is configured on the Expo production project and on the Petwell verification function. A synthetic account received a no-plan response from RevenueCat. This does not verify any Apple transaction.
- Apple has a localized Petwell Pro group. The last attempt to create a subscription was blocked by the Paid Apps Agreement. Once Apple clears it, configure all three monthly products with the IDs above. Set service levels from highest to lowest as Unlimited, Family and Individual. Use a two-week free introductory trial per product for eligible subscribers. Review storefronts, localized prices, availability and trial dates before proceeding. Family refers to four owned pets and makes no promise of Apple Family Sharing.
- Provide a store localization for each plan, a reviewer screenshot showing exactly where to subscribe and review instructions. Compare the Apple sheet with displayed prices and eligibility. Attach the first subscriptions to the same app version for review following [Apple’s instructions](https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/submit-an-in-app-purchase/).

## Controlled verification

1. Check the release branch and production identifiers before building. Keep public enforcement off. Use a controlled test account, add only its verified auth UUID to `private.household_testers`, and keep the App Review account separate. Clear test entries after use. Never put passwords, keys or actual customer identifiers in Git or review screenshots.
2. For an authorized iOS candidate only, provide `EXPO_PUBLIC_PETWELL_IOS_CHECKOUT=1` in its build environment along with the configured public iOS key and sharing URL. A build without the flag shows the previous preview. Keep partner offers disabled. A tester account is required to exercise the sandbox while general enforcement is off. A positive account is required to test actual subscriber access.
3. In TestFlight on iPhone, test first sign-in, confirmation, password reset, restart, switching accounts, canceled purchase and restore on a second install. Check one eligible Apple ID and one ineligible Apple ID. Inspect all three prices, trial length, renewal, cancellation, upgrade, downgrade, grace period, expiry, refund and delayed sync. Test that the second and fifth owned pets hit the right limits and shared pets are excluded. During an interruption, retry without reentering data or being charged twice.
4. Check existing records, log editing, emergency tools and export after expiry. Adding owned pets and starting new AI analyses require an active trial or plan. Manual logs, emergency guidance, existing records, exports and deletion stay available. Check a blocked request before image upload, then retry a text request from an expired account and verify no model usage. A verified active plan is cached for at most ten minutes and never beyond its effective expiration. A change such as a refund can take that long to appear. Compare profiles after deletion and signing in with a different account. Check that deleting a Petwell account never implies a store cancellation.
5. With fictional cat and dog records, verify save errors, keyboard and photo permissions, AI opt-in and opt-out, reminders and vet visit exports. Test both sharing routes on a signed-out second device. Check correct pet, limited contact details, revocation and expiry. The server round trip and viewer checks alone do not prove iOS QR behavior.
6. Connect the authenticated RevenueCat payment webhook using the matching private authorization value. Keep it out of this file. Verify test delivery and duplicate handling. Reconcile one payment and refund with store proceeds before paying anyone. No referral code confers free access. Confirm the current written partner arrangement separately from buyer pricing.

## Before submission and rollout

- Verify App Store Connect age, third-party content rights, app privacy data uses, policy URLs, reviewer account and contact fields. Inspect the combined iOS privacy report alongside the candidate's 13 declared data types. RevenueCat uses Purchase History and Coarse Location for subscription reporting. Creator attribution includes Other Data Types and an accounting use of Purchase History. Confirm declarations against the final SDK settings and [Apple's privacy guidance](https://developer.apple.com/app-store/app-privacy-details/).
- Stage only the four reviewed legal pages from web-legal for the public site. Keep the main Petwell homepage, affiliate forms and share directory intact. The generated legal index is a different landing page.
- Capture actual iPhone screens with fictional data before submission. Review the clinical and photo cases in [the care checklist](CARE_RELEASE_20261215.md). No accuracy or veterinary endorsement is established by these tests.
- Confirm rollout for existing beta users and owners with older builds before enforcing plans. Enabling enforcement also affects older clients on the same database. Keep manual release until the paid path, App Review access and rollback have all been tested. Turning off enforcement relaxes limits but does not cancel existing subscriptions. If sales need to stop, address store availability and existing subscribers separately.

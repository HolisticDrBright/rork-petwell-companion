# Petwell checkout and affiliate verification

Updated 19 December 2026 for internal TestFlight 1.0.0 (16).

## What is configured

Apple’s [Petwell Pro group](https://appstoreconnect.apple.com/apps/6786129678/distribution/subscription-groups/22715755) has three US monthly subscriptions. The same product identifiers appear in RevenueCat’s `petwell_ios_household` offering. Apple showed one available country for each plan. Each introductory offer covers the US only and starts on 19 December 2026 with no end date.

| Apple level | Plan | Owned pets | Monthly USD | Apple and RevenueCat ID |
| --- | --- | --- | --- | --- |
| 1 | Unlimited | Unlimited | $19.99 | `petwell_unlimited_monthly` |
| 2 | Family | Up to four | $14.99 | `petwell_family_monthly` |
| 3 | Individual | One | $9.99 | `petwell_individual_monthly` |

All three records show “Free for the first 2 weeks.” An eligible customer can redeem [one introductory offer per group](https://developer.apple.com/help/app-store-connect/manage-subscriptions/set-up-introductory-offers-for-auto-renewable-subscriptions/). Family describes pet capacity. Apple Family Sharing is off.

[Build 16](https://appstoreconnect.apple.com/apps/6786129678/testflight/ios/adbd343e-af1f-4f22-8abb-0e48bb586730) is testing in the existing Team (Expo) internal group. The EAS profile `ios-checkout-test` enables checkout for this iOS build. The regular production profile has no checkout override. The server permits one approved test account. General subscription enforcement remains off. Test access applies across devices, including older builds without checkout.

## iPhone test

1. Update in TestFlight. Confirm version 1.0.0 (16). Sign in with the designated account and open Settings → Petwell Pro. Keep one owned pet while comparing all three tiers.
2. Read each monthly amount. If eligible, compare the 14-day offer on the screen with Apple’s confirmation sheet. Cancel without approving the first time. Verify no plan started. Capture an actual checkout screenshot showing the available plans for App Review. Avoid personal information, confirmation sheets with account details and real patient data.
3. In TestFlight, start one simulated trial. Try an AI analysis with consent and test the pet limit. Individual permits one owned pet, Family four and Unlimited more than four. Shared pets should not count. Reopen the app and use Restore purchases. Check an upgrade and downgrade in Apple’s subscription management.
4. Verify that existing records, manual entries, exports, emergency guidance and deletion remain accessible when a trial expires. Check that new AI analyses and adding a pet require an active plan. Confirm no TestFlight transaction appears in the affiliate ledger. [Apple explains its accelerated test renewals](https://developer.apple.com/help/app-store-connect/test-a-beta-version/testing-subscriptions-and-in-app-purchases-in-testflight/).

## Affiliate workflow

[RevenueCat](https://app.revenuecat.com/projects/b31fcbc0/integrations/webhooks) sends production events from the Petwell App Store app to the authenticated Petwell receiver. The enabled event list includes initial purchases, renewals, cancellations and refund reversals. The dashboard test returned HTTP 200 with `recorded: false` because the event moved no money. An invalid header returned 401. The database had no payment or payout rows after the tests.

The app tests covered each tier’s simulated trial conversion, renewal, duplicate delivery, cancellation and refund. Transactional database checks passed and rolled back. They covered attribution, term limits, holds, refund reversals, and balances carried forward.

For each calendar quarter, use Settings → Admin → Creator codes & payouts. Review and export the statement. Each partner earns 25% of net proceeds from qualifying payments for 12 months from the subscriber’s first payment. Hold each payment for 30 days. Exclude trials and test activity. Late refunds reduce the balance, including in a later quarter. Check unmatched adjustments and missing proceeds before paying.

[RevenueCat’s fee and tax percentages](https://www.revenuecat.com/docs/integrations/webhooks/event-types-and-fields) are estimates. Reconcile with Apple’s financial report. The owner approves each payout manually and sends funds outside Petwell. Record the completed transfer once using the unique payment reference in [the operator instructions](CREATOR_CODES.md). No transfer is initiated from a webhook or statement.

## Apple server notifications

On 19 December 2026 both the Production Server URL and Sandbox Server URL were saved in Petwell’s [App Information](https://appstoreconnect.apple.com/apps/6786129678/distribution/info). A fresh App Store Connect page showed an exact match to the app-specific RevenueCat notification URL in each field. Apple did not display a notification version selector. Keep the address private.

## Open checks

- On 19 December, an iPhone started a US Individual sandbox trial in build 16 despite the checkout displaying regular prices. [RevenueCat](https://app.revenuecat.com/projects/b31fcbc0/apps/app564740ba82) received an Apple notification in the same minute and reported an active trial. Petwell verified sandbox access, allowed AI and enforced the one-pet limit. No live payment or payout was recorded. This test account has no affiliate code. Verify conversion, renewal and refund separately, keeping production commissions at zero throughout.
- Complete the iPhone checks above. Apple review notes and US localizations are saved. Attach genuine subscription screenshots, prepare the review account, and [submit the first subscriptions with the app version](https://developer.apple.com/help/app-store-connect/manage-submissions-to-app-review/submit-an-in-app-purchase/) when release is approved.
- Verify the first actual payment, renewal and refund against store reports before approving a payout. No public sales or real transfers were started.

# Petwell care candidate · December 15, 2026

Based on release/creator-program. This branch prepares a supervised pilot. It does not establish clinical accuracy, store approval or production subscription readiness.

## 1. Safety and records

- Check Home, Timeline, Log, Check-in, Ask Petwell and the vet report with a fictional cat and dog. Try “no vomiting, but trouble breathing”, “trying to pee with no urine”, “no vomiting or limping” and an itch value of zero. Check for contradictory messages. The language rules can miss paraphrases and produce false alarms. A missing alert never rules out risk.
- Home and Check-in describe logging instead of grading health. The historical calculation remains for compatibility with existing records. Do not interpret or market historic scores as clinical outcomes. The shared code in this branch does not update already deployed scheduled jobs.
- Report assembly now stops on failed reads. The older absent-flags field is retained empty. Check that incomplete records never become explicit clinical negatives. Confirm the printed, text, shared and in-app versions agree.
- The owner can review history, update sex and add allergies and current medications. Original notes remain intact. Older mixed notes require human confirmation. The new history screen is additive and does not retire prior medications or delete allergy records.
- Confirm the database preconditions on any additional project. The Petwell production project received the creator and profile migrations on December 15. Use the tests in supabase/tests on a disposable database only. All 16 creator verification rows passed on Petwell.

## 2. Continuity of care

- A follow-up uses the original timeline event ID. Better or same keeps the concern open. Resolved closes that event while preserving earlier observations. A separate guided emergency check can still trigger a warning for 14 days. Check each pet independently.
- Compare two photos from the 20 most recent photo entries. No change-detection accuracy is claimed. Any image assessment requires independent evaluation on consented cases.
- Routine product and meal suggestions pause for an identified allergy or urgent finding. They also pause when recent checks cannot load. Meal topics require a choice. This is a conservative filter, not a complete interaction checker. Verify every recommendation and outbound product link before opening the catalogue to a wider audience.
- Device alerts refresh when Petwell opens or returns to the foreground. Reminders shows the last confirmed time. The scheduling window remains finite. Test a missed day, day 15, time-zone changes, daylight saving, permission removal, sign-out and task completion across two devices.

## 3. Private sharing and commercial controls

Build the standalone viewers from expo with the intended public Supabase URL and anon or publishable key. Do not set a service role key. Run `bun linkViewer/build.mjs <output-folder>/share`. Keep generated files out of Git. Use a static directory without analytics or script injection.

1. Put the share directory under the petwell site directory without replacing the homepage. Preserve the .htaccess file. Check HTTPS, script integrity, the no-store policy and fragment-preserving redirects at both routes.
2. Test an owner-created Medical ID and expiring visit package with fictional data on a signed-out second device. Check allergies, contact visibility, photos and the correct pet. Revoke each and confirm access disappears on refresh and in a new browser. A previously saved printout cannot be revoked.
3. Only after those checks set EXPO_PUBLIC_PETWELL_SHARE_WEB_URL to https://www.ailongevitypro.app/petwell/share/ in the build environment and repeat with an actual QR scan. Printed and PDF handoffs remain available.

The Pro screen previews $9.99, $14.99 and $19.99 per month, in USD, with a proposed 14-day trial. One owned pet, up to four and unlimited are the test capacities. Shared pets are excluded from the illustration. Compare with $10 plus $5 per extra pet. No checkout, automatic trial or pet-count enforcement starts here.

Keep PRO_SALES_ENABLED false. Confirm App Store products, subscription group, eligibility, renewal conditions, localized prices and RevenueCat entitlement mapping first. Configure the public iOS SDK key. Before charging, enforce owner counts against trusted subscription state on the server, preserve access to emergency help and existing records and test upgrades, cancellations, restoration, refunds, grace periods, downgrades, account switches and deletion. Never delete extra pets when a plan ends.

The iOS offer sheet is gated on store support, sales enablement and EXPO_PUBLIC_IOS_PARTNER_OFFERS=1. Use separate private, individually issued codes on the Unlimited product and verify the exact duration and renewal terms on Apple’s screen. A creator code only attributes referrals. Never infer payment, entitlement or free access from either an entered string or a closed offer sheet.

The RevenueCat receiver is deployed with independent authorization. An invalid header returned 401. A valid nonfinancial test returned 200 without a ledger entry. Connect the matching header privately in RevenueCat, then verify actual delivery, retry behavior and production reconciliation. Sandbox traffic must stay out of the real ledger. See [creator instructions](CREATOR_CODES.md).

## 4. Supervised pilot

Have two licensed veterinarians independently review the 43 symptom rows and 57 toxin rows in docs/review. Collect signed decisions, review photo performance and rerun corrected cases. A missed emergency, a known-allergen suggestion, an invented negative, privacy failure or silent record loss blocks widening access. Recruit four dog, four cat and four mixed households only after clearance. Run for fourteen days on an identified candidate. Record support incidents and abandonments.

## 5. Launch decision

Measure unassisted time to first useful result, second-week return, successful handoffs and each vet’s time to find onset, medications and allergies. Review store and privacy disclosures, verify support and deletion, sign partner agreements and validate statements before broad outreach. No partner has been enrolled by this change. Use aggregate conversion, month-two renewal and contribution data before expanding a campaign.

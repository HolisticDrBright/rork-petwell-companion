# Petwell · next internal iPhone test

These changes are local. The previous uploaded build is 1.0.0 (16). Use fictional records and keep general sales and account enforcement unchanged. Confirm the intended account can open the approved checkout before spending a build.

## What to test on a phone

| Where | Action | What should happen |
| --- | --- | --- |
| Today → Settings | Try a signed-in account with and without a pet. Increase text size. | The gear and Settings label remain reachable. Tools, Log and Reminders still work. |
| Settings → AI | Enable AI and document processing, switch to a second test account on the same phone, then return. | The second account starts with both switches off. The first keeps its own choices. Old device-wide opt-ins are ignored. Cloud photo storage is separate. |
| Scan → Guided check | Use a consented photo. Confirm the visible details or save a correction. Continue into a symptom check. | Confirmed observations appear with the owner notes. A saved correction replaces AI details. Answers still come from the owner. Confirm the text in the vet report. Use Save to timeline separately to keep the image. |
| Guided check → Results | Interrupt connectivity just before the final answer. Reconnect, then try Retry save or reopen Petwell. | Guidance appears immediately. The pending result retries without double entries. Check Settings and Health check-in after reopening. Verify the answers with a second signed-in device. |
| Tools → Health check-in | Pick two dated photos for one pet, then deliberately mix two known areas. Update an open concern. | Photos show in chronological order. A mixed-area comparison is blocked. A progress update suggests a next step. Check that urgent care remains visible. |
| Tools → Care plan | Review a cat and dog profile with different goals and medication histories. | The roadmap changes with the active pet. Medication and allergy cautions remain visible. Verify recommendations, evidence, limits and escalation wording with a veterinary reviewer. |
| Log → Patterns | Mark food or supplement changes only when they happen. Log the same sign on two distinct change dates. | The 28-day view shows matching dates, no causal claim and no entries from another animal. |
| Settings → Petwell Pro | Check trial eligibility, a canceled subscription, restore and changing plans. Verify each status against Apple. | Current plan, slots and trial or renewal dates agree. Test purchases are labeled. The amount comes from the current catalog. Apple determines actual charges and scheduled plan changes. |
| Trial reminder | Try enabling and removing a reminder on an active trial. Check denied permission, cancellation and sign-out. | A reminder appears only after opt-in and only when enough time remains. It never starts or cancels a purchase. Reopen Petwell after changing a subscription in Apple. |
| Settings → Support → Report a problem | Choose a redacted screenshot. Open the draft and cancel without sending. | The draft includes the selected image, typed description, app version, build and device details. Check a phone with no default mail account. |

## Verification boundaries

Local simulations used dummy subscribers, partner codes and payment notifications. They validated app behavior and the commission rules against a disposable PostgreSQL database. They do not establish Apple delivery or a live commission. Keep test transactions out of production payouts. The existing build 16 account had no partner attribution. Follow [the checkout verification plan](IOS_CHECKOUT_16.md) for the separate Apple test.

For the photo comparison, use the [validation checklist](VISION_GOLDEN_SET.md). No real-image model ranking is available. Keep a veterinarian involved before making accuracy claims. A generated or placeholder photo is not a labeled clinical control.

The pending queue uses account-specific storage on this device and removes its copy once the cloud save succeeds. Until then, clearing the app’s local data or uninstalling may remove pending results. If device storage and cloud writes both fail, keep a separate copy of the displayed result. The report email composer opens for user review and never sends automatically.

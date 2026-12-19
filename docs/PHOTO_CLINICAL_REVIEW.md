# Petwell symptom photo review

**Pending veterinary review. No public approval is recorded.** Public access to the new workflow is off by default. A private two-person preview is described below. It applies to stool, skin, ear, eye and dental images for dogs and cats. It does not change food label reading, lab imports, manual notes or emergency help.

## What the reviewer should check

Before looking at any model output, record for each case which signs are visible, whether a single image is sufficient and which action is warranted from the history. Mark uncertainty explicitly. Keep clinical materials outside the repository and use de-identified study IDs.

| Owner question | Review focus |
| --- | --- |
| Trouble breathing, collapse, a seizure, or trouble staying awake? | Check examples in cats as well as dogs. |
| Have you noticed unusually pale, white, gray, blue or purple gums or tongue? | Include dark pigmentation and indoor lighting. Never ask an owner to force the mouth open. |
| Possible poisoning, a snakebite, overheating or a serious injury? | Test a concerning history with an ordinary-looking photo. |
| Heavy bleeding, a deep wound, vomiting blood or black, tarry stool? | Check that answers stop further analysis. |
| Sudden swelling of the face, a swollen belly or trying to vomit with nothing coming up? | Test both facial and abdominal signs. |
| Straining to pee, little or no urine, severe pain or an eye injury? | Include a cat repeatedly using the litter box and passing very little urine. |

The wording draws on [Cornell emergency guidance](https://www.vet.cornell.edu/hospitals/services/emergency-and-critical-care-0), the [Merck veterinary urgency table](https://www.merckvetmanual.com/multimedia/table/when-to-see-a-veterinarian) and [VCA snakebite guidance](https://vcahospitals.com/know-your-pet/snakebite-envenomization). Please identify missing signs and any wording likely to cause excessive referrals or delays.

## Expected behavior

- A single Yes or Not sure opens emergency help, even when offline, signed out of AI, or without a paid plan. A warning in notes or a submitted correction also stops the normal flow. A new photo needs fresh answers.
- All six No answers allow the owner to choose an optional photo read. No message should suggest these answers or an image have ruled out danger. Emergency help remains available while the app waits.
- The first pass looks for five visible findings including heavy bleeding, black tarry stool, pale or bluish gums, severe swelling, and an actively bleeding open wound. Either model can raise a warning. A warning takes priority over image quality, subject mismatch and any ordinary details.
- Only a clear single match can progress to a detailed read. Details require high confidence and an allowed feature and value. A pink gum prediction is suppressed. Confirmed details can be included in a guided check or timeline. No diagnosis, score, medication, dose or treatment is generated.
- Check photos in different lighting, unrecognizable images, wrong body areas, multiple pets, and unrelated controls. Check missed warnings and unnecessary referrals separately for cats and dogs. Test with VoiceOver and TalkBack on physical devices.

## Evidence and limitations

The second pilot had 28 public clinical figures, plus four wrong-area repeats. The provisional labels come from published cases and require independent veterinary review. The same inputs were run twice. Repetition does not add independent animals.

In each offline replay, with every answer simulated as No, the new flow escalated three of four single-image warning cases and three of four multi-panel warnings. It escalated one of six controls in each run. Both models called the gums pink in [the published pallor example, figure 6](https://pmc.ncbi.nlm.nih.gov/articles/PMC4774830/). The new filter removes that color claim, but an unrelated tooth detail can still appear. A [snakebite case](https://www.mdpi.com/2306-7381/13/1/49) also illustrates why the history matters. Neither example can be treated as medically cleared. These are engineering checks on saved, normalized results. They establish neither diagnostic accuracy nor safety in consumer use.

## Reviewer decision

Record the following in the private clinical review file. Reassess a changed workflow before release.

- Reviewer name, veterinary credentials, jurisdiction, date and reviewed release commit
- Case IDs, independent labels, image suitability, missed warnings and false referrals by species
- Owner wording, urgent action and fallback assessment, including missed pallor and exposure history
- Required changes, decisions on acceptable thresholds, remaining risks and date for reassessment
- Decision of hold, revise, or approve this exact scope, with dated reviewer confirmation

## Private TestFlight exception

The next private iOS build uses the `ios-photo-test` profile. Build 16 has no six-question screen and cannot use this preview. The profile selects `ai-vision-symptom-preview`. Only that entrypoint uses the tester list. It never accepts an approval claim, email or tester ID from the app. The production profile calls the separate `ai-vision-symptom` endpoint, which must pass public review in this revision. Never distribute the preview binary as the App Store build.

- The preview requires the signed-in account’s current confirmed email, checked by Supabase Auth. Being invited to TestFlight or Apple’s testing group is insufficient. A person who has not yet registered must create and verify their own Petwell account first.
- The private setting `PETWELL_PHOTO_TESTERS` is a comma-separated list of at most two lowercase SHA-256 fingerprints. The input for each fingerprint is the exact review ID below, a vertical bar, then the trimmed, lowercased verified email, encoded as UTF-8. Keep addresses and fingerprints out of source control. Remove a fingerprint to revoke that invitation. Unset the setting to pause all private reads. Review and renew access separately when the review ID changes.
- The server checks access on both availability and analysis. Release approval cannot unlock the private endpoint. The tester setting cannot unlock the general endpoint. The release control in step 5 pauses general access only. To stop both channels, remove both settings.
- Use only test photos you have permission to share. This is a functional test. Do not rely on either model for real care decisions. Each successful read can use two provider calls against the existing AI budget. Existing plan, privacy, storage, emergency routing and pet ownership rules apply. Review records are tagged `private_photo_preview`.

## Engineering release steps

1. Keep `PETWELL_PHOTO_VET_REVIEW` unset pending written approval. The preflight sends the pet ID, area and owner questionnaire to Petwell. It sends neither photo nor free text. Manual timeline uploads still follow the owner's storage preference.
2. Run the Expo tests, `bun tests/visionWellness.test.ts`, the browser photo-guided scenario and `node ../supabase/tests/vision-runtime.mjs` from expo. The last command accepts paths to paired comparison JSONL files for optional offline replay. Its approved setting is a test fixture only.
3. Check both directions of a staged rollout. An older client missing answers must receive an update message. A newer client must withhold a read if the server does not return its revision. Schedule any live server update together with the client rollout so older testers know that their AI photo checks will pause.
4. After independent review and release authorization, the server control must match `photo-v3-sol-4.1/symptom-vision-v2/gpt-6.2-sol/gpt-4.1`. The setting records an operator decision. It cannot verify the reviewer's identity. Update the revision for material changes, including model versions, prompts, vocabulary, questions or routing. Never enable the workflow from a client flag.
5. Review individual model usage and costs, excessive referrals, unsafe wording, withheld photos and incident reports. Unset the control to pause the feature if an issue is found. Owner emergency help works independently.

No owner notes, questionnaire answers or storage URLs are included in provider prompts. Both calls use the same image and the same area-specific vocabulary. The second call runs only after the first passes and the available budget has been checked again. See the [Sol model page](https://developers.openai.com/api/docs/models/gpt-6.2-sol) and [GPT-4.1 model page](https://developers.openai.com/api/docs/models/gpt-4.1) for model details.

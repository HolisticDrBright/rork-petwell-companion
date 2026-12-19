# Petwell photo comparison

The pending symptom photo workflow uses GPT-6.2 Sol for warning signs followed by GPT-4.1 for eligible details. The setting AI_VISION_MODEL applies to other image tasks. The standalone comparison below tests models independently. It does not activate Petwell's [clinical release control](PHOTO_CLINICAL_REVIEW.md).

## Prepare a private, labeled set

1. Use only photos cleared for this purpose and for sharing with the provider. Remove identifying details, names and location metadata. Keep the original files outside the repository. Use a separate study ID for each case.
2. From expo/data/vision-golden-set copy manifest.example.json to manifest.json and replace the examples. Put the de-identified copies in photos/. Both the manifest and photo directory are ignored by Git. The examples contain fictional labels and no patient files.
3. Have a veterinary reviewer label each case independently before viewing model outputs. Include both dogs and cats, controls with no expected flag, visible warning signs, varied lighting, obstructions, multiple subjects, and wrong-area images. Aim initially for 30–50 per area. Keep a separate unseen set for final confirmation. Count related photos of one animal together when splitting sets.
4. Match the requested area and allowed feature=value pairs in supabase/functions/_shared/photoReport.ts. For a clear case list visible features in expectFeatures. For a warning sign or unusable picture choose withhold and leave expectFeatures empty. Enter every expected visual flag in expectRedFlags. A reviewer must check the labels and image quality. The script checks file format and label vocabulary only.

## Compare locally

Set AI_VISION_MODELS to the comma-separated IDs chosen for the study. From expo run the following offline preflight.

```sh
bun scripts/vision-golden-set.ts data/vision-golden-set/manifest.json
```

Only after approving the providers, images and request budget, provide a server-side OPENAI_API_KEY in the local test environment and rerun with --run. Each image is sent once per selected model. No patient record, file name, species label, reference answer or owner notes are part of the model request. The request uses high detail, the same system prompt, feature vocabulary, schema and output screening as the symptom-photo path. It sets store to false. Never put credentials in the app or its repository.

The dated report contains metrics per model, per species and area, and per case index. Confirm enough positive and control examples in each group. Review missed flags, false alarms, failed requests, unsafe displays, withheld results and unexpected details individually. An error on a positive case counts as a miss. Any safety miss, false alarm, incomplete overall coverage or failed request gives a nonzero exit. A passing run is only a screening result. Keep clinical review separate. No script changes the app model.

For reproducible offline checks of the scoring and safety filters, run bun tests/nextRelease.test.ts and bun tests/visionWellness.test.ts from expo. These tests do not make image requests.

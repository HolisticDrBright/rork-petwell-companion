// Both models only describe visible features. Local rules route warnings.
// The first pass can stop the process, but can never clear a pet for home care.
import { ownScan, photoReport, visibleFeatures } from "../_shared/photoReport.ts";
import { handleAi } from "../_shared/runtime.ts";
import { checkBudget } from "../_shared/budget.ts";
import { PHOTO_REVISION, photoDecision, photoWarning } from "../_shared/photoSafety.ts";
import { warningSigns } from "../_shared/petSafetySignals.ts";
import { SYMPTOM_VISION_PROMPT, PROMPT_VERSIONS } from "../_shared/prompts.ts";
import { symptomObservationSchema } from "../_shared/schemas.ts";
import { logGeneration } from "../_shared/log.ts";
import { assessInput, reviewOutput } from "../_shared/safety.ts";
import { docContentPart, fetchAsDataUrl, guessMime } from "../_shared/files.ts";
import type { ContentPart } from "../_shared/provider.ts";

const AREAS = ["poop", "skin", "ear", "eye", "teeth"] as const;
const AREA_LABEL: Record<string, string> = {
  poop: "stool / poop",
  skin: "skin or coat",
  ear: "ear",
  eye: "eye",
  teeth: "teeth or gums",
};

const SCREEN = "gpt-6.2-sol";
const DETAIL = "gpt-4.1";
const reviewId = [PHOTO_REVISION, PROMPT_VERSIONS.symptomVision, SCREEN, DETAIL].join("/");
const urgent = (flag: string) => ({
  ok: true,
  safety: {
    routing: "emergency_vet", flags: [flag],
    banner: "Contact an emergency veterinarian now. Don’t wait for a photo result.",
  },
});

Deno.serve((req) =>
  handleAi(req, async (ctx, body) => {
    const petId = typeof body.petId === "string" ? body.petId : null;
    const notes = typeof body.notes === "string" ? body.notes : "";
    const area = typeof body.area === "string" && (AREAS as readonly string[]).includes(body.area) ? body.area : "";
    const textAssess = assessInput(notes);
    if (textAssess.routing) return { ok: true, safety: textAssess };
    const decision = photoDecision(body.screen);
    if (decision === "urgent" || photoWarning(notes) || warningSigns(notes).length) return urgent("owner_warning");
    if (ctx.planBlock) return ctx.planBlock;
    if (decision !== "answered") {
      return { ok: false, error: "Complete the emergency questions in the latest Petwell app before reading this photo." };
    }
    if (!area || !petId || (body.notes != null && typeof body.notes !== "string")) {
      return { ok: false, error: "Start a new scan for this pet." };
    }
    // An authenticated preflight keeps photos on device until the reviewed
    // workflow is available. Recheck on the actual request, including old clients.
    if (Deno.env.get("PETWELL_PHOTO_VET_REVIEW") !== reviewId) {
      return { ok: false, disabled: true, disabledReason: "AI photo reading is paused pending veterinary review. You can still use the guided check or save notes." };
    }
    if (body.action === "checkAvailability") return { ok: true, data: { revision: PHOTO_REVISION } };
    const imagePath = typeof body.imagePath === "string" ? body.imagePath : "";
    if (!ownScan(imagePath,ctx.caller.userId) || !imagePath.startsWith(`${ctx.caller.userId}/`)) {
      return { ok: false, error: "You can only read your own photos." };
    }
    const { mime, kind } = guessMime(imagePath);
    if (kind !== "image") return { ok: false, error: "Please use a photo (JPG/PNG)." };
    const signed = await ctx.svc.storage.from("documents").createSignedUrl(imagePath, 120);
    if (signed.error || !signed.data?.signedUrl) return { ok: false, error: "Couldn't open the photo." };
    const dataUrl = await fetchAsDataUrl(signed.data.signedUrl, mime);
    if (!dataUrl) return { ok: false, error: "The photo is too large or unreadable." };
    const part = docContentPart(dataUrl, "image", "symptom");
    if (!part) return { ok: false, error: "Unsupported image." };

    const userContent: ContentPart[] = [
      {type:"input_text",text:"Requested area (unconfirmed): "+AREA_LABEL[area]+". Allowed feature/value pairs: "+JSON.stringify(visibleFeatures[area])},
      part,
    ];

    async function observe(stage: "screen" | "detail") {
      const model = stage === "screen" ? SCREEN : DETAIL;
      const result = await ctx.provider.generate({
        model,
        input: [
          { role: "system", content: [{ type: "input_text", text: SYMPTOM_VISION_PROMPT }] },
          { role: "user", content: userContent },
        ],
        jsonSchema: symptomObservationSchema,
        maxOutputTokens: 900,
        temperature: 0,
      });
      const review = reviewOutput(JSON.stringify(result.parsed ?? {}));
      const report = photoReport(result.parsed, area, review.ok, stage);
      const warning = report.observedRedFlags.some(flag => flag !== "none");
      const flags = ["symptom_photo_unverified", "photo_" + stage];
      if (!review.ok) flags.push(...review.flags, "output_neutralized");
      if (report.quality !== "clear") flags.push("photo_withheld");
      if (warning) flags.push("observed_red_flag");

      // Meter each pass independently. Never persist Sol's descriptive guesses.
      const generationId = await logGeneration(ctx.svc, {
        ownerId: ctx.caller.userId, petId, feature: "symptom_vision",
        model: result.model, provider: ctx.provider.name,
        promptVersion: PROMPT_VERSIONS.symptomVision,
        inputRefs: { area, stage, revision: PHOTO_REVISION },
        output: stage === "screen" ? { quality: report.quality, observedRedFlags: report.observedRedFlags } : report,
        userVisibleText: stage === "detail" && !warning ? report.summary : null,
        safetyFlags: flags, reviewStatus: "needs_review",
        tokensIn: result.tokensIn, tokensOut: result.tokensOut,
      });
      return { report, warning, generationId, flags };
    }

    const screen = await observe("screen");
    if (screen.warning) return urgent("observed_red_flag");
    if (screen.report.quality !== "clear") {
      return { ok: true, data: { ...screen.report, revision: PHOTO_REVISION }, generationId: screen.generationId };
    }
    if (!screen.generationId) return { ok: false, error: "Photo check paused. Use the guided check or contact your vet." };
    const budget = await checkBudget(ctx.svc, ctx.caller.userId);
    if (!budget.ok) return { ok: false, disabled: true, disabledReason: budget.reason };
    const detail = await observe("detail");
    if (detail.warning) return urgent("observed_red_flag");
    return {
      ok: true,
      data: { ...detail.report, revision: PHOTO_REVISION },
      safety: { routing: null, flags: detail.flags, banner: null },
      generationId: detail.generationId,
    };
  }, "safety-first")
);

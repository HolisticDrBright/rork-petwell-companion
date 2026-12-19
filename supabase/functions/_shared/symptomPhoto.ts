// Both models only describe visible features. Local rules route warnings.
// The first pass can stop the process, but can never clear a pet for home care.
import { ownScan, photoReport, visibleFeatures } from "./photoReport.ts";
import { handleAi } from "./runtime.ts";
import { checkBudget } from "./budget.ts";
import { PHOTO_REVISION, photoDecision, photoWarning } from "./photoSafety.ts";
import { warningSigns } from "./petSafetySignals.ts";
import { SYMPTOM_VISION_PROMPT, PROMPT_VERSIONS } from "./prompts.ts";
import { symptomObservationSchema } from "./schemas.ts";
import { logGeneration } from "./log.ts";
import { assessInput, reviewOutput } from "./safety.ts";
import { docContentPart, fetchAsDataUrl, guessMime } from "./files.ts";
import type { ContentPart } from "./provider.ts";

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

// The entrypoint chooses a channel. Never accept a channel, permission or
// tester identity from a request. The release channel always needs sign-off.
export function handleSymptomPhoto(req: Request, channel: "release" | "testflight") {
  const preview = channel === "testflight";
  return handleAi(req, async (ctx, body) => {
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
    if (preview) {
      if (!await previewAllowed(ctx.caller.verifiedEmail)) {
        return { ok: false, disabled: true, disabledReason: "This photo preview is limited to invited testers. Sign in with your verified Petwell email." };
      }
    } else if (Deno.env.get("PETWELL_PHOTO_VET_REVIEW") !== reviewId) {
      return { ok: false, disabled: true, disabledReason: "AI photo reading is paused pending veterinary review. You can still use the guided check or save notes." };
    }
    if (body.action === "checkAvailability") return { ok: true, data: { revision: PHOTO_REVISION, preview } };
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
      if (preview) flags.push("private_photo_preview");
      if (!review.ok) flags.push(...review.flags, "output_neutralized");
      if (report.quality !== "clear") flags.push("photo_withheld");
      if (warning) flags.push("observed_red_flag");

      // Meter each pass independently. Never persist Sol's descriptive guesses.
      const generationId = await logGeneration(ctx.svc, {
        ownerId: ctx.caller.userId, petId, feature: "symptom_vision",
        model: result.model, provider: ctx.provider.name,
        promptVersion: PROMPT_VERSIONS.symptomVision,
        inputRefs: { area, stage, revision: PHOTO_REVISION, preview },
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
      return { ok: true, data: { ...screen.report, revision: PHOTO_REVISION, preview }, generationId: screen.generationId };
    }
    if (!screen.generationId) return { ok: false, error: "Photo check paused. Use the guided check or contact your vet." };
    const budget = await checkBudget(ctx.svc, ctx.caller.userId);
    if (!budget.ok) return { ok: false, disabled: true, disabledReason: budget.reason };
    const detail = await observe("detail");
    if (detail.warning) return urgent("observed_red_flag");
    return {
      ok: true,
      data: { ...detail.report, revision: PHOTO_REVISION, preview },
      safety: { routing: null, flags: detail.flags, banner: null },
      generationId: detail.generationId,
    };
  }, "safety-first");
}

// The server setting contains up to two fingerprints for this specific review
// revision. A changed revision or an empty, malformed or oversized list fails closed.
// Addresses come exclusively from Auth's getUser(), never user-editable metadata.
async function previewAllowed(email?: string): Promise<boolean> {
  if (!email) return false;
  const entries = (Deno.env.get("PETWELL_PHOTO_TESTERS") ?? "").split(",");
  if (entries.length > 2 || !entries.every(entry => /^[a-f0-9]{64}$/.test(entry))) return false;
  const bytes = new TextEncoder().encode(reviewId + "|" + email.trim().toLowerCase());
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return entries.includes(Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join(""));
}

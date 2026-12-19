// Shared by Expo and the Edge function. Change the revision with the questionnaire,
// model pair, prompt, vocabulary or release rules. Never hydrate answers from a URL.
export const PHOTO_REVISION = "photo-v3-sol-4.1";
export const PHOTO_QUESTIONS = [
  { id: "breathing", text: "Trouble breathing, collapse, a seizure, or trouble staying awake?" },
  { id: "gums", text: "Have you noticed unusually pale, white, gray, blue or purple gums or tongue?" },
  { id: "exposure", text: "Possible poisoning, a snakebite, overheating or a serious injury?" },
  { id: "bleeding", text: "Heavy bleeding, a deep wound, vomiting blood or black, tarry stool?" },
  { id: "swelling", text: "Sudden swelling of the face, a swollen belly or trying to vomit with nothing coming up?" },
  { id: "pain", text: "Straining to pee, little or no urine, severe pain or an eye injury?" },
] as const;

export type QuestionId = typeof PHOTO_QUESTIONS[number]["id"];
export type PhotoAnswer = "yes" | "no" | "unsure";
export type PhotoScreen = { revision: string; answers: Partial<Record<QuestionId, PhotoAnswer>> };

export function photoDecision(input: unknown): "urgent" | "incomplete" | "answered" {
  if (!input || typeof input !== "object" || Array.isArray(input)) return "incomplete";
  const { revision, answers } = input as PhotoScreen;
  if (!answers || typeof answers !== "object" || Array.isArray(answers)) return "incomplete";
  // One concern wins even if the remaining answers are missing or stale.
  const values = Object.values(answers);
  if (values.some(value => value === "yes" || value === "unsure")) return "urgent";
  return revision === PHOTO_REVISION && values.length === PHOTO_QUESTIONS.length &&
    PHOTO_QUESTIONS.every(({ id }) => Object.prototype.hasOwnProperty.call(answers, id) && answers[id] === "no")
    ? "answered" : "incomplete";
}

// Supplement the existing emergency and toxin rules for free text. In particular
// a photo can miss both a bite and a change in gum color.
export function photoWarning(text: string): string | undefined {
  if (/\b(?:snake[- ]?bite|rattlesnake|(?:rattle|copperhead|coral |venomous )?snake\b.{0,55}\b(?:bit|bite|struck)|(?:bit|bitten|bite)\b.{0,55}\b(?:rattle)?snake|envenomation|copperhead|cottonmouth)\b/i.test(text))
    return "Possible snakebite";
  const color = "(?:pale|white|blue|bluish|gr[ea]y|purple|very light|colorless)";
  if (new RegExp("\\b(?:" + color + " (?:gums?|tongue)|(?:gums?|tongue) (?:are |is |look |looks |turned |seem |very |almost |so |really |now )*" + color + ")\\b", "i").test(text))
    return "Possible change in gum or tongue color";
  if (/\b(?:black[ ,/-]*(?:and )?(?:tarry )?(?:poop|stools?)|tarry (?:poop|stools?)|melena|(?:poop|stools?) (?:is |are |looks? )*(?:black|tarry)|deep (?:cut|wound)|(?:swollen |swelling of (?:the )?)face|facial swelling|face (?:is )?swollen|eye injury|severe pain)\b/i.test(text))
    return "Possible urgent symptom";
}

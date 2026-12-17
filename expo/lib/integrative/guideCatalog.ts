import type { Pet, Species } from "@/types/pet";
import { GRADED_PRODUCTS } from "../protocols/productCatalog";
import { warningSigns } from "../safetySignals";
import { careHold, eligibleSpecies } from "./eligibility";
import { checkProductSafety, type ProductAction } from "../protocols/productSafety";

export const concerns = {
  Digestion:
    "Start with a meal and stool diary. Ask your vet about ongoing changes before trying a new food.",
  Itching:
    "Record the timing and location of scratching. Itching has many causes. Ask about parasites and skin disease first.",
  Mobility: "Try a non-slip path to food and water. Record changes in walking or jumping for your vet.",
  Anxiety:
    "Offer a quiet retreat and predictable routines. Introduce puzzles gradually and stop if frustration builds.",
  Dental:
    "Ask your vet to check for pain before brushing. Use pet toothpaste only. A sore or bleeding mouth needs care.",
  "Healthy aging":
    "Keep essentials easy to reach and track appetite, weight and activity. Discuss changes at a senior visit.",
  Enrichment:
    "Offer a short supervised game. Keep sessions easy and count any food toward the usual daily portion.",
};
export type Concern = keyof typeof concerns;
export type GuideItem = {
  id: string;
  name: string;
  species: Species | "both";
  topics: Concern[];
  kind: "Activity" | "Equipment" | "Supplement" | "Food" | "Raw" | "Catalog";
  rules?: number[];
  why: string;
  caution: string;
  alternative: string;
  page?: string;
  ingredients?: string;
};

// Exact manufacturer pages. Only eligible equipment has a store action.
// Labels are selected examples for comparison, never a complete ingredient panel.
export const guide: readonly GuideItem[] = [
  {
    id: "find",
    name: "Find the meal",
    species: "both",
    kind: "Activity",
    topics: ["Enrichment", "Anxiety", "Healthy aging", "Digestion"],
    why: "A simple scent game lets your pet explore at their own pace. It cannot treat anxiety.",
    caution: "Use a little of the usual meal in open dishes. Separate pets and stop if they guard food.",
    alternative: "Start with a single dish in sight.",
  },
  {
    id: "grip",
    name: "A steadier route",
    species: "both",
    kind: "Activity",
    topics: ["Mobility", "Healthy aging"],
    why: "A flat, secure surface can make a slippery route easier to navigate. It cannot establish why movement changed.",
    caution: "Avoid loose mats and stairs. Ask about pain or a new limp.",
    alternative: "Move the bed and water onto a level, grippy surface.",
  },
  {
    id: "itch",
    name: "Skin and coat diary",
    species: "both",
    kind: "Activity",
    topics: ["Itching"],
    why: "Photos in consistent lighting can help your vet see changes. A picture cannot identify the cause.",
    caution:
      "Skip topical oils and home remedies. Seek care promptly for sores or rapidly spreading redness.",
    alternative: "Mark affected areas in a written log.",
  },
  {
    id: "slow",
    name: "Shallow slow feeder",
    species: "both",
    kind: "Equipment",
    topics: ["Digestion", "Enrichment"],
    why: "A shallow feeder can spread out mealtime. Slower eating cannot rule out digestive disease.",
    caution: "Choose a washable size that fits the muzzle. Supervise and remove if chewed or frustrating.",
    alternative: "Divide the usual meal between two shallow dishes.",
  },
  {
    id: "pupsicle",
    name: "WOOF Pupsicle",
    species: "dog",
    kind: "Equipment",
    topics: ["Enrichment", "Anxiety"],
    page: "https://mywoof.com/products/pupsicle",
    why: "A fillable toy for supervised licking. No calming or anxiety treatment claim.",
    caution:
      "Follow the size chart. Use familiar food only. Remove when empty or damaged and avoid with destructive chewers.",
    alternative: "Spread a little of the usual wet food on a washable plate.",
  },
  {
    id: "toppl",
    name: "West Paw Toppl",
    species: "dog",
    kind: "Equipment",
    topics: ["Digestion", "Enrichment", "Healthy aging"],
    page: "https://www.westpaw.com/products/toppl-treat-toy",
    why: "Its open shape lets you adjust how hard food is to reach. It does not prevent bloat.",
    caution: "Choose the correct size and supervise. Take away if pieces loosen or chewing becomes intense.",
    alternative: "Try a shallow dish with the usual meal spread out.",
  },
  ...(["dog", "cat"] as const).map(
    (species): GuideItem => ({
      id: "pawzler-" + species,
      name: "Pawzler " + (species === "dog" ? "Smarty Set" : "Curious Cat Set"),
      species,
      kind: "Equipment",
      topics: ["Enrichment", "Anxiety", "Healthy aging"],
      page: "https://us.pawzler.com/product/" + (species === "dog" ? "smarty-set" : "curious-cat-set") + "/",
      why: "A modular puzzle offers a choice of difficulty. Interest varies by pet.",
      caution: "Start with open compartments. Supervise moving parts and remove the board if chewed.",
      alternative: "Hide a few pieces of the usual meal in open dishes.",
    }),
  ),
  {
    id: "brush",
    name: "RADIUS Lush & Plush Pet Toothbrush",
    species: "both",
    kind: "Equipment",
    topics: ["Dental", "Healthy aging"],
    page: "https://madebyradius.com/products/lush-plush-soft-pet-toothbrush",
    why: "Gentle brushing helps control plaque. This brand has no special clinical endorsement here.",
    caution: "Check the size and mouth comfort first. Never force brushing or use human toothpaste.",
    alternative: "Ask your clinic to demonstrate with a soft pet brush.",
  },
  {
    id: "kit",
    name: "RADIUS Organic Canine Dental Kit",
    species: "dog",
    kind: "Equipment",
    topics: ["Dental"],
    page: "https://madebyradius.com/products/canine-organic-dental-solutions-kit",
    why: "A dog brush and paste together can simplify getting started. Brushing technique matters more than the brand.",
    caution: "Review the paste label with your vet. Stop if brushing hurts.",
    alternative: "Use a suitable brush already at home.",
  },
  {
    id: "dm01",
    name: "Dog is Human DM-01 · Beef",
    species: "dog",
    kind: "Supplement",
    topics: ["Healthy aging", "Mobility", "Digestion", "Itching"],
    ingredients:
      "Beef, glucosamine, chondroitin, salmon oil, probiotics, vitamin A, vitamin D3, vitamin E, B2, B6, B9, B12",
    why: "A multi-ingredient example for reviewing overlap. Complete diets often supply needed vitamins. No demonstrated need is inferred.",
    caution:
      "Includes beef, crustacean-derived glucosamine and salmon oil. Extra vitamins A and D can be harmful. Never combine without a diet review.",
    alternative: "Bring the food label to your vet before adding anything.",
  },
  {
    id: "fourleafrover_protect",
    name: "Four Leaf Rover Protect",
    species: "dog",
    kind: "Supplement",
    topics: ["Digestion"],
    ingredients: "Probiotics",
    why: "A soil-based probiotic example. Findings for one strain cannot establish a benefit for another.",
    caution: "Ask about immune status and medicines. Persistent diarrhea needs a veterinary assessment.",
    alternative: "Keep a stool and food diary.",
  },
  {
    id: "fourleafrover_safe_sea",
    name: "Four Leaf Rover Safe-Sea",
    species: "dog",
    kind: "Supplement",
    topics: ["Mobility", "Itching", "Healthy aging"],
    ingredients: "Green-lipped mussel oil, omega-3",
    why: "A marine oil example. Evidence for specific fatty acids cannot establish this blend will relieve symptoms.",
    caution: "Review shellfish, fat tolerance, bleeding risk and medicines with your vet.",
    alternative: "Check the current diet for existing omega-3 sources.",
  },
  {
    id: "oral",
    name: "Four Leaf Rover Oral Probiotics",
    species: "dog",
    kind: "Supplement",
    topics: ["Dental"],
    ingredients: "Probiotics",
    why: "A dental powder for label review. Oral and intestinal probiotics are not interchangeable.",
    caution: "A powder cannot replace brushing, an exam or treatment of dental pain.",
    alternative: "Learn a gentle brushing routine.",
  },
  {
    id: "primitive",
    name: "Proactive Paws Primitive Probiotics",
    species: "dog",
    kind: "Supplement",
    topics: ["Digestion"],
    ingredients: "Probiotics",
    why: "Another probiotic formula to compare. Strain, amount and purpose matter.",
    caution: "Have your vet review the full blend, especially with immune compromise or other supplements.",
    alternative: "Review meals and recent changes before adding a blend.",
  },
  {
    id: "broth",
    name: "Smallbatch Organic Chicken Bone Broth",
    species: "dog",
    kind: "Food",
    topics: ["Digestion", "Healthy aging"],
    ingredients: "Chicken, organic lemon",
    why: "A shelf-stable topper to discuss for variety. It is not a complete diet or a treatment for poor appetite.",
    caution:
      "Dogs only. Smallbatch advises against this recipe for cats because it contains lemon. Review sodium and diet restrictions with your vet.",
    alternative: "Ask about adding plain water to the regular meal.",
  },
  {
    id: "hearts",
    name: "Smallbatch Freeze-Dried Chicken Heart Treats",
    species: "both",
    kind: "Raw",
    topics: ["Enrichment"],
    why: "Raw treat example for label education. Freeze-drying does not reliably kill pathogens.",
    caution: "CDC advises against raw pet food, including treats. People and animals can become ill.",
    alternative: "Use a portion of the usual cooked food instead.",
  },
  {
    id: "booster",
    name: "Smallbatch Freeze-Dried Beef Super Boosters",
    species: "both",
    kind: "Raw",
    topics: ["Digestion"],
    why: "Raw topper example for label education. Freeze-drying does not guarantee food safety.",
    caution: "CDC advises against raw pet food. Contamination can affect pets and household members.",
    alternative: "Use the regular complete meal or discuss cooked options with your vet.",
  },
];

// Saved references from Trusted picks are for review. Return to the original
// product screen for current availability, safety notes and a store link.
export const fromCatalog = GRADED_PRODUCTS.filter(
  (p) => p.action === "recommend" && p.species !== "environment",
).map((p): GuideItem & { source: string } => ({
  id: "pick-" + p.id,
  name: p.name,
  kind: "Catalog",
  topics: [],
  rules: p.safetyRuleIds,
  species: p.species === "environment" || p.species.length > 1 ? "both" : p.species[0],
  source: p.url,
  why: p.brand + " · Evidence grade " + p.grade + ". Saved from Petwell’s reviewed catalog.",
  caution: "Return to the original review for current cautions before using this product.",
  alternative: "Compare the full label with your current routine before buying.",
}));

export function guideAlert(pet: Pet) {
  const signs = [pet.statusNote, pet.recentChange, pet.riskWatch].filter(Boolean);
  const check = checkProductSafety(
    { name: "Care review", species: [pet.species], safetyRuleIds: [6], ailments: [] },
    "info_only",
    { ...pet, currentSigns: signs },
  );
  return check.emergencyCopy ?? warningSigns(signs.join(". "))[0];
}

export function guideAction(
  item: GuideItem,
  pet: Pet,
  medications: string[] = pet.medications ?? [],
): ProductAction {
  if (
    !eligibleSpecies(item, pet.species) ||
    careHold({ ...pet, medications }) ||
    guideAlert(pet) ||
    item.kind === "Raw"
  )
    return "avoid";
  const adult = Number.isFinite(pet.ageYears) && pet.ageYears >= 1;
  const healthReview = pet.conditions.length > 0 || pet.status !== "stable";
  if (["Supplement", "Food", "Catalog"].includes(item.kind) && (!adult || healthReview)) return "avoid";
  const action =
    item.kind === "Equipment" && adult && !healthReview
      ? "recommend"
      : item.kind === "Activity"
        ? "info_only"
        : "vet_only";
  return checkProductSafety(
    {
      name: item.name,
      species: [pet.species],
      safetyRuleIds: item.rules ?? (item.id === "dm01" || item.id === "fourleafrover_safe_sea" ? [8] : []),
      ailments: item.topics,
    },
    action,
    { ...pet, medications },
  ).action;
}

import assert from "node:assert/strict";
import type { Pet } from "../types/pet";
import { concerns, fromCatalog, guide, guideAction, guideAlert } from "../lib/integrative/guideCatalog";
import {
  emptyRoutine,
  followUp,
  forOwner,
  nextCheck,
  overlaps,
  perDay,
  updateRoutine,
  type Trial,
} from "../lib/integrative/routine";
import { shoppingLink, verifiedDiscount } from "../lib/integrative/shopping";

const dog: Pet = {
  id: "a",
  name: "Pip",
  breed: "Mixed",
  species: "dog",
  ageYears: 3,
  weightLb: 30,
  conditions: [],
  allergies: [],
  photo: "",
  sex: "male",
  status: "stable",
  statusNote: "",
  recentChange: "",
  riskWatch: "",
};
const cat: Pet = { ...dog, species: "cat" };
assert.equal(new Set(guide.map((i) => i.id)).size, guide.length);
for (const pet of [dog, cat]) {
  for (const topic of Object.keys(concerns)) {
    assert.ok(
      guide.some((i) => i.topics.some((t) => t === topic) && guideAction(i, pet) !== "avoid"),
      topic,
    );
  }
  assert.ok(fromCatalog.length > 0);
  for (const item of [...guide, ...fromCatalog]) {
    const action = guideAction(item, pet);
    if ((item.species !== "both" && item.species !== pet.species) || item.kind === "Raw")
      assert.equal(action, "avoid");
    if (item.kind !== "Equipment") assert.equal(shoppingLink(item.page, action), null);
    for (const changed of [
      { medications: ["Insulin"] },
      { allergies: ["Beef"] },
      { conditions: ["Food intolerance"] },
      { statusNote: "Collapsed" },
    ]) {
      assert.equal(guideAction(item, { ...pet, ...changed }), "avoid");
    }
    for (const changed of [
      { ageYears: 0 },
      { conditions: ["Kidney disease"] },
      { status: "watch" as const },
    ]) {
      assert.notEqual(guideAction(item, { ...pet, ...changed }), "recommend");
    }
    if (item.page && action === "recommend") {
      assert.deepEqual(shoppingLink(item.page, action), { url: item.page, affiliate: false });
      assert.equal(shoppingLink(item.page + "?discount=someone", action), null);
    }
  }
}
assert.ok(guideAlert({ ...cat, statusNote: "Straining to urinate" }));
const sample = guide.find((i) => i.id === "dm01")!;
assert.equal(guideAction(sample, cat), "avoid");
assert.equal(guideAction(sample, dog), "vet_only");
assert.equal(guideAction(sample, { ...dog, conditions: ["Kidney disease"] }), "avoid");
const found = overlaps([
  { name: "Meal", text: "fish oil, DHA, cholecalciferol, retinol, B-12" },
  { name: "Multi", text: sample.ingredients! },
  { name: "Joint", text: "GLUCOSAMINE, EPA" },
]);
assert.deepEqual(
  found.map((g) => g.name),
  ["Vitamin A", "Vitamin D", "B12", "Omega-3 sources", "Glucosamine"],
);
assert.deepEqual(found[3].sources, ["Meal", "Multi", "Joint"]);
assert.deepEqual(
  overlaps([
    { name: "A", text: "3 days, fish oil, EPA" },
    { name: "B", text: "vitamin D3" },
  ]),
  [],
);
for (const days of ["0", "-1", "", "Infinity", "1.5"]) assert.equal(perDay({ price: "10", days }), null);
assert.equal(perDay({ price: "25.50", days: "30" }), 0.85);
assert.equal(perDay({ price: "-4", days: "10" }), null);
assert.equal(perDay(), null);
const trial: Trial = {
  name: "test",
  target: "itch",
  baseline: { day: 0, score: 6, date: "2028-02-16", note: "" },
  checks: [],
};
assert.deepEqual(nextCheck(trial, "2028-02-29"), { day: 14, date: "2028-03-01", due: false });
assert.throws(() => followUp(trial, "2028-02-29", 7, ""));
assert.throws(() => followUp(trial, "2028-03-01", 11, ""));
const first = followUp(trial, "2028-03-01", 0, "");
assert.throws(() => followUp(first, "2028-03-01", 1, ""));
const second = followUp(first, "2028-03-17", 3, "");
assert.equal(nextCheck(second, "2028-04-16")?.day, 60);
assert.equal(nextCheck(followUp(second, "2028-04-16", 3, ""), "2029-01-01"), null);
assert.equal(nextCheck(trial, "2028-03-18")?.day, 30);
assert.equal(nextCheck({ ...trial, ended: "2028-02-22" }, "2029-01-01"), null);
const data = updateRoutine({}, "first", "one", (r) => ({ ...r, trials: [trial] }));
const more = updateRoutine(data, "second", "one", () => emptyRoutine);
assert.deepEqual(forOwner(more, null), {});
assert.equal(forOwner(more, "first").two, undefined);
assert.equal(forOwner(more, "first").one.trials.length, 1);
assert.equal(forOwner(more, "second").one.trials.length, 0);
const approved = {
  page: "example",
  tracked: "example?ref=test",
  mobilePermission: true,
  attributionTested: true,
  expires: "2026-06-01",
  discount: { code: "TEST", terms: "On this item only", tested: true, expires: "2026-03-01" },
} as const;
assert.equal(verifiedDiscount(approved, Date.parse("2026-02-01"))?.code, "TEST");
assert.equal(verifiedDiscount(approved, Date.parse("2026-03-01")), undefined);
assert.equal(verifiedDiscount({ ...approved, expires: "invalid" }, Date.parse("2026-02-01")), undefined);
assert.equal(
  verifiedDiscount(
    { ...approved, discount: { ...approved.discount, code: "100%??" } },
    Date.parse("2026-02-01"),
  ),
  undefined,
);
console.log("PASS shopping guide · species, care holds, labels, costs, follow-ups, isolation and offers");

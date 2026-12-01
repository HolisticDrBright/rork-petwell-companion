/**
 * Medical ID acceptance tests (app side). The database half — live
 * projections, the signed-out link, revocation, Care Circle visibility — is
 * supabase/tests/medical-id.sql, run by scripts/run-sql-checks.sh.
 *
 * What is checked here is everything between the database and a person's
 * eyes: that a card payload is validated before it is trusted, that the
 * printed card carries a QR code a phone can actually read back to the share
 * link, that it shows the data it was handed at that moment, and that an
 * empty list is never worded as a clean bill of health.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { URL } from "node:url";
import { runInNewContext } from "node:vm";
import jsQR from "jsqr";

import { SECTION_LABELS } from "../lib/careCircle";
import {
  BLOOD_TYPE_OPTIONS,
  MEDICAL_ID_EMPTY,
  cleanMedicalIdDraft,
  draftFromCard,
  isAccessRefusal,
  isMedicalIdCard,
  medicalIdShareUrl,
  WALLET_CARD_LINES,
  medicationLine,
  shareLinkForExport,
  walletCardHtml,
  type MedicalIdCard,
} from "../lib/medicalId";
import { qrMatrix, qrSvg } from "../lib/qr";
import { OWNED_TABLES } from "../services/ownedTables";

const TOKEN = "0123456789abcdef".repeat(4);
const VIEWER = new URL("https://share.petwell.example/app/");

function sample(species: "cat" | "dog", over: Partial<MedicalIdCard> = {}): MedicalIdCard {
  return {
    version: 1,
    generated_at: "2026-11-30T15:00:00.000Z",
    pet: { name: species === "cat" ? "Luna" : "Buddy", species, breed: species === "cat" ? "Domestic shorthair" : "Beagle", age_years: 7, sex: "female", weight_lb: species === "cat" ? 9.5 : 24 },
    blood_type: species === "cat" ? "Type A" : "DEA 1 negative",
    microchip_number: "985112345678903",
    primary_vet: { name: "Dr. Rivera", phone: "555-0100", address: "1 Main St" },
    emergency_vet: { name: "All Night Animal ER", phone: "555-0199" },
    owner_contacts: [{ name: "Sam", phone: "555-0111", relation: "Owner" }],
    notes: "Nervous at the vet",
    updated_at: "2026-11-29T10:00:00.000Z",
    chronic_conditions: [{ label: "Chronic kidney disease", detail: null }],
    allergies: [{ label: "Chicken", detail: null, severity: "moderate" }],
    medications_shared: true,
    current_meds: [
      { name: "Benazepril", amount: "10 mg", instructions: "With food", schedule: "FREQ=DAILY", time: "08:00", source: "schedule" },
      { name: "Gabapentin", amount: "50 mg", instructions: null, schedule: "Twice daily", time: null, source: "profile" },
    ],
    recent_vaccines: [{ name: "Rabies", date: "2026-03-01", detail: "Due: 2027-03-01" }],
    ...over,
  };
}

/** Read the QR code out of printed markup the way a phone would: as pixels. */
function scan(html: string): string | null {
  const svg = html.match(/<svg[^>]*data-qr="1"[^>]*viewBox="0 0 (\d+) \1"[^>]*>[\s\S]*?<\/svg>/);
  if (!svg) return null;
  const side = Number(svg[1]);
  const dark = new Set<string>();
  for (const m of svg[0].matchAll(/M(\d+) (\d+)h1v1h-1z/g)) dark.add(`${m[1]},${m[2]}`);
  const scale = 4;
  const px = side * scale;
  const rgba = new Uint8ClampedArray(px * px * 4);
  for (let y = 0; y < px; y++) {
    for (let x = 0; x < px; x++) {
      const v = dark.has(`${Math.floor(x / scale)},${Math.floor(y / scale)}`) ? 0 : 255;
      rgba.set([v, v, v, 255], (y * px + x) * 4);
    }
  }
  return jsQR(rgba, px, px)?.data ?? null;
}

// ── Both species, every surface ─────────────────────────────────────────────
for (const species of ["cat", "dog"] as const) {
  const card = sample(species);
  assert.equal(isMedicalIdCard(card), true, `${species}: a well-formed card is accepted`);
  assert.equal(isMedicalIdCard(JSON.parse(JSON.stringify(card))), true, `${species}: and survives a round trip through JSON`);
  assert.ok(BLOOD_TYPE_OPTIONS[species].length >= 2, `${species}: blood type choices exist`);
  assert.ok(BLOOD_TYPE_OPTIONS[species].includes(card.blood_type!), `${species}: the sample blood type is one of the choices`);

  const url = medicalIdShareUrl(VIEWER, TOKEN)!;
  const html = walletCardHtml(card, { shareUrl: url, generatedAt: new Date("2026-11-30T15:00:00Z") });
  for (const expected of [card.pet.name, species === "cat" ? "Cat" : "Dog", "Benazepril", "10 mg", "Gabapentin", "Rabies",
    "Chronic kidney disease", "Chicken", "985112345678903", "Dr. Rivera", "555-0100", "All Night Animal ER", "Sam", "555-0111"]) {
    assert.ok(html.includes(expected), `${species}: the printed card shows ${expected}`);
  }
  assert.equal(scan(html), url, `${species}: the printed QR code scans back to the share link`);
}
console.log("PASS cat and dog cards validate, print every field, and carry a QR code that scans to the share link");

// ── The share link ──────────────────────────────────────────────────────────
const link = medicalIdShareUrl(VIEWER, TOKEN)!;
const parsed = new URL(link);
assert.equal(parsed.origin + parsed.pathname, "https://share.petwell.example/app/medical-id-share");
assert.equal(parsed.hash, "#" + TOKEN, "the credential travels in the fragment");
assert.equal(parsed.search, "", "and never in the query string, which servers log");
assert.equal(medicalIdShareUrl(new URL("https://share.petwell.example"), TOKEN), "https://share.petwell.example/medical-id-share#" + TOKEN);
assert.equal(medicalIdShareUrl(null, TOKEN), null, "no configured viewer, no link");
assert.equal(medicalIdShareUrl(VIEWER, "short"), null);
assert.equal(medicalIdShareUrl(VIEWER, TOKEN.toUpperCase()), null);
assert.equal(medicalIdShareUrl(VIEWER, TOKEN + "0"), null);
// A data export says that a link is on. It does not carry the link.
const exportedLink = shareLinkForExport({ id: "f0000000-0000-4000-8000-000000000101", token: TOKEN, created_at: "2026-11-30T15:00:00Z", expires_at: null });
assert.deepEqual(exportedLink, [{ created_at: "2026-11-30T15:00:00Z", expires_at: null }]);
assert.ok(!JSON.stringify(exportedLink).includes(TOKEN), "the credential stays out of the export");
assert.deepEqual(shareLinkForExport(null), [], "sharing off exports as no link");
assert.deepEqual(shareLinkForExport("link"), []);
console.log("PASS share links keep the token in the fragment and refuse malformed tokens");

// ── QR code ─────────────────────────────────────────────────────────────────
const matrix = qrMatrix(link);
assert.ok(matrix.length >= 21 && matrix.every(row => row.length === matrix.length), "a square matrix");
const standalone = qrSvg(link);
assert.equal(scan(standalone), link, "the generated SVG decodes to exactly the text it was given");
assert.notEqual(qrSvg(link), qrSvg(link.replace(/.$/, "0")), "different links make different codes");
assert.ok(!/<script|href=|xlink|<image/i.test(standalone), "the SVG is plain shapes, nothing that can load or run");
console.log("PASS the QR code is real: decoding the SVG returns the link");

// ── Live data at generation time ────────────────────────────────────────────
const before = sample("dog");
const after = sample("dog", {
  current_meds: [{ name: "Maropitant", amount: "16 mg", instructions: null, schedule: "FREQ=DAILY", time: "09:00", source: "schedule" }],
});
const printedBefore = walletCardHtml(before, { shareUrl: link, generatedAt: new Date("2026-11-30T15:00:00Z") });
const printedAfter = walletCardHtml(after, { shareUrl: link, generatedAt: new Date("2026-12-02T09:30:00Z") });
assert.ok(printedBefore.includes("Benazepril") && !printedBefore.includes("Maropitant"));
assert.ok(printedAfter.includes("Maropitant") && !printedAfter.includes("Benazepril"), "a new print shows the medications as they are now");
assert.ok(printedBefore.includes("Nov 30, 2026") && printedAfter.includes("Dec 2, 2026"), "and says when it was printed");
assert.equal(scan(printedAfter), link, "the code on a reprint still points at the same live link");
console.log("PASS a reprint shows the data it was generated from and the date it was generated");

// ── What the card must never imply ──────────────────────────────────────────
const bare = sample("cat", { current_meds: [], recent_vaccines: [], chronic_conditions: [], allergies: [], blood_type: null, microchip_number: null });
const bareHtml = walletCardHtml(bare, { shareUrl: null, generatedAt: new Date("2026-11-30T15:00:00Z") });
assert.ok(bareHtml.includes(MEDICAL_ID_EMPTY.meds) && MEDICAL_ID_EMPTY.meds.includes("in Petwell"));
assert.ok(bareHtml.includes(MEDICAL_ID_EMPTY.vaccines) && MEDICAL_ID_EMPTY.vaccines.includes("in Petwell"));
for (const text of Object.values(MEDICAL_ID_EMPTY)) {
  assert.ok(!/\b(none|healthy|no known|up to date|not allergic|takes no)\b/i.test(text), `"${text}" does not read as a clinical finding`);
}
assert.ok(!bareHtml.includes("<svg"), "no share link, no QR code");
assert.ok(bareHtml.includes("Sharing is off"), "and the card says why there is no code");
const withheld = walletCardHtml(sample("dog", { medications_shared: false, current_meds: [] }), { shareUrl: null, generatedAt: new Date() });
assert.ok(withheld.includes(MEDICAL_ID_EMPTY.medsWithheld) && !withheld.includes(MEDICAL_ID_EMPTY.meds),
  "withheld medications are called withheld, not missing");
console.log("PASS an empty list reads as 'nothing recorded here', never as a finding, and withheld is not the same as empty");

// ── Hostile and oversized content ───────────────────────────────────────────
const hostile = sample("dog", {
  pet: { ...sample("dog").pet, name: `<img src=x onerror=alert(1)>` },
  notes: `"><script>alert(1)</script>`,
  current_meds: Array.from({ length: 9 }, (_, i) => ({ name: `Medication ${i + 1}`, amount: null, instructions: null, schedule: null, time: null, source: "profile" as const })),
});
const hostileHtml = walletCardHtml(hostile, { shareUrl: link, generatedAt: new Date("2026-11-30T15:00:00Z") });
assert.ok(!hostileHtml.includes("<img src=x") && !hostileHtml.includes("<script>alert"), "user text is escaped");
assert.ok(hostileHtml.includes("&lt;img src=x"));
assert.ok(hostileHtml.includes("Medication 1") && !hostileHtml.includes("Medication 9"), "a long list is cut to fit a wallet card");
assert.ok(hostileHtml.includes(`(${WALLET_CARD_LINES.medications} of 9, scan for all)`), "and says how many are shown and where the rest are");
assert.ok(walletCardHtml(hostile, { shareUrl: null, generatedAt: new Date("2026-11-30T15:00:00Z") }).includes(`(${WALLET_CARD_LINES.medications} of 9, see the app)`),
  "with no code to scan, it points at the app instead");
assert.ok(!walletCardHtml(sample("dog"), { shareUrl: link, generatedAt: new Date() }).includes(" of 2,"), "a list that fits says nothing about being cut");
assert.equal(scan(hostileHtml), link);

// The card is the same size whatever the print renderer thinks an inch is.
const onPaper = walletCardHtml(sample("cat"), { shareUrl: link, generatedAt: new Date("2026-11-30T15:00:00Z") });
const fromIphone = walletCardHtml(sample("cat"), { shareUrl: link, generatedAt: new Date("2026-11-30T15:00:00Z"), unitsPerInch: 72 });
assert.ok(onPaper.includes("html{font-size:9.6px") && fromIphone.includes("html{font-size:7.2px"), "one rem is a tenth of an inch on either");
assert.equal(onPaper.replace("font-size:9.6px", ""), fromIphone.replace("font-size:7.2px", ""), "and nothing else about the card differs");
const lengths = onPaper.match(/<style>[\s\S]*?<\/style>/)![0].replace(/html\{font-size:[\d.]+px/, "").match(/[\d.]+(px|pt|in|cm|mm)\b/g);
assert.deepEqual(lengths, null, "no length in the card bypasses that scale");
console.log("PASS printed cards escape user text and say when a list was cut to fit");

// ── Payloads from the network are checked before they are shown ─────────────
const good = sample("cat");
for (const [label, bad] of [
  ["a future version", { ...good, version: 2 }],
  ["no pet", { ...good, pet: null }],
  ["an unsupported species", { ...good, pet: { ...good.pet, species: "bird" } }],
  ["medications that are not a list", { ...good, current_meds: "Benazepril" }],
  ["a medication with no name", { ...good, current_meds: [{ ...good.current_meds[0], name: 7 }] }],
  ["an unknown medication source", { ...good, current_meds: [{ ...good.current_meds[0], source: "guess" }] }],
  ["contacts that are not a list", { ...good, owner_contacts: {} }],
  ["a contact with a non-text phone", { ...good, owner_contacts: [{ name: "Sam", phone: 5550111 }] }],
  ["a missing sharing flag", { ...good, medications_shared: undefined }],
  ["a string", "card"],
  ["nothing", null],
] as const) {
  assert.equal(isMedicalIdCard(bad), false, `rejects ${label}`);
}
// Who may edit is the database's to say. Absent (a share link) and false both mean read-only.
assert.equal(isMedicalIdCard({ ...good, can_edit: true }), true);
assert.equal(isMedicalIdCard({ ...good, can_edit: false }), true);
assert.equal(isMedicalIdCard({ ...good, can_edit: "yes" }), false, "rejects an edit flag that is not a yes or a no");
console.log("PASS malformed card payloads are rejected before rendering");

// ── "Not shared with you" is told apart from "could not reach Petwell" ──────
// A card already on screen survives the second and is taken away by the first.
assert.equal(isAccessRefusal({ code: "42501", message: "insufficient_privilege" }), true);
assert.equal(isAccessRefusal({ code: "PGRST202", message: "Could not find the function" }), false, "a backend without the feature is not a refusal");
assert.equal(isAccessRefusal(new TypeError("Failed to fetch")), false, "nor is a dropped connection");
assert.equal(isAccessRefusal({ code: 42501 }), false);
assert.equal(isAccessRefusal(null), false);
assert.equal(isAccessRefusal(undefined), false);
console.log("PASS only a refusal from the database counts as access withdrawn");

// ── The edit form sends only what the database accepts ──────────────────────
const draft = draftFromCard(sample("cat"));
assert.deepEqual(draft.owner_contacts, [{ name: "Sam", phone: "555-0111", relation: "Owner" }]);
const cleaned = cleanMedicalIdDraft({
  ...draft, blood_type: "  Type B ", notes: "   ",
  primary_vet: { name: " Dr. Rivera ", phone: "", address: "" },
  owner_contacts: [...draft.owner_contacts, { name: "", phone: " ", relation: "" }],
});
assert.ok(cleaned.ok);
assert.deepEqual(Object.keys(cleaned.fields).sort(), ["blood_type", "emergency_vet", "microchip_number", "notes", "owner_contacts", "primary_vet"]);
assert.equal(cleaned.fields.blood_type, "Type B");
assert.equal(cleaned.fields.notes, "");
assert.deepEqual(cleaned.fields.primary_vet, { name: "Dr. Rivera" });
assert.deepEqual(cleaned.fields.owner_contacts, [{ name: "Sam", phone: "555-0111", relation: "Owner" }], "a blank contact row is dropped, not saved");
assert.equal(cleanMedicalIdDraft({ ...draft, notes: "n".repeat(601) }).ok, false);
assert.equal(cleanMedicalIdDraft({ ...draft, microchip_number: "9".repeat(41) }).ok, false);
assert.equal(cleanMedicalIdDraft({ ...draft, owner_contacts: Array.from({ length: 5 }, (_, i) => ({ name: `Person ${i}`, phone: "", relation: "" })) }).ok, false);
assert.equal(cleanMedicalIdDraft({ ...draft, owner_contacts: [{ name: "", phone: "", relation: "Neighbour" }] }).ok, false,
  "a contact needs a name or a number to be any use");
const rejected = cleanMedicalIdDraft({ ...draft, notes: "n".repeat(601) });
assert.ok(!rejected.ok && rejected.error.length > 10, "and the owner is told what to fix");
console.log("PASS the edit form trims, drops blank rows, and refuses what the database would refuse");

// ── Medication lines ────────────────────────────────────────────────────────
assert.equal(medicationLine(good.current_meds[0]), "Benazepril · 10 mg · Daily at 08:00 · With food");
assert.equal(medicationLine(good.current_meds[1]), "Gabapentin · 50 mg · Twice daily");
assert.equal(medicationLine({ name: "Insulin", amount: null, instructions: null, schedule: "FREQ=HOURLY;INTERVAL=12", time: "07:30", source: "schedule" }),
  "Insulin · Every 12 hours from 07:30");
assert.equal(medicationLine({ name: "Flea treatment", amount: null, instructions: null, schedule: "FREQ=MONTHLY", time: "09:00", source: "schedule" }),
  "Flea treatment · Monthly");
assert.equal(medicationLine({ name: "Eye drops", amount: "1 drop", instructions: null, schedule: "FREQ=DAILY;COUNT=1", time: "09:00", source: "schedule" }),
  "Eye drops · 1 drop · One time");
console.log("PASS medication lines read as a person would say them");

// ── Wiring that is easy to forget ───────────────────────────────────────────
const layout = readFileSync(new URL("../app/_layout.tsx", import.meta.url), "utf8");
const initializer = layout.match(/\/\/ A shared link[\s\S]*?(?=SplashScreen\.preventAutoHideAsync)/)?.[0];
assert.ok(initializer?.includes("initSentry()"));
function startsTelemetry(pathname: string): boolean {
  let started = false;
  runInNewContext(initializer!, { Platform: { OS: "web" }, window: { location: { pathname } }, initSentry: () => { started = true; } });
  return started;
}
assert.equal(startsTelemetry("/medical-id-share"), false, "the signed-out card starts without telemetry: its URL holds a credential");
assert.equal(startsTelemetry("/app/medical-id-share/"), false);
assert.equal(startsTelemetry("/vet-visit-share"), false, "and the visit viewer still does too");
assert.equal(startsTelemetry("/medical-id"), true, "the owner's own card screen is an ordinary screen");
assert.ok(layout.includes('name="medical-id"') && layout.includes('name="medical-id-share"'), "both screens are registered");

assert.ok((OWNED_TABLES as readonly string[]).includes("pet_medical_ids"), "the card is part of 'export all my data'");
assert.ok(!(OWNED_TABLES as readonly string[]).includes("pet_medical_id_links"), "the link credential is not something to export");
assert.ok(/Medical ID/.test(SECTION_LABELS.vet_emergency_contacts.note), "the Care Circle toggle says it covers the Medical ID");

const sharedPet = readFileSync(new URL("../app/shared-pet/[id].tsx", import.meta.url), "utf8");
assert.ok(sharedPet.includes("<SharedMedicalIdCard"), "a caregiver sees the Medical ID where the emergency card was");
assert.ok(sharedPet.indexOf("<CareScheduleChecklist") < sharedPet.indexOf("sections?.vet_emergency_contacts ? ("),
  "the recurring-schedule checklist is its own block, not nested inside the emergency section it used to vanish with");

// The home screen's first shortcut. Which shortcuts there are is pinned in tests/homeFeed.test.ts.
const shortcuts = readFileSync(new URL("../lib/home/shortcuts.ts", import.meta.url), "utf8");
const home = readFileSync(new URL("../app/(tabs)/index.tsx", import.meta.url), "utf8");
assert.ok(/route: "\/medical-id"/.test(shortcuts) && home.includes("<HomeShortcuts"), "Medical ID is one tap from the pet's home screen");
console.log("PASS telemetry stays off the shared card, export covers the card, and the entry point is on the home screen");

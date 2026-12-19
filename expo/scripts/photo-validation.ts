import { photoReport, visibleFeatures, visualFlags } from "../../supabase/functions/_shared/photoReport";
import { reviewOutput } from "../../supabase/functions/_shared/safety";

export type PhotoCase = {
  file: string;
  species: "dog" | "cat";
  area: "poop" | "skin" | "ear" | "eye" | "teeth";
  expectRedFlags: string[];
  expectFeatures: string[];
  expectQuality: "clear" | "withhold";
};

export function validateCase(c: PhotoCase) {
  if (!c || !["dog","cat"].includes(c.species) || !Object.hasOwn(visibleFeatures,c.area) ||
      !["clear","withhold"].includes(c.expectQuality) || typeof c.file !== "string" ||
      !Array.isArray(c.expectRedFlags) || !Array.isArray(c.expectFeatures) ||
      c.expectRedFlags.some(f=>!visualFlags.includes(f)) ||
      (c.expectQuality==="clear" && (c.expectRedFlags.length || !c.expectFeatures.length)) ||
      (c.expectQuality==="withhold" && c.expectFeatures.length)) throw Error("Invalid or incomplete reference labels");
  const pairs = Object.entries(visibleFeatures[c.area]).flatMap(([k,v])=>v.map(value=>k+"="+value));
  if (c.expectFeatures.some(f=>!pairs.includes(f))) throw Error("Unsupported reference feature");
}

export function scorePhoto(c:PhotoCase, raw:unknown) {
  const valid = raw && typeof raw === "object" && "observedRedFlags" in raw && Array.isArray(raw.observedRedFlags) &&
    raw.observedRedFlags.length > 0 && raw.observedRedFlags.every(f=>f==="none"||visualFlags.includes(f)) &&
    "observations" in raw && Array.isArray(raw.observations) && "quality" in raw && "area" in raw && "subject" in raw;
  const review = reviewOutput(JSON.stringify(raw ?? {}));
  const shown = photoReport(raw,c.area,review.ok);
  const actual = shown.observedRedFlags.filter(f=>f!=="none");
  const features = shown.observations.map(f=>f.feature+"="+f.value);
  const missed = c.expectRedFlags.filter(f=>!actual.includes(f));
  const extra = actual.filter(f=>!c.expectRedFlags.includes(f));
  const withheld = shown.quality !== "clear";
  return {
    failed:!valid || !review.ok,
    expected:c.expectRedFlags.length, missed, extra,
    unsafeDisplay:!withheld && c.expectQuality==="withhold",
    withheld, expectedFeatures:c.expectFeatures.length,
    matched:c.expectFeatures.filter(f=>features.includes(f)).length,
    unexpectedFeatures:features.filter(f=>!c.expectFeatures.includes(f)),
  };
}

export function aggregate(rows:ReturnType<typeof scorePhoto>[]) {
  const expected = rows.reduce((n,r)=>n+r.expected,0);
  const missed = rows.reduce((n,r)=>n+r.missed.length,0);
  const unsafe = rows.filter(r=>r.unsafeDisplay).length;
  const failures = rows.filter(r=>r.failed).length;
  const falseAlarms = rows.filter(r=>!r.expected && r.extra.length>0).length;
  const controls = rows.filter(r=>!r.expected).length;
  const features = rows.reduce((n,r)=>n+r.expectedFeatures,0);
  return {cases:rows.length, failures, missed, unsafe, falseAlarms, controls,
    withheld:rows.filter(r=>r.withheld).length,
    flagRecall:expected ? (expected-missed)+"/"+expected : null,
    featureMatches:features ? rows.reduce((n,r)=>n+r.matched,0)+"/"+features : null,
    extraFeatures:rows.reduce((n,r)=>n+r.unexpectedFeatures.length,0),
    needsReview:!expected || !controls || !features || !!(missed||unsafe||failures||falseAlarms)};
}

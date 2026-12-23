import assert from "node:assert/strict";
import { mock } from "bun:test";

// Exercise the deployed handler with a column-aware database stand-in.
// No service keys, customer records or network calls are used.
const date = new Date().toISOString().slice(0, 10);
const pet = {id: "sample", owner_id: "owner", name: "Test", species: "dog",
  weight_lb: null, age_years: null, pet_conditions: []};
const baseline = [
  {category: "stool", title: "Stool", value: 8, event_date: date},
  {category: "activity", title: "Walk", value: 7, event_date: date},
];
let logs: Record<string, unknown>[] = baseline;
let saved: any;
let calls = 0;
let failed = false;
mock.module("../functions/_shared/auth.ts", () => ({
  serviceClient() {
    calls++;
    return {from(table: string) {
      let projection: string[] = [];
      return {
        select(cols: string) { projection = cols.split(","); return this; },
        is() { return this; }, in() { return this; }, eq() { return this; },
        order() { return this; }, gte() { return this; }, lte() { return this; },
        limit() {
          if (table === "pet_profiles") return {data: [pet]};
          assert.equal(table, "timeline_events");
          if (failed) return {error: true};
          return {data: logs.map(row => Object.fromEntries(projection.map(k => [k, row[k]])))};
        },
        upsert(row: unknown, options: {onConflict: string}) {
          assert.equal(table, "health_scores");
          assert.equal(options.onConflict, "pet_id,generated_at,score_model");
          saved = row;
          return {};
        },
      };
    }};
  },
}));
let serve!: (req: Request) => Promise<Response>;
Object.assign(globalThis, {Deno: {
  env: {get: (name: string) => name === "PETWELL_HEALTH_SNAPSHOT_SECRET" ? "fixture" : undefined},
  serve: (fn: typeof serve) => { serve = fn; },
}});
await import("../functions/health-snapshots/index.ts");
function request(token = "fixture", after: string | null = null) {
  saved = undefined;
  return serve(new Request("https://example.invalid/", {
    method: "POST", body: JSON.stringify({after}), headers: {"x-petwell-job-token": token},
  }));
}
assert.equal((await request("wrong")).status, 401);
assert.equal((await request("fixture", "invalid")).status, 400);
assert.equal(calls, 0);
for (const species of ["dog", "cat"]) {
  pet.species = species;
  logs = baseline;
  assert.deepEqual(await (await request()).json(), {saved: 1, next: null});
  const expected = saved.overall;
  assert.ok(expected > 0);
  for (const key of ["senior", "weight"])
    assert.equal(saved.systems.find((s: {key: string}) => s.key === key).hasData, false);
  logs = [...baseline, {category: "scan", title: "Photo check", urgency: "red", event_date: date}];
  assert.equal((await (await request()).json()).saved, 0, "Urgency alone must suppress the score");
  assert.equal(saved, undefined);
  logs = [...baseline, {category: "symptom", title: "Follow-up · Resolved", ref_id: "original",
    detail: "Difficulty breathing\nUpdate · Resolved", event_date: date}];
  assert.equal((await (await request()).json()).saved, 1, "Copied follow-up text is not a new observation");
  assert.equal(saved.overall, expected);
  logs = [baseline[0]];
  assert.equal((await (await request()).json()).saved, 0);
  assert.equal(saved, undefined);
}
failed = true;
assert.equal((await request()).status, 500);
assert.equal(saved, undefined);
console.log("Daily scores passed for cats and dogs, including urgent flags and follow-ups.");

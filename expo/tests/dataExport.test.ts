/**
 * Exports when the server is behind the app.
 *
 * An app build can reach a phone before the database change it was written
 * against has been applied. "Export all my data" and "Export pet records" are
 * how someone gets their own records out, and neither may stop working for
 * that reason: a table the server does not have holds nothing of theirs.
 *
 * What must hold:
 *   - only the server's "there is no such table / function" answers are read
 *     that way. A refusal, a dropped connection or a server error still fails
 *     the export, because then there may be rows the file does not have;
 *   - the account export carries on past a table the server does not have, and
 *     says in the file which tables those were;
 *   - a table that answers and then stops answering is a failure, not a gap.
 *
 * And when an export does fail, the person is told which part failed, what
 * that leaves them with, and that they can try again. It is not described as
 * a failed save.
 *
 * supabase/tests/export-tables.sql holds the other half: with every migration
 * applied, every table on the export's list exists. So the only server that
 * lacks one is a server that is behind.
 *
 * Run: bun tests/dataExport.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { URL } from "node:url";

import { collectOwnedRows, exportFailureMessage, isNotOnServer, type PageReader } from "../lib/dataExport";
import { OWNED_TABLES } from "../services/ownedTables";

// ── What counts as "the server does not have this" ──────────────────────────
// The four answers a Supabase project gives for a table or function that is
// not there: two from the API layer's schema cache, two from Postgres itself.
const tableNotFound = { code: "PGRST205", details: null, hint: null, message: "Could not find the table 'public.pet_medical_ids' in the schema cache" };
const functionNotFound = { code: "PGRST202", details: null, hint: null, message: "Could not find the function public.pet_medical_id_link in the schema cache" };
for (const error of [tableNotFound, functionNotFound, { code: "42P01", message: 'relation "public.pet_medical_ids" does not exist' }, { code: "42883", message: "function does not exist" }]) {
  assert.equal(isNotOnServer(error), true, `${error.code} means the server does not have it`);
}
const refused = { code: "42501", message: "permission denied for table pet_medical_ids" };
const others: [string, unknown][] = [
  ["a refusal: the table is there and would not answer", refused],
  ["a rejected sign-in token", { code: "PGRST301", message: "JWT expired" }],
  ["a missing column: the table is there", { code: "PGRST204", message: "Could not find the 'id' column" }],
  ["a stale relationship", { code: "PGRST200", message: "Could not find a relationship" }],
  ["the database being unreachable", { code: "PGRST002", message: "Could not connect with the database" }],
  ["a dropped connection", { message: "TypeError: Failed to fetch", details: "", hint: "", code: "" }],
  ["a thrown error", new Error("PGRST205")],
  ["a bare code that is not an error", "PGRST205"],
  ["nothing", null],
  ["nothing at all", undefined],
];
for (const [what, error] of others) assert.equal(isNotOnServer(error), false, `${what} is not "the server does not have it"`);
console.log("PASS only the server's four no-such-table and no-such-function answers are read as the server being behind");

// ── The account export, table by table ──────────────────────────────────────
type Answer = { data: unknown[] | null; error: unknown };
function server(tables: Record<string, unknown[] | { failAt: number; error: unknown }>) {
  const asked: [string, number, number][] = [];
  const read: PageReader<string> = async (table, from, to) => {
    asked.push([table, from, to]);
    const held = tables[table];
    if (held === undefined) return { data: null, error: tableNotFound } satisfies Answer;
    if (!Array.isArray(held)) {
      if (from >= held.failAt) return { data: null, error: held.error };
      return { data: Array.from({ length: to - from + 1 }, (_, i) => ({ id: from + i })), error: null };
    }
    return { data: held.slice(from, to + 1), error: null };
  };
  return { read, asked };
}
const rows = (n: number, table: string) => Array.from({ length: n }, (_, i) => ({ id: `${table}-${String(i).padStart(5, "0")}` }));

{
  // Every row of every table, in pages, in order.
  const { read, asked } = server({ big: rows(1200, "big"), none: [], exact: rows(500, "exact") });
  const out = await collectOwnedRows(["big", "none", "exact"], read);
  assert.deepEqual(out.notOnServer, []);
  assert.deepEqual(Object.keys(out.tables), ["big", "none", "exact"]);
  assert.equal(out.tables.big?.length, 1200);
  assert.deepEqual(out.tables.big, rows(1200, "big"), "pages are joined in order with nothing dropped or repeated");
  assert.deepEqual(out.tables.none, []);
  assert.equal(out.tables.exact?.length, 500);
  assert.deepEqual(asked, [
    ["big", 0, 499], ["big", 500, 999], ["big", 1000, 1499],
    ["none", 0, 499],
    // A full page does not prove there is no more, so one more is asked for.
    ["exact", 0, 499], ["exact", 500, 999],
  ]);
}

{
  // A server without the Medical ID table: everything else is exported, and the file can say what was not there.
  const held: Record<string, unknown[]> = {};
  for (const table of OWNED_TABLES) if (table !== "pet_medical_ids") held[table] = rows(table === "timeline_events" ? 700 : 2, table);
  const { read, asked } = server(held);
  const out = await collectOwnedRows(OWNED_TABLES, read);
  assert.deepEqual(out.notOnServer, ["pet_medical_ids"]);
  assert.ok(!("pet_medical_ids" in out.tables), "a table the server does not have is not written as an empty one");
  assert.deepEqual(Object.keys(out.tables), OWNED_TABLES.filter(table => table !== "pet_medical_ids"), "every other table is exported, in the list's order");
  assert.equal(out.tables.timeline_events?.length, 700);
  assert.equal(out.tables.pet_profiles?.length, 2);
  assert.equal(asked.filter(([table]) => table === "pet_medical_ids").length, 1, "the missing table is asked for once");
}

{
  // Several missing at once, as on a server several migrations behind.
  const { read } = server({ pet_profiles: rows(1, "pet_profiles") });
  const out = await collectOwnedRows(["pet_profiles", "care_schedules", "pet_medical_ids"], read);
  assert.deepEqual(out.notOnServer, ["care_schedules", "pet_medical_ids"]);
  assert.deepEqual(Object.keys(out.tables), ["pet_profiles"]);
}

// Anything else stops the export. A file that left rows out would be taken for the whole record.
for (const [what, error] of [["a refusal", refused], ["a server error", { code: "PGRST002", message: "Could not connect with the database" }], ["a dropped connection", { message: "Failed to fetch", code: "" }]] as const) {
  const { read } = server({ a: rows(3, "a"), b: { failAt: 0, error }, c: rows(3, "c") });
  await assert.rejects(collectOwnedRows(["a", "b", "c"], read), (thrown: unknown) => thrown === error, `${what} on one table fails the whole export`);
}
{
  // A table that answered and then says it does not exist had rows a moment ago.
  const { read } = server({ a: { failAt: 500, error: tableNotFound } });
  await assert.rejects(collectOwnedRows(["a"], read), (thrown: unknown) => thrown === tableNotFound, "a table that disappears part-way is a failure, not a gap");
}
console.log("PASS the account export carries on past a table the server does not have, names it, and still fails on anything else");

// ── The two exports use it ──────────────────────────────────────────────────
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const privacy = read("../services/privacyService.ts");
assert.ok(/collectOwnedRows\(OWNED_TABLES,/.test(privacy), "'Export all my data' reads its tables through the collector");
assert.ok(/notOnServer/.test(privacy) && /out\.notOnServer\s*=/.test(privacy), "and writes into the file which tables the server did not have");
assert.ok(!/if \(error\) throw error;\s*entries\.push/.test(privacy), "the old loop, which stopped at the first table it could not read, is gone");

const petExport = read("../services/petExportService.ts");
assert.ok(/if \(medicalId\.error && !isNotOnServer\(medicalId\.error\)\) throw medicalId\.error;/.test(petExport),
  "'Export pet records' still fails when the Medical ID could not be read, unless the server does not have it");
assert.ok(/if \(shareLink\.error && !isNotOnServer\(shareLink\.error\)\) throw shareLink\.error;/.test(petExport),
  "and the same for the share link");
assert.ok(/const \{ data, error \} = await supabase\.rpc\("export_pet_data"[^\n]*\n\s*if \(error\) throw error;/.test(petExport),
  "the pet's own records are not optional: without them there is no export");
console.log("PASS both exports treat a server without the Medical ID as holding none, and nothing else as that");

// ── When an export does fail ────────────────────────────────────────────────
// Two things can go wrong, and they leave the person in different places: the
// records never arrived, or they arrived and the file could not be made.
assert.equal(exportFailureMessage("Miso’s records", "read"),
  "Couldn’t load Miso’s records from Petwell, so nothing was exported. Check your connection and try again.");
assert.equal(exportFailureMessage("Miso’s records", "file"),
  "Miso’s records loaded, but the JSON file couldn’t be saved on this device. Try again.");
assert.equal(exportFailureMessage("Miso’s records", "file", "PDF"),
  "Miso’s records loaded, but the PDF couldn’t be created on this device. Try again.");
assert.equal(exportFailureMessage("your data", "read"),
  "Couldn’t load your data from Petwell, so nothing was exported. Check your connection and try again.");
assert.equal(exportFailureMessage("your data", "file"),
  "Your data loaded, but the JSON file couldn’t be saved on this device. Try again.");
for (const stage of ["read", "file"] as const) for (const file of ["JSON file", "PDF"] as const) {
  const message = exportFailureMessage("Scout’s records", stage, file);
  assert.ok(/try again\.$/i.test(message), `ends by saying it can be tried again: ${message}`);
  assert.ok(!/couldn’t save\b|your entry|still here/i.test(message), `an export is not a save, and there is no entry: ${message}`);
  assert.ok(!/[!?]/.test(message), message);
}

// The pet export screen had borrowed the message of a form that failed to save.
const exportPet = read("../app/export-pet.tsx");
assert.ok(!/useSaveAction|SaveStatus/.test(exportPet), "the pet export no longer reports itself as a failed save");
assert.ok(/exportFailureMessage\(/.test(exportPet), "it says which part of the export failed");
assert.ok(/label="Try again"/.test(exportPet) && /accessibilityRole="alert"/.test(exportPet), "and offers to try again, in a message a screen reader announces");

// In Settings the result was drawn at the foot of a long screen, out of sight of the button.
const settings = read("../app/settings.tsx");
assert.ok(/exportFailureMessage\("your data"/.test(settings), "'Export all my data' says which part failed");
const rowAt = settings.indexOf('label="Export all my data"');
const noteAt = settings.indexOf("{exportNote ?");
const nextRowAt = settings.indexOf('label="Export this pet’s records"');
assert.ok(rowAt > 0 && noteAt > rowAt && noteAt < nextRowAt, "and says it directly under the button that was pressed");
assert.ok(!/Couldn't export right now/.test(settings), "the old message, which named nothing, is gone");
console.log("PASS a failed export says which part failed and offers to try again, beside the button that started it");


/**
 * Reading someone's own records out, on a server that may be behind the app.
 *
 * An app build can reach a phone before the database change it was written
 * against has been applied. The server then answers that a table or a function
 * the app asks for does not exist. For an export that answer has one meaning:
 * this server holds nothing of the person's there, because there is no "there".
 * So the export carries on, and says in the file what the server did not have.
 *
 * It is the only answer read that way. A refusal, a dropped connection or a
 * server error means there may be rows the app could not get, and a file that
 * left them out would be taken for the whole record. Those still fail the
 * export.
 *
 * That reading leans on one fact, which supabase/tests/export-tables.sql
 * checks on every push: with every migration applied, every table the export
 * names exists. A table can only be missing because the server is behind.
 *
 * Pure, so it can be tested without a backend.
 */

/**
 * The server's answers for "no such table" and "no such function": the API
 * layer's (it looks them up in its schema cache) and Postgres's own.
 */
const NOT_ON_SERVER: readonly string[] = [
  "PGRST205", // the table in the request is not found
  "PGRST202", // the function in the request is not found
  "42P01", // undefined_table
  "42883", // undefined_function
];

/** True only for the server saying that what was asked for does not exist there. */
export function isNotOnServer(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" && NOT_ON_SERVER.includes(code);
}

/** Reads rows `from` to `to`, inclusive, of one table in a fixed order. */
export type PageReader<T extends string> = (table: T, from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>;

export interface OwnedRows<T extends string> {
  /** Every row the reader returned, by table, for the tables the server has. */
  tables: Partial<Record<T, unknown[]>>;
  /** Tables the server answered it does not have, in the order asked. */
  notOnServer: T[];
}

/** What the export file says beside the tables the server did not have. */
export const NOT_ON_SERVER_MEANING =
  "The Petwell server answered that it does not have these tables, so this file has nothing from them. " +
  "They belong to features the server has not been updated for yet.";

/**
 * Every row of every table, a page at a time. A table the server does not have
 * is noted and passed over. Anything else that goes wrong is thrown.
 */
export async function collectOwnedRows<T extends string>(tables: readonly T[], readPage: PageReader<T>, pageSize = 500): Promise<OwnedRows<T>> {
  const out: OwnedRows<T> = { tables: {}, notOnServer: [] };
  for (const table of tables) {
    const entries: unknown[] = [];
    let onServer = true;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await readPage(table, offset, offset + pageSize - 1);
      if (error) {
        // Only on the first page. A table that answered and then says it does
        // not exist had rows a moment ago, and this file would not have them.
        if (offset === 0 && isNotOnServer(error)) {
          onServer = false;
          break;
        }
        throw error;
      }
      const rows = data ?? [];
      entries.push(...rows);
      if (rows.length < pageSize) break;
    }
    if (onServer) out.tables[table] = entries;
    else out.notOnServer.push(table);
  }
  return out;
}

/** Where an export stopped: getting the records from the server, or making the file on the device. */
export type ExportStage = "read" | "file";

/**
 * What to tell someone whose export did not finish: which part failed, what
 * that leaves them with, and that it can be tried again. `what` names the
 * records, as in "Miso’s records" or "your data".
 */
export function exportFailureMessage(what: string, stage: ExportStage, file: "JSON file" | "PDF" = "JSON file"): string {
  if (stage === "read") return `Couldn’t load ${what} from Petwell, so nothing was exported. Check your connection and try again.`;
  const subject = what.charAt(0).toUpperCase() + what.slice(1);
  return `${subject} loaded, but the ${file} couldn’t be ${file === "PDF" ? "created" : "saved"} on this device. Try again.`;
}

/**
 * What a creator code looks like. Shared by the app and the payment webhook,
 * so a code typed on a phone and a code read off a purchase are held to the
 * same rule as the database (private.creator_code_canonical and the check on
 * creator_partners.code).
 *
 * Pure, with no imports, so the app can use it as it is.
 */

/**
 * A code as it is stored, whatever was typed: "sample", " SAMPLE " and "s-a-m-p-l-e" are
 * all SAMPLE. Anything that is not a plain letter or digit is dropped before the
 * capitals are made, so "ß" does not turn into "SS".
 */
export function canonicalCreatorCode(typed: unknown): string {
  if (typeof typed !== "string") return "";
  return typed.slice(0, 200).replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

/** Whether a canonical code could be a code at all: three to twenty capitals or digits. */
export function isCreatorCodeShape(code: string): boolean {
  return /^[A-Z0-9]{3,20}$/.test(code);
}

/** The name under which the code is attached to a purchase account at RevenueCat. */
export const CREATOR_CODE_ATTRIBUTE = "creator_code";

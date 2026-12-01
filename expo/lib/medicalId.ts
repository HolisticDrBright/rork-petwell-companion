import { qrSvg } from "@/lib/qr";

/**
 * Pet Medical ID — the emergency card.
 *
 * The card itself is built by the database (private.pet_medical_id_card), so
 * the owner's screen, a caregiver's screen and the signed-out share link all
 * show the same thing. This module is everything on the app's side of that:
 * checking a card payload before trusting it, turning the edit form into the
 * fields the database accepts, and laying the card out for print.
 *
 * It imports nothing that touches the network, so all of it is unit-tested.
 */

export type MedicalIdSpecies = "cat" | "dog";

export interface MedicalIdContact {
  name?: string;
  phone?: string;
  address?: string;
  relation?: string;
}

export interface MedicalIdMedication {
  name: string;
  amount: string | null;
  instructions: string | null;
  /** An RRULE for a scheduled medication; the owner's own words for one listed on the profile. */
  schedule: string | null;
  /** Local clock time (HH:MM) of a scheduled dose. */
  time: string | null;
  source: "schedule" | "profile";
}

export interface MedicalIdCard {
  version: 1;
  generated_at: string;
  pet: { name: string; species: MedicalIdSpecies; breed: string; age_years: number; sex: "male" | "female" | null; weight_lb: number };
  blood_type: string | null;
  microchip_number: string | null;
  primary_vet: MedicalIdContact;
  emergency_vet: MedicalIdContact;
  owner_contacts: MedicalIdContact[];
  notes: string | null;
  updated_at: string | null;
  chronic_conditions: { label: string; detail: string | null }[];
  allergies: { label: string; detail: string | null; severity: string | null }[];
  /** False when the reader is a caregiver the owner has not shared medication details with. */
  medications_shared: boolean;
  current_meds: MedicalIdMedication[];
  recent_vaccines: { name: string; date: string | null; detail: string | null }[];
  /**
   * True only for the pet's owner, signed in. Decides whether the screen offers
   * edit, share and print; the database refuses those to anyone else regardless.
   * Absent on a card opened through a share link.
   */
  can_edit?: boolean;
}

/**
 * Wording for a list with nothing in it. An emergency card is read by people
 * deciding what to do to an animal, so "nothing recorded in Petwell" must never
 * read as "this pet takes nothing" or "this pet is vaccinated". Each line says
 * where the absence is, not what it means.
 */
export const MEDICAL_ID_EMPTY = {
  meds: "No medications recorded in Petwell",
  medsWithheld: "Medications are not shared with you. Ask the owner.",
  vaccines: "No vaccine records in Petwell",
  conditions: "No conditions recorded in Petwell",
  allergies: "No allergies recorded in Petwell",
  field: "Not recorded",
  contacts: "No contacts added",
} as const;

/**
 * Suggested blood types. Free text is always allowed: these are the groups a
 * clinic is most likely to have written down, not a complete list.
 */
export const BLOOD_TYPE_OPTIONS: Record<MedicalIdSpecies, readonly string[]> = {
  dog: ["DEA 1 negative", "DEA 1 positive", "Not tested"],
  cat: ["Type A", "Type B", "Type AB", "Not tested"],
};

/** The same limits the database enforces, so the form can say so before a round trip. */
export const MEDICAL_ID_LIMITS = { bloodType: 40, microchip: 40, notes: 600, contacts: 4, name: 120, phone: 40, address: 240, relation: 60 } as const;

// ── Validation of what comes back ───────────────────────────────────────────

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
const textOrNull = (value: unknown) => value === null || typeof value === "string";

function isContact(value: unknown): value is MedicalIdContact {
  return isObject(value) && Object.entries(value).every(([key, field]) =>
    ["name", "phone", "address", "relation"].includes(key) && typeof field === "string");
}
function rows<T>(value: unknown, valid: (row: Record<string, unknown>) => boolean): value is T[] {
  return Array.isArray(value) && value.every(row => isObject(row) && valid(row));
}

/** True only for a payload this version of the app knows how to show. */
export function isMedicalIdCard(value: unknown): value is MedicalIdCard {
  if (!isObject(value) || value.version !== 1 || typeof value.generated_at !== "string" || !isObject(value.pet)) return false;
  const pet = value.pet;
  return typeof pet.name === "string" && (pet.species === "cat" || pet.species === "dog") &&
    typeof pet.breed === "string" && Number.isFinite(pet.age_years) && Number.isFinite(pet.weight_lb) &&
    (pet.sex === null || pet.sex === "male" || pet.sex === "female") &&
    textOrNull(value.blood_type) && textOrNull(value.microchip_number) && textOrNull(value.notes) && textOrNull(value.updated_at) &&
    isContact(value.primary_vet) && isContact(value.emergency_vet) &&
    Array.isArray(value.owner_contacts) && value.owner_contacts.every(isContact) &&
    typeof value.medications_shared === "boolean" &&
    (value.can_edit === undefined || typeof value.can_edit === "boolean") &&
    rows(value.chronic_conditions, row => typeof row.label === "string" && textOrNull(row.detail)) &&
    rows(value.allergies, row => typeof row.label === "string" && textOrNull(row.detail) && textOrNull(row.severity)) &&
    rows(value.current_meds, row => typeof row.name === "string" && textOrNull(row.amount) && textOrNull(row.instructions) &&
      textOrNull(row.schedule) && textOrNull(row.time) && (row.source === "schedule" || row.source === "profile")) &&
    rows(value.recent_vaccines, row => typeof row.name === "string" && textOrNull(row.date) && textOrNull(row.detail));
}

// ── The edit form ───────────────────────────────────────────────────────────

export interface MedicalIdDraft {
  blood_type: string;
  microchip_number: string;
  primary_vet: { name: string; phone: string; address: string };
  emergency_vet: { name: string; phone: string; address: string };
  owner_contacts: { name: string; phone: string; relation: string }[];
  notes: string;
}

export function draftFromCard(card: MedicalIdCard): MedicalIdDraft {
  const vet = (contact: MedicalIdContact) => ({ name: contact.name ?? "", phone: contact.phone ?? "", address: contact.address ?? "" });
  return {
    blood_type: card.blood_type ?? "",
    microchip_number: card.microchip_number ?? "",
    primary_vet: vet(card.primary_vet),
    emergency_vet: vet(card.emergency_vet),
    owner_contacts: card.owner_contacts.map(contact => ({ name: contact.name ?? "", phone: contact.phone ?? "", relation: contact.relation ?? "" })),
    notes: card.notes ?? "",
  };
}

export type MedicalIdFields = {
  blood_type: string;
  microchip_number: string;
  primary_vet: Record<string, string>;
  emergency_vet: Record<string, string>;
  owner_contacts: Record<string, string>[];
  notes: string;
};

/**
 * The form as the database wants it: trimmed, blank rows dropped. Returns the
 * reason instead when something would be refused, so the owner sees it next to
 * the form rather than as a failed save.
 */
export function cleanMedicalIdDraft(draft: MedicalIdDraft): { ok: true; fields: MedicalIdFields } | { ok: false; error: string } {
  const L = MEDICAL_ID_LIMITS;
  const fail = (error: string) => ({ ok: false as const, error });
  const compact = (source: Record<string, string>, limits: Record<string, number>, label: string): Record<string, string> | string => {
    const result: Record<string, string> = {};
    for (const [key, raw] of Object.entries(source)) {
      const value = raw.trim();
      if (!value) continue;
      if (value.length > limits[key]) return `${label} ${key} is too long (${limits[key]} characters at most).`;
      result[key] = value;
    }
    return result;
  };

  const blood = draft.blood_type.trim();
  if (blood.length > L.bloodType) return fail(`Blood type is too long (${L.bloodType} characters at most).`);
  const chip = draft.microchip_number.trim();
  if (chip.length > L.microchip) return fail(`Microchip number is too long (${L.microchip} characters at most).`);
  const notes = draft.notes.trim();
  if (notes.length > L.notes) return fail(`Notes are too long (${L.notes} characters at most).`);

  const vetLimits = { name: L.name, phone: L.phone, address: L.address };
  const primary = compact(draft.primary_vet, vetLimits, "Primary vet");
  if (typeof primary === "string") return fail(primary);
  const emergency = compact(draft.emergency_vet, vetLimits, "Emergency vet");
  if (typeof emergency === "string") return fail(emergency);

  const contacts: Record<string, string>[] = [];
  for (const row of draft.owner_contacts) {
    const contact = compact(row, { name: L.name, phone: L.phone, relation: L.relation }, "Contact");
    if (typeof contact === "string") return fail(contact);
    if (Object.keys(contact).length === 0) continue;
    if (!contact.name && !contact.phone) return fail("Each contact needs a name or a phone number.");
    contacts.push(contact);
  }
  if (contacts.length > L.contacts) return fail(`List up to ${L.contacts} contacts.`);

  return { ok: true, fields: { blood_type: blood, microchip_number: chip, primary_vet: primary, emergency_vet: emergency, owner_contacts: contacts, notes } };
}

// ── Wording ─────────────────────────────────────────────────────────────────

function recurrence(rule: string, time: string | null): string | null {
  const match = /^FREQ=(HOURLY|DAILY|WEEKLY|MONTHLY)(?:;INTERVAL=(\d+))?(;COUNT=1)?$/.exec(rule);
  if (!match) return null;
  if (match[3]) return "One time";
  const every = Number(match[2] ?? 1);
  switch (match[1]) {
    case "HOURLY": return `${every === 1 ? "Every hour" : `Every ${every} hours`}${time ? ` from ${time}` : ""}`;
    case "DAILY": return `${every === 1 ? "Daily" : `Every ${every} days`}${time ? ` at ${time}` : ""}`;
    case "WEEKLY": return every === 1 ? "Weekly" : `Every ${every} weeks`;
    default: return every === 1 ? "Monthly" : `Every ${every} months`;
  }
}

/** One medication as a person would say it: name, amount, how often, any instruction. */
export function medicationLine(med: MedicalIdMedication): string {
  const when = med.schedule ? recurrence(med.schedule, med.time) ?? med.schedule : null;
  return [med.name, med.amount, when, med.instructions].filter((part): part is string => !!part && part.trim() !== "").join(" · ");
}

export function petSummaryLine(pet: MedicalIdCard["pet"]): string {
  const species = pet.species === "cat" ? "Cat" : "Dog";
  const age = pet.age_years > 0 ? `${Number(pet.age_years)} yr` : null;
  const weight = pet.weight_lb > 0 ? `${Number(pet.weight_lb)} lb` : null;
  const sex = pet.sex ? pet.sex[0].toUpperCase() + pet.sex.slice(1) : null;
  return [species, pet.breed, sex, age, weight].filter((part): part is string => !!part).join(" · ");
}

export function contactLine(contact: MedicalIdContact): string {
  return [contact.name, contact.relation, contact.phone, contact.address].filter((part): part is string => !!part).join(" · ");
}

// ── The share link ──────────────────────────────────────────────────────────

/**
 * What a data export says about the share link: that one is on, and since
 * when. Never the link itself. An export file gets emailed and uploaded, and a
 * working link to the pet's emergency card should not travel inside it.
 */
export function shareLinkForExport(link: unknown): { created_at: string; expires_at: string | null }[] {
  if (!isObject(link) || typeof link.created_at !== "string") return [];
  return [{ created_at: link.created_at, expires_at: typeof link.expires_at === "string" ? link.expires_at : null }];
}

/**
 * The signed-out address of a card. The token goes in the fragment, which
 * browsers do not send to servers, so it stays out of access logs and referrers.
 */
export function medicalIdShareUrl(viewer: URL | null, token: string): string | null {
  if (!viewer || !/^[a-f0-9]{64}$/.test(token)) return null;
  const route = new URL("medical-id-share", viewer.href.endsWith("/") ? viewer : new URL(viewer.href + "/"));
  route.hash = token;
  return route.href;
}

// ── Print ───────────────────────────────────────────────────────────────────

function h(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Nov 30, 2026" — spelled out so it cannot be misread as day/month or month/day. */
export function printedDate(date: Date): string {
  return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

/** "3:42 PM" in the reader's own locale: when the card on screen was last read from Petwell. */
export function clockTime(date: Date): string {
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/**
 * True when Petwell refused to show the card, as opposed to not being
 * reachable. The difference decides whether a card already on screen stays
 * there: a dropped connection keeps it, withdrawn access does not.
 */
export function isAccessRefusal(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "42501";
}

const clip = (text: string, max: number) => (text.length > max ? text.slice(0, max - 1).trimEnd() + "…" : text);

/**
 * How many entries of each list the printed card shows. The two faces are a
 * fixed size and every entry gets exactly one line, so these numbers are a
 * budget, not a preference. The budget is checked by drawing the fullest card a
 * pet can have (e2e: "the wallet card fits its two faces"): raise a number here
 * and that test says whether there was room.
 */
export const WALLET_CARD_LINES = { contacts: 4, conditions: 2, allergies: 2, medications: 3, vaccines: 2 } as const;

export interface WalletCardOptions {
  /** The share link to print as a code, or null when sharing is off. */
  shareUrl: string | null;
  generatedAt: Date;
  /**
   * CSS pixels per printed inch. 96 wherever CSS lengths are honest on paper: a
   * browser, and Android's print service. 72 on an iPhone, whose PDF renderer
   * lays a page out one CSS pixel to the point, so that a "3.375in" card comes
   * out 4.5 inches wide and its second face runs off the sheet. Every length
   * below is written against this number so the card is the same size either way.
   */
  unitsPerInch?: 72 | 96;
}

/**
 * The printable wallet card: two faces, each the size of a payment card
 * (3.375 × 2.125 in), side by side on one page, to be cut out and folded.
 *
 * The front is who to call: contacts and vets, each with its number set apart
 * so a long name can never push it off the line. The back is what a vet needs:
 * medications across the full width, then conditions, allergies and vaccines
 * beside the code.
 *
 * Everything on it comes from the `card` passed in, so a reprint shows the pet
 * as it is at that moment, and says when that moment was. A list too long for
 * the card says how many of its entries are shown and where the rest are, so a
 * short list is never mistaken for the whole list.
 */
export function walletCardHtml(card: MedicalIdCard, options: WalletCardOptions): string {
  const { pet } = card;
  const hasCode = !!options.shareUrl;
  const printed = printedDate(options.generatedAt);
  const L = WALLET_CARD_LINES;
  // One rem is a tenth of a printed inch, whatever the renderer thinks an inch is.
  const perInch = options.unitsPerInch ?? 96;
  const inch = (n: number) => `${+(n * 10).toFixed(3)}rem`;
  const pt = (n: number) => `${+(n / 7.2).toFixed(3)}rem`;

  const field = (label: string, value: string | null) =>
    `<div class="row line"><span class="k">${h(label)}</span> ${value ? h(clip(value, 120)) : `<span class="none">${MEDICAL_ID_EMPTY.field}</span>`}</div>`;
  const list = (label: string, items: string[], empty: string, max: number) => {
    const cut = items.length > max ? ` <span class="cut">(${max} of ${items.length}, ${hasCode ? "scan for all" : "see the app"})</span>` : "";
    return `<div class="row"><div class="line"><span class="k">${h(label)}</span>${cut}</div>${
      items.length ? items.slice(0, max).map(item => `<div class="line item">${h(clip(item, 120))}</div>`).join("") : `<div class="item none">${h(empty)}</div>`}</div>`;
  };
  // A name that is cut short, then the number, which never is.
  const reach = (lead: string, contact: MedicalIdContact, text: string) =>
    `<div class="reach"><span class="line">${lead}${h(clip(text, 120))}</span>${contact.phone ? ` <span class="tel">${h(contact.phone)}</span>` : ""}</div>`;

  const contacts = card.owner_contacts.filter(contact => contactLine(contact) !== "").slice(0, L.contacts);
  const vets = ([["Vet", card.primary_vet], ["Emergency vet", card.emergency_vet]] as const).filter(([, vet]) => contactLine(vet) !== "");
  const medications = card.medications_shared
    ? list("Medications", card.current_meds.map(medicationLine), MEDICAL_ID_EMPTY.meds, L.medications)
    : `<div class="row"><div class="line"><span class="k">Medications</span></div><div class="item none">${h(MEDICAL_ID_EMPTY.medsWithheld)}</div></div>`;
  const code = options.shareUrl
    ? `<div class="code">${qrSvg(options.shareUrl)}<div class="scan">Scan for the current card</div></div>`
    : `<div class="code nocode">Sharing is off, so this card has no code. Turn on the share link in Petwell to print one.</div>`;

  return `<!doctype html><html><head><meta charset="utf-8"><title>${h(pet.name)} — Pet Medical ID</title><style>
    @page{margin:0}*{box-sizing:border-box}
    html{font-size:${perInch / 10}px;-webkit-text-size-adjust:100%;text-size-adjust:100%}
    body{font:${pt(7)}/1.22 -apple-system,"Helvetica Neue",Arial,sans-serif;color:#111;margin:${inch(0.4)}}
    .sheet{display:flex}
    .face{width:${inch(3.375)};height:${inch(2.125)};border:${pt(0.6)} dashed #777;padding:${inch(0.09)} ${inch(0.11)};overflow:hidden}
    .face+.face{border-left:${pt(0.6)} dotted #777}
    .line{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .tag{font-size:${pt(5.6)};letter-spacing:.09em;text-transform:uppercase;font-weight:700;color:#a3231a}
    h1{font-size:${pt(11)};line-height:1.1;margin:${pt(1)} 0 0}
    .who{color:#333;margin-bottom:${pt(2)}}
    .row{margin-top:${pt(2)}}.k{font-weight:700}.item{padding-left:${pt(5)}}
    .cut{color:#333}.none{color:#555;font-style:italic}
    .reach{display:flex;gap:${pt(4)};white-space:nowrap}.reach>.line{flex:0 1 auto;min-width:0}.tel{flex:none;font-weight:700}
    .cols{display:flex;gap:${inch(0.08)}}.text{flex:1;min-width:0}
    .code{width:${inch(0.98)};flex:none;text-align:center;margin-top:${pt(3)}}.code svg{width:${inch(0.98)};height:${inch(0.98)};display:block}
    .scan{font-size:${pt(5.4)};color:#333;margin-top:${pt(1)}}.nocode{font-size:${pt(5.6)};color:#555;font-style:italic;text-align:left}
    .foot{font-size:${pt(5.4)};color:#444;margin-top:${pt(3)}}
    .help{font-size:${pt(9)};line-height:1.4;color:#333;max-width:${inch(6.75)};margin-top:${inch(0.25)}}
    </style></head><body>
    <div class="sheet">
      <div class="face">
        <div class="tag">Pet Medical ID</div>
        <h1 class="line">${h(clip(pet.name, 60))}</h1>
        <div class="who line">${h(petSummaryLine(pet))}</div>
        ${field("Blood type", card.blood_type)}
        ${field("Microchip", card.microchip_number)}
        <div class="row"><div class="line"><span class="k">Contacts</span></div>${
          contacts.length
            ? contacts.map(contact => `<div class="item">${reach("", contact, [contact.name, contact.relation].filter(Boolean).join(" · "))}</div>`).join("")
            : `<div class="item none">${MEDICAL_ID_EMPTY.contacts}</div>`}</div>
        ${vets.map(([label, vet]) => `<div class="row">${reach(`<span class="k">${label}</span> `, vet, vet.name ?? "")}</div>`).join("")}
        ${card.notes ? field("Note", card.notes) : ""}
      </div>
      <div class="face">
        ${medications}
        <div class="cols">
          <div class="text">
            ${list("Conditions", card.chronic_conditions.map(c => c.detail ? `${c.label} — ${c.detail}` : c.label), MEDICAL_ID_EMPTY.conditions, L.conditions)}
            ${list("Allergies", card.allergies.map(a => a.severity ? `${a.label} (${a.severity})` : a.label), MEDICAL_ID_EMPTY.allergies, L.allergies)}
            ${list("Vaccines", card.recent_vaccines.map(v => [v.name, v.date].filter(Boolean).join(" · ")), MEDICAL_ID_EMPTY.vaccines, L.vaccines)}
          </div>
          ${code}
        </div>
        <div class="foot line">From Petwell records on ${h(printed)}. Not veterinary advice.</div>
      </div>
    </div>
    <p class="help">Cut along the dashed line and fold on the dotted line. This card shows what was recorded in Petwell on ${h(printed)}.${
      hasCode ? " The code opens the card as it is now, so it stays current after this print goes out of date. Anyone who scans it can read the card." : ""}</p>
    </body></html>`;
}

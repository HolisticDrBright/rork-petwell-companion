import { readFile } from "node:fs/promises";

import { expect, test, type BrowserContext, type Locator, type Page, type Route } from "@playwright/test";
import jsQR from "jsqr";

import { WALLET_CARD_LINES, medicalIdShareUrl, walletCardHtml, type MedicalIdCard } from "../../lib/medicalId";

/**
 * Medical ID in the production web build, against a stand-in for the backend.
 *
 * The stand-in keeps the state the real functions keep (the stored fields, the
 * live medication list, one share link) and answers the way they answer,
 * including who is allowed to ask: the owner's calls must carry the owner's
 * session, a share link must open with no session at all. What the database
 * itself decides is proven against real Postgres in
 * supabase/tests/medical-id.sql. This file proves the screens do the right
 * thing with each answer, for a cat and for a dog.
 */

const API = "https://petwell-test.supabase.co";
/** EXPO_PUBLIC_PETWELL_SHARE_WEB_URL in the e2e:build:production script. */
const SHARE_HOST = "https://share.petwell-test.invalid";
const ANON_KEY = "test-publishable-key";
const PET_ID = "f0000000-0000-4000-8000-000000000002";

const PEOPLE = {
  owner: { id: "f0000000-0000-4000-8000-000000000001", email: "owner@example.invalid", session: "owner-session", refresh: "owner-refresh" },
  sitter: { id: "f0000000-0000-4000-8000-000000000009", email: "sitter@example.invalid", session: "sitter-session", refresh: "sitter-refresh" },
} as const;
type Person = keyof typeof PEOPLE;

interface Med { name: string; amount: string | null; instructions: string | null; schedule: string | null; time: string | null; source: "schedule" | "profile" }

const SUPPLEMENT: Med = { name: "Joint supplement", amount: null, instructions: null, schedule: "With breakfast", time: null, source: "profile" };
const SUPPLEMENT_LINE = "Joint supplement · With breakfast";

const PETS = {
  cat: {
    name: "Miso", breed: "Domestic shorthair", weight: 9, condition: "Hyperthyroidism", blood: "Type A", otherSpeciesBlood: "DEA 1 negative",
    scheduled: { name: "Methimazole", amount: "1 tablet", instructions: null, schedule: "FREQ=HOURLY;INTERVAL=12", time: "07:30", source: "schedule" } as Med,
    scheduledLine: "Methimazole · 1 tablet · Every 12 hours from 07:30",
    rescheduled: { name: "Methimazole", amount: "1 tablet", instructions: "With food", schedule: "FREQ=DAILY", time: "08:00", source: "schedule" } as Med,
    rescheduledLine: "Methimazole · 1 tablet · Daily at 08:00 · With food",
  },
  dog: {
    name: "Scout", breed: "Beagle", weight: 24, condition: "Arthritis", blood: "DEA 1 negative", otherSpeciesBlood: "Type A",
    scheduled: { name: "Carprofen", amount: "1 tablet", instructions: "With food", schedule: "FREQ=DAILY", time: "08:00", source: "schedule" } as Med,
    scheduledLine: "Carprofen · 1 tablet · Daily at 08:00 · With food",
    rescheduled: { name: "Carprofen", amount: "1 tablet", instructions: null, schedule: "FREQ=HOURLY;INTERVAL=12", time: "07:00", source: "schedule" } as Med,
    rescheduledLine: "Carprofen · 1 tablet · Every 12 hours from 07:00",
  },
} as const;
type Species = keyof typeof PETS;

const DEFAULT_SECTIONS = {
  care_protocol: true, feeding_plan: true, medication_details: true, vet_emergency_contacts: true,
  medical_history: false, symptom_photos: false, wearable_vitals: false, activity_history: false,
};

function standIn(species: Species) {
  const pet = PETS[species];
  const state = {
    stored: {
      blood_type: null as string | null, microchip_number: null as string | null,
      primary_vet: {} as Record<string, string>, emergency_vet: {} as Record<string, string>,
      owner_contacts: [] as Record<string, string>[], notes: null as string | null, updated_at: null as string | null,
    },
    /** What the medication schedules and the profile say right now. */
    meds: [pet.scheduled] as Med[],
    conditions: [{ label: pet.condition as string, detail: null as string | null }],
    allergies: [] as { label: string; detail: string | null; severity: string | null }[],
    vaccines: [{ name: "Rabies", date: "2026-03-01" as string | null, detail: null as string | null }],
    link: null as { id: string; token: string; created_at: string; expires_at: null } | null,
    linksMade: 0,
    sitterSections: { ...DEFAULT_SECTIONS },
    /** False: the card function is unreachable, as on a dropped connection. */
    cardReachable: true,
    /** False: the share-link lookup is unreachable. */
    sharedReachable: true,
    /** False: a backend that does not have the Medical ID yet. Its table and its functions do not exist there. */
    released: true,
    /** True: the Medical ID table is there and refuses to be read. */
    tableRefuses: false,
    failNextSave: false,
    saves: [] as unknown[],
    cardReads: 0,
    /** The Authorization header of every share-link lookup. */
    sharedReads: [] as string[],
  };

  /** `canEdit` is left off the card behind a share link, as the database leaves it off. */
  const card = (includeMeds: boolean, canEdit?: boolean) => ({
    ...(canEdit === undefined ? {} : { can_edit: canEdit }),
    version: 1,
    generated_at: new Date().toISOString(),
    pet: { name: pet.name, species, breed: pet.breed, age_years: 6, sex: "female", weight_lb: pet.weight },
    ...state.stored,
    chronic_conditions: state.conditions,
    allergies: state.allergies,
    medications_shared: includeMeds,
    current_meds: includeMeds ? state.meds : [],
    recent_vaccines: state.vaccines,
  });

  const token = (n: number) => (n.toString(16).padStart(2, "0") + "c0ffee").repeat(8);

  /** Answer everything the app asks of the backend from `context`, recording each path asked for. */
  async function serve(context: BrowserContext, asked: string[] = []) {
    await context.route(`${API}/**`, async (route: Route) => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname;
      asked.push(path);
      const bearer = (request.headers()["authorization"] ?? "").replace(/^Bearer /, "");
      const who = (Object.keys(PEOPLE) as Person[]).find(person => PEOPLE[person].session === bearer) ?? null;
      const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
      const refused = () => json({ code: "42501", details: null, hint: null, message: "insufficient_privilege" }, 403);
      const one = (row: unknown) => json((request.headers()["accept"] ?? "").includes("vnd.pgrst.object") ? row : [row]);
      const userOf = (person: Person) => ({
        id: PEOPLE[person].id, email: PEOPLE[person].email, aud: "authenticated", role: "authenticated",
        email_confirmed_at: "2026-11-01T00:00:00Z", app_metadata: {}, user_metadata: {}, created_at: "2026-11-01T00:00:00Z",
      });

      if (path === "/auth/v1/token") {
        const body = request.postDataJSON() as { email?: string; refresh_token?: string };
        const person = (Object.keys(PEOPLE) as Person[]).find(p => PEOPLE[p].email === body.email || PEOPLE[p].refresh === body.refresh_token);
        if (!person) return json({ code: "invalid_credentials", msg: "Invalid login credentials" }, 400);
        return json({ access_token: PEOPLE[person].session, token_type: "bearer", expires_in: 3600, refresh_token: PEOPLE[person].refresh, user: userOf(person) });
      }
      if (path === "/auth/v1/user") return who ? json(userOf(who)) : json({ msg: "No session" }, 401);
      if (path === "/rest/v1/profiles") return json({});
      if (path === "/rest/v1/pet_profiles") {
        const row = { id: PET_ID, owner_id: PEOPLE.owner.id, name: pet.name, species, breed: pet.breed, age_years: 6, weight_lb: pet.weight, status: "stable", pet_conditions: [{ label: pet.condition }], pet_allergies: [] };
        // Row-level security lets a member read a shared pet's profile, and the app
        // lists every profile it can read: the sitter's own pet list includes this pet.
        if (!who) return json([]);
        return (url.searchParams.get("id") ?? "").startsWith("eq.") ? one(row) : json([row]);
      }
      if (path === "/rest/v1/pet_members" && who === "sitter") {
        return one({ user_id: PEOPLE.sitter.id, pet_id: PET_ID, role: "caregiver", status: "active", expires_at: null, shared_sections: state.sitterSections, created_at: "2026-11-20T00:00:00Z", revoked_at: null });
      }
      if (path === "/rest/v1/pet_conditions" && who) return json([{ label: pet.condition, detail: null }]);
      // The stored row is the owner's alone; everyone else gets the card from the function.
      if (path === "/rest/v1/pet_medical_ids") {
        if (!state.released) {
          return json({ code: "PGRST205", details: null, hint: null, message: "Could not find the table 'public.pet_medical_ids' in the schema cache" }, 404);
        }
        if (state.tableRefuses) return refused();
        return json(who === "owner" && state.stored.updated_at
          ? [{ id: "f0000000-0000-4000-8000-000000000201", pet_id: PET_ID, ...state.stored }] : []);
      }

      if (!path.startsWith("/rest/v1/rpc/")) return json([]);
      const rpc = path.slice("/rest/v1/rpc/".length);
      const body = (request.postDataJSON() ?? {}) as { p_pet_id?: string; p_fields?: Record<string, unknown>; p_token?: string };
      const isMedicalId = /medical_id/.test(rpc);
      if (isMedicalId && !state.released) {
        return json({ code: "PGRST202", details: null, hint: null, message: `Could not find the function public.${rpc} in the schema cache` }, 404);
      }

      if (rpc === "get_shared_pet_medical_id") {
        if (!state.sharedReachable) return route.abort("internetdisconnected");
        state.sharedReads.push(bearer);
        return json(state.link && body.p_token === state.link.token ? card(true) : null);
      }
      if (rpc === "export_pet_data") {
        return who === "owner" && body.p_pet_id === PET_ID
          ? json({ version: 1, exported_at: new Date().toISOString(), pet: { id: PET_ID, name: pet.name, species }, pet_conditions: [{ label: pet.condition }] })
          : refused();
      }
      if (!isMedicalId) return json([]);

      // Everything below is for a signed-in person, about this pet.
      if (!who || body.p_pet_id !== PET_ID) return refused();
      if (rpc === "pet_medical_id") {
        if (!state.cardReachable) return route.abort("internetdisconnected");
        state.cardReads++;
        if (who === "owner") return json(card(true, true));
        return state.sitterSections.vet_emergency_contacts ? json(card(state.sitterSections.medication_details, false)) : refused();
      }
      if (who !== "owner") return refused();
      if (rpc === "save_pet_medical_id") {
        if (state.failNextSave) { state.failNextSave = false; return json({ message: "Database unavailable" }, 503); }
        const fields = body.p_fields ?? {};
        state.saves.push(fields);
        const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
        if ("blood_type" in fields) state.stored.blood_type = text(fields.blood_type);
        if ("microchip_number" in fields) state.stored.microchip_number = text(fields.microchip_number);
        if ("notes" in fields) state.stored.notes = text(fields.notes);
        if ("primary_vet" in fields) state.stored.primary_vet = fields.primary_vet as Record<string, string>;
        if ("emergency_vet" in fields) state.stored.emergency_vet = fields.emergency_vet as Record<string, string>;
        if ("owner_contacts" in fields) state.stored.owner_contacts = fields.owner_contacts as Record<string, string>[];
        state.stored.updated_at = new Date().toISOString();
        return json(card(true, true));
      }
      if (rpc === "pet_medical_id_link") return json(state.link);
      if (rpc === "share_pet_medical_id") {
        state.link ??= { id: `f0000000-0000-4000-8000-0000000001${String(++state.linksMade).padStart(2, "0")}`, token: token(state.linksMade), created_at: new Date().toISOString(), expires_at: null };
        return json(state.link);
      }
      if (rpc === "revoke_pet_medical_id_link") {
        state.link = null;
        return route.fulfill({ status: 204 });
      }
      return json([]);
    });
  }

  return { pet, state, serve, token };
}

/** Serve the web app at the share address, the way the real viewer host will. */
async function serveShareHost(context: BrowserContext, appUrl: string) {
  await context.route(`${SHARE_HOST}/**`, async route => {
    const { pathname } = new URL(route.request().url());
    await route.fulfill({ response: await context.request.get(appUrl + pathname) });
  });
}

async function signIn(page: Page, person: Person) {
  await page.addInitScript(() => localStorage.setItem("petwell.onboarded.v1", "true"));
  await page.goto("/account");
  await page.getByPlaceholder("you@example.com").fill(PEOPLE[person].email);
  await page.getByPlaceholder("Password", { exact: true }).fill("test-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
}

/** Count calls to window.print instead of opening a print dialog nobody will answer. */
async function countPrints(context: BrowserContext) {
  await context.addInitScript(() => {
    const target = window as unknown as { printCalls: number; print: () => void };
    target.printCalls = 0;
    target.print = () => { target.printCalls++; };
  });
}

/**
 * Read the code off the printable card the way a phone reads it off paper: let
 * the browser draw it at the size the card gives it, at a home printer's 300
 * dots per inch, and decode the pixels.
 */
async function scanPrintedCode(printed: Page, unitsPerInch = 96): Promise<string | null> {
  const drawn = await printed.evaluate(async perInch => {
    const svg = document.querySelector("svg[data-qr]");
    if (!svg) return null;
    const inches = svg.getBoundingClientRect().width / perInch;
    const side = Math.round(inches * 300);
    const image = new Image();
    image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(svg));
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = side;
    const pen = canvas.getContext("2d")!;
    pen.drawImage(image, 0, 0, side, side);
    return { side, inches, pixels: Array.from(pen.getImageData(0, 0, side, side).data) };
  }, unitsPerInch);
  if (!drawn) return null;
  // Smaller than this and a phone camera starts to struggle with a code this dense.
  expect(drawn.inches).toBeGreaterThan(0.9);
  return jsQR(Uint8ClampedArray.from(drawn.pixels), drawn.side, drawn.side)?.data ?? null;
}

/**
 * Pairs of text that are drawn on top of each other inside `root`. Every
 * assertion about what a card says can pass while two lines sit in the same
 * place and neither can be read; this is the check for that.
 */
async function overlappingText(root: Locator): Promise<string[]> {
  return root.evaluate(element => {
    const said = (node: Element) => (node.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 36);
    const leaves = Array.from(element.querySelectorAll("*"))
      .filter(node => Array.from(node.childNodes).some(child => child.nodeType === 3 && (child.textContent ?? "").trim() !== ""))
      .map(node => ({ node, box: node.getBoundingClientRect() }))
      .filter(({ box }) => box.width > 0 && box.height > 0);
    const clashes: string[] = [];
    leaves.forEach((a, index) => leaves.slice(index + 1).forEach(b => {
      if (a.node.contains(b.node) || b.node.contains(a.node)) return;
      const across = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
      const down = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
      if (across > 1 && down > 1) clashes.push(`"${said(a.node)}" is drawn over "${said(b.node)}"`);
    }));
    return clashes;
  });
}

/** How the printable card sits on its sheet: the size of each face, and anything that does not fit inside one. */
async function measureWalletCard(sheet: Page) {
  return sheet.evaluate(() => {
    const faces = Array.from(document.querySelectorAll(".face")).map(face => {
      const box = face.getBoundingClientRect();
      const style = getComputedStyle(face);
      const inner = { bottom: box.bottom - parseFloat(style.paddingBottom), right: box.right - parseFloat(style.paddingRight) };
      const spilled = Array.from(face.querySelectorAll("*"))
        .map(node => ({ node, part: node.getBoundingClientRect() }))
        .filter(({ part }) => part.height > 0 && (part.bottom > inner.bottom + 0.5 || part.right > inner.right + 0.5))
        .map(({ node }) => (node.textContent ?? node.tagName).trim().slice(0, 36));
      return { width: box.width, height: box.height, right: box.right, spilled, lines: face.querySelectorAll(".line").length };
    });
    return { faces, page: window.innerWidth };
  });
}

for (const species of ["cat", "dog"] as const) {
  test(`${species}: the owner opens the Medical ID in one tap, fills it in, shares it and prints it`, async ({ page, context, browser, baseURL }) => {
    const { pet, state, serve } = standIn(species);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await serve(context);
    await countPrints(context);

    await signIn(page, "owner");
    await expect(page.getByTestId("pet-switcher").filter({ visible: true }).first()).toContainText(pet.name);
    await page.goto("/");

    // One tap from the pet's home.
    await page.getByRole("button", { name: "Medical ID", exact: true }).filter({ visible: true }).first().click();
    await expect(page).toHaveURL(/\/medical-id$/);
    const card = page.getByTestId("medical-id-card").filter({ visible: true });
    await expect(card).toContainText(pet.name);
    await expect(card).toContainText(species === "cat" ? "Cat" : "Dog");
    // Read from the schedule and the records, not typed in here.
    await expect(card).toContainText(pet.scheduledLine);
    await expect(card).toContainText(pet.condition);
    await expect(card).toContainText("Rabies · 2026-03-01");
    // Nothing stored yet, and nothing invented to fill the gap.
    await expect(card).toContainText("Not recorded");
    await expect(card).toContainText("No allergies recorded in Petwell");
    await expect(card).toContainText("No contacts added");
    expect(await overlappingText(card)).toEqual([]);

    // Fill in what only the owner knows. The blood types offered are this species' own.
    await page.getByTestId("medical-id-edit").click();
    await expect(page.getByRole("button", { name: `Blood type ${pet.blood}`, exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: `Blood type ${pet.otherSpeciesBlood}`, exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: `Blood type ${pet.blood}`, exact: true }).click();
    await expect(page.getByLabel("Blood type", { exact: true })).toHaveValue(pet.blood);
    await page.getByLabel("Microchip number").fill(" 985112345678903 ");
    await page.getByLabel("Primary vet name").fill("Dr. Rivera");
    await page.getByLabel("Primary vet phone").fill("555-0100");
    await page.getByRole("button", { name: "Add a contact" }).click();
    await page.getByLabel("Contact 1 name").fill("Sam");
    await page.getByLabel("Contact 1 phone").fill("555-0111");
    await page.getByLabel("Contact 1 relation").fill("Owner");
    await page.getByRole("button", { name: "Add a contact" }).click(); // left blank: must not be saved as an empty contact

    // A save that fails says so and keeps what was typed.
    state.failNextSave = true;
    await page.getByTestId("medical-id-save").click();
    await expect(page.getByRole("alert")).toContainText("Couldn’t save the Medical ID. Your changes are still here.");
    await expect(page.getByLabel("Microchip number")).toHaveValue(" 985112345678903 ");
    expect(state.saves).toEqual([]);
    await page.getByTestId("medical-id-save").click();
    await expect(card).toContainText("985112345678903");
    expect(state.saves).toEqual([{
      blood_type: pet.blood, microchip_number: "985112345678903",
      primary_vet: { name: "Dr. Rivera", phone: "555-0100" }, emergency_vet: {},
      owner_contacts: [{ name: "Sam", phone: "555-0111", relation: "Owner" }], notes: "",
    }]);
    await expect(card).toContainText(pet.blood);
    await expect(card.getByRole("link", { name: "Call Dr. Rivera, 555-0100" })).toBeVisible();
    await expect(card.getByRole("link", { name: "Call Sam, 555-0111" })).toBeVisible();
    expect(await overlappingText(card)).toEqual([]);

    // The medication schedule is changed somewhere else. Nothing on this screen
    // is edited, and the card has the new schedule the next time it is opened.
    state.meds = [pet.rescheduled];
    await page.goBack();
    await page.getByRole("button", { name: "Medical ID", exact: true }).filter({ visible: true }).first().click();
    await expect(card).toContainText(pet.rescheduledLine);
    await expect(card).not.toContainText(pet.scheduledLine);

    // The connection drops. The card that was on screen stays, and says how old it is.
    state.cardReachable = false;
    await page.goBack();
    await page.getByRole("button", { name: "Medical ID", exact: true }).filter({ visible: true }).first().click();
    await expect(page.getByText(/Couldn’t refresh\. This is the card as it was at /)).toBeVisible();
    await expect(card).toContainText(pet.rescheduledLine);
    await expect(card.getByRole("link", { name: "Call Dr. Rivera, 555-0100" })).toBeVisible();
    state.cardReachable = true;
    await page.getByRole("button", { name: "Try refreshing the Medical ID again" }).click();
    await expect(page.getByText(/Couldn’t refresh/)).toHaveCount(0);

    // Sharing is off until the owner turns it on, and the link carries no expiry.
    await expect(page.getByTestId("medical-id-link")).toHaveCount(0);
    await expect(page.getByText(/It never expires on its own; you can turn it off whenever you like\./)).toBeVisible();
    await page.getByTestId("medical-id-share-on").click();
    const link = page.getByTestId("medical-id-link");
    await expect(link).toHaveText(new RegExp(`^${SHARE_HOST}/medical-id-share#[a-f0-9]{64}$`));
    const shareUrl = await link.innerText();
    expect(state.link?.expires_at).toBeNull();

    // Print. A supplement is added to the profile while this screen is open; the
    // paper must show the pet as it is when the button is pressed.
    state.meds = [pet.rescheduled, SUPPLEMENT];
    const [printed] = await Promise.all([page.waitForEvent("popup"), page.getByTestId("medical-id-print").click()]);
    await expect(printed.locator("svg[data-qr]")).toBeVisible();
    const paper = printed.locator("body");
    for (const expected of [pet.name, pet.rescheduledLine, SUPPLEMENT_LINE, pet.condition, pet.blood, "985112345678903", "Dr. Rivera 555-0100", "Sam · Owner 555-0111", "Rabies · 2026-03-01"]) {
      await expect(paper).toContainText(expected);
    }
    await expect(paper).not.toContainText(pet.scheduledLine);
    await expect(paper).toContainText(/From Petwell records on [A-Z][a-z]{2} \d{1,2}, \d{4}\./);
    expect(await scanPrintedCode(printed)).toBe(shareUrl);
    expect(await overlappingText(paper)).toEqual([]);
    expect((await measureWalletCard(printed)).faces.map(face => face.spilled)).toEqual([[], []]);
    await expect.poll(() => printed.evaluate(() => (window as unknown as { printCalls: number }).printCalls)).toBe(1);
    await printed.close();
    await expect(card).toContainText(SUPPLEMENT_LINE);

    // Someone scans the code. They have no account and are not asked for one.
    const stranger = await browser.newContext();
    const strangerAsked: string[] = [];
    await serve(stranger, strangerAsked);
    await serveShareHost(stranger, baseURL!);
    const visitor = await stranger.newPage();
    visitor.on("pageerror", error => errors.push(error.message));
    await visitor.goto(shareUrl);
    const shared = visitor.getByTestId("medical-id-card");
    await expect(shared).toContainText(pet.name);
    await expect(shared).toContainText(pet.rescheduledLine);
    await expect(shared).toContainText(SUPPLEMENT_LINE);
    await expect(shared).toContainText(pet.blood);
    await expect(shared.getByRole("link", { name: "Call Sam, 555-0111" })).toBeVisible();
    expect(await overlappingText(shared)).toEqual([]);
    await expect(visitor.getByText(`Shared by ${pet.name}’s owner through Petwell. This is the card as it is now.`)).toBeVisible();
    await expect(visitor.getByText("If this is an emergency")).toBeVisible();
    await expect(visitor.getByRole("button", { name: /Sign in/ })).toHaveCount(0);
    expect(state.sharedReads.length).toBeGreaterThan(0);
    expect(new Set(state.sharedReads)).toEqual(new Set([ANON_KEY]));
    expect(new Set(strangerAsked)).toEqual(new Set(["/rest/v1/rpc/get_shared_pet_medical_id"]));

    // The link is the live card, not a copy made when it was shared.
    state.meds = [pet.scheduled];
    await visitor.reload();
    await expect(shared).toContainText(pet.scheduledLine);
    await expect(shared).not.toContainText(SUPPLEMENT_LINE);

    // The owner turns the link off: two taps, so it cannot happen by accident.
    await page.getByRole("button", { name: "Turn off link", exact: true }).click();
    expect(state.link).not.toBeNull();
    await page.getByRole("button", { name: "Confirm: turn off link", exact: true }).click();
    await expect(page.getByTestId("medical-id-share-on")).toBeVisible();
    expect(state.link).toBeNull();
    await visitor.reload();
    await expect(visitor.getByText("This link isn’t valid, or the owner has turned it off.")).toBeVisible();
    await expect(shared).toHaveCount(0);

    // Sharing again makes a new link. The printed code stays dead.
    await page.getByTestId("medical-id-share-on").click();
    await expect(link).toHaveText(new RegExp(`^${SHARE_HOST}/medical-id-share#[a-f0-9]{64}$`));
    expect(await link.innerText()).not.toBe(shareUrl);
    await visitor.reload();
    await expect(visitor.getByText("This link isn’t valid, or the owner has turned it off.")).toBeVisible();
    await stranger.close();

    // The owner's export of this pet has what they typed into the card. It says
    // a link is on and since when; the link itself stays out of the file.
    await page.goto("/export-pet");
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export JSON" }).click()]);
    const file = await readFile((await download.path())!, "utf8");
    const exported = JSON.parse(file) as { records: Record<string, unknown> };
    expect(exported.records.pet_medical_ids).toEqual([expect.objectContaining({
      blood_type: pet.blood, microchip_number: "985112345678903", primary_vet: { name: "Dr. Rivera", phone: "555-0100" },
      owner_contacts: [{ name: "Sam", phone: "555-0111", relation: "Owner" }],
    })]);
    expect(exported.records.medical_id_share_links).toEqual([{ created_at: state.link!.created_at, expires_at: null }]);
    expect(file).not.toContain(state.link!.token);
    expect(file).not.toContain("medical-id-share#");
    expect(errors).toEqual([]);
  });

  test(`${species}: a sitter sees the Medical ID by default, and only reads it`, async ({ page, context }) => {
    const { pet, state, serve } = standIn(species);
    const errors: string[] = [];
    const asked: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    state.stored = { ...state.stored, blood_type: pet.blood, owner_contacts: [{ name: "Sam", phone: "555-0111", relation: "Owner" }], emergency_vet: { name: "All Night Animal ER", phone: "555-0199" } };
    await serve(context, asked);
    const ownerControls = ["medical-id-edit", "medical-id-share-on", "medical-id-link", "medical-id-print"];
    const card = page.getByTestId("medical-id-card").filter({ visible: true });

    await signIn(page, "sitter");
    // A pet shared with you is in your own pet list, so the home screen and its
    // Medical ID tile work for it exactly as they do for the owner.
    await expect(page.getByTestId("pet-switcher").filter({ visible: true }).first()).toContainText(pet.name);
    await page.goto("/");
    const tile = page.getByRole("button", { name: "Medical ID", exact: true }).filter({ visible: true }).first();
    const reopenFromHome = async () => { await page.goBack(); await tile.click(); };

    // Invited with the default settings: the whole card, medications included.
    await tile.click();
    await expect(card).toContainText(pet.name);
    await expect(card).toContainText(pet.scheduledLine);
    await expect(card).toContainText(pet.condition);
    await expect(card).toContainText(pet.blood);
    await expect(card.getByRole("link", { name: "Call Sam, 555-0111" })).toBeVisible();
    await expect(card.getByRole("link", { name: "Call All Night Animal ER, 555-0199" })).toBeVisible();
    // Reading only: nothing here edits, shares or prints, and the phone never asks for the link.
    await expect(page.getByTestId("medical-id-read-only")).toContainText("Only the owner can change, share or print this card.");
    for (const control of ownerControls) await expect(page.getByTestId(control)).toHaveCount(0);
    expect(asked).not.toContain("/rest/v1/rpc/pet_medical_id_link");

    // The owner stops sharing medication details: the card says so instead of showing an empty list.
    state.sitterSections.medication_details = false;
    await reopenFromHome();
    await expect(card).toContainText("Medications are not shared with you. Ask the owner.");
    await expect(card).not.toContainText(pet.scheduled.name);
    await expect(card).not.toContainText("No medications recorded in Petwell");
    await expect(card).toContainText(pet.condition);

    // The owner stops sharing emergency info: the card that was just on screen is taken back…
    state.sitterSections.vet_emergency_contacts = false;
    await reopenFromHome();
    const notShared = page.getByText(`${pet.name}’s Medical ID isn’t shared with you`);
    await expect(notShared).toBeVisible();
    await expect(card).toHaveCount(0);
    await expect(page.getByText("555-0111")).toHaveCount(0);
    // …and a dropped connection afterwards does not bring it back.
    state.cardReachable = false;
    await reopenFromHome();
    await expect(notShared).toBeVisible();
    await expect(card).toHaveCount(0);
    state.cardReachable = true;
    state.sitterSections = { ...DEFAULT_SECTIONS };

    // The caregiver view: Settings, Shared with me, the pet. Starting it from a
    // fresh page load also starts it with nothing remembered.
    await page.goto("/settings");
    await expect(page.getByText(`Signed in as ${PEOPLE.sitter.email}`)).toBeVisible();
    await page.getByText("Shared with me / join with a code").click();
    const open = page.getByRole("button", { name: `Open ${pet.name}` });
    const heading = page.getByText("Medical ID", { exact: true }).filter({ visible: true });
    const reopenShared = async () => { await page.goBack(); await open.click(); await expect(page.getByText("Activity", { exact: true })).toBeVisible(); };

    // An app that is ahead of its backend: the sitter still gets what this section showed before the card existed.
    state.released = false;
    await open.click();
    await expect(heading).toBeVisible();
    await expect(page.getByText(`• ${pet.condition}`)).toBeVisible();
    await expect(card).toHaveCount(0);

    state.released = true;
    await reopenShared();
    await expect(card).toContainText(pet.scheduledLine);
    await expect(card.getByRole("link", { name: "Call Sam, 555-0111" })).toBeVisible();
    for (const control of ownerControls) await expect(page.getByTestId(control)).toHaveCount(0);

    state.sitterSections.medication_details = false;
    await reopenShared();
    await expect(card).toContainText("Medications are not shared with you. Ask the owner.");
    await expect(card).not.toContainText(pet.scheduled.name);

    // Emergency info off: no card, no section, and the app does not ask for one.
    state.sitterSections.vet_emergency_contacts = false;
    const readsBefore = state.cardReads;
    await reopenShared();
    await expect(heading).toHaveCount(0);
    await expect(card).toHaveCount(0);
    expect(state.cardReads).toBe(readsBefore);
    expect(errors).toEqual([]);
  });

  test(`${species}: a shared Medical ID tells a dead link from a dead connection`, async ({ page, context, baseURL }) => {
    const { pet, state, serve, token } = standIn(species);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    state.stored = { ...state.stored, owner_contacts: [{ name: "Sam", phone: "555-0111", relation: "Owner" }] };
    state.link = { id: "f0000000-0000-4000-8000-000000000101", token: token(1), created_at: "2026-11-30T15:00:00Z", expires_at: null };
    await serve(context);
    await serveShareHost(context, baseURL!);
    await page.clock.install();
    const address = `${SHARE_HOST}/medical-id-share#${state.link.token}`;
    const card = page.getByTestId("medical-id-card");
    const dead = page.getByText("This link isn’t valid, or the owner has turned it off.");

    // No signal on first open: the reader is told to try again, not that the link is dead.
    state.sharedReachable = false;
    await page.goto(address);
    await expect(page.getByText("Couldn’t load this card. Check your connection and try again.")).toBeVisible();
    await expect(dead).toHaveCount(0);
    state.sharedReachable = true;
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(card).toContainText(pet.scheduledLine);

    // Signal lost with the card on screen: it stays, and says when it was read.
    state.sharedReachable = false;
    await page.clock.runFor(31_000);
    await expect(page.getByText(new RegExp(`Couldn’t refresh just now\\. This is ${pet.name}’s card as it was at `))).toBeVisible();
    await expect(card.getByRole("link", { name: "Call Sam, 555-0111" })).toBeVisible();
    await expect(dead).toHaveCount(0);

    // Signal back: the next refresh brings the card up to date without a reload.
    state.sharedReachable = true;
    state.meds = [pet.rescheduled];
    await page.clock.runFor(31_000);
    await expect(card).toContainText(pet.rescheduledLine);
    await expect(page.getByText(/Couldn’t refresh/)).toHaveCount(0);

    // The owner turns the link off while this screen is open: it goes blank on the next refresh.
    state.link = null;
    await page.clock.runFor(31_000);
    await expect(dead).toBeVisible();
    await expect(card).toHaveCount(0);
    await expect(page.getByText("555-0111")).toHaveCount(0);

    // Something that is not a token never reaches the backend.
    const readsBefore = state.sharedReads.length;
    for (const fragment of ["", "#not-a-token", `#${"g".repeat(64)}`, `#${token(1).toUpperCase()}`]) {
      await page.goto("about:blank");
      await page.goto(`${SHARE_HOST}/medical-id-share${fragment}`);
      await expect(dead).toBeVisible();
    }
    expect(state.sharedReads.length).toBe(readsBefore);
    expect(errors).toEqual([]);
  });

  test(`${species}: both exports still work on a server that does not have the Medical ID yet`, async ({ page, context }) => {
    // A build can reach a phone before the database change it was written
    // against. Getting your own records out must not depend on that order.
    const { pet, state, serve } = standIn(species);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    state.released = false;
    await serve(context);
    await signIn(page, "owner");
    await expect(page.getByTestId("pet-switcher").filter({ visible: true }).first()).toContainText(pet.name);

    const exportAll = async () => {
      await page.goto("/settings");
      const [download] = await Promise.all([page.waitForEvent("download"), page.getByText("Export all my data", { exact: true }).click()]);
      await expect(page.getByText("Your data was downloaded as JSON.")).toBeVisible();
      return JSON.parse(await readFile((await download.path())!, "utf8")) as Record<string, unknown>;
    };

    // "Export all my data" has every table the server does have, and says which it does not.
    const behind = await exportAll();
    expect(behind.pet_profiles).toEqual([expect.objectContaining({ id: PET_ID, name: pet.name, species })]);
    expect(behind.pet_conditions).toEqual([{ label: pet.condition, detail: null }]);
    expect(behind.timeline_events).toEqual([]);
    expect(behind).not.toHaveProperty("pet_medical_ids");
    expect(behind.notOnServer).toEqual({ tables: ["pet_medical_ids"], meaning: expect.stringMatching(/does not have these tables/) });

    // "Export pet records" has the pet's records, and no Medical ID, because there is none to have.
    await page.goto("/export-pet");
    const [petFile] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export JSON" }).click()]);
    const exported = JSON.parse(await readFile((await petFile.path())!, "utf8")) as { records: Record<string, unknown> };
    expect(exported.records.pet).toEqual(expect.objectContaining({ id: PET_ID, name: pet.name }));
    expect(exported.records.pet_conditions).toEqual([{ label: pet.condition }]);
    expect(exported.records.pet_medical_ids).toEqual([]);
    expect(exported.records.medical_id_share_links).toEqual([]);

    // The Medical ID itself does need the database. Until the server has it,
    // its screen says it could not load; nothing else on the way there breaks.
    await page.goto("/");
    await page.getByRole("button", { name: "Medical ID", exact: true }).filter({ visible: true }).first().click();
    await expect(page).toHaveURL(/\/medical-id$/);
    await expect(page.getByText("Couldn’t load the Medical ID").filter({ visible: true })).toBeVisible({ timeout: 30_000 });

    // Once the database has it, the next export has the table again and nothing to explain.
    state.released = true;
    const current = await exportAll();
    expect(current.pet_medical_ids).toEqual([]);
    expect(current).not.toHaveProperty("notOnServer");

    // A table that is there and will not answer is a different thing. The export
    // stops and says so; it does not hand over a file with a hole in it.
    state.tableRefuses = true;
    await page.goto("/settings");
    let downloads = 0;
    page.on("download", () => { downloads++; });
    await page.getByText("Export all my data", { exact: true }).click();
    // It says which part failed, under the button that was pressed, where it can be seen.
    const accountAlert = page.getByRole("alert").filter({ visible: true });
    await expect(accountAlert).toHaveText("Couldn’t load your data from Petwell, so nothing was exported. Check your connection and try again.");
    await expect(accountAlert).toBeInViewport();
    expect(downloads).toBe(0);
    // And it can be tried again from there, once whatever was wrong has passed.
    state.tableRefuses = false;
    const [retriedAll] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Try again" }).click()]);
    expect(JSON.parse(await readFile((await retriedAll.path())!, "utf8"))).toHaveProperty("pet_medical_ids");
    await expect(page.getByRole("alert").filter({ visible: true })).toHaveCount(0);
    await expect(page.getByText("Your data was downloaded as JSON.")).toBeVisible();

    // The pet's own export says the same kind of thing. It is not a failed save, and there is no entry.
    state.tableRefuses = true;
    await page.goto("/export-pet");
    await page.getByRole("button", { name: "Export JSON" }).click();
    const petAlert = page.getByRole("alert").filter({ visible: true });
    await expect(petAlert).toHaveText(`Couldn’t load ${pet.name}’s records from Petwell, so nothing was exported. Check your connection and try again.`);
    await expect(page.getByText(/Couldn’t save|Your entry is still here/)).toHaveCount(0);
    expect(downloads).toBe(1);
    state.tableRefuses = false;
    const [retriedPet] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Try again" }).click()]);
    const again = JSON.parse(await readFile((await retriedPet.path())!, "utf8")) as { records: Record<string, unknown> };
    expect(again.records.pet).toEqual(expect.objectContaining({ id: PET_ID }));
    await expect(petAlert).toHaveCount(0);

    // The other way an export can fail: the records arrive and the file cannot be made.
    await page.evaluate(() => { URL.createObjectURL = () => { throw new Error("blocked"); }; });
    await page.getByRole("button", { name: "Export JSON" }).click();
    await expect(petAlert).toHaveText(`${pet.name}’s records loaded, but the JSON file couldn’t be saved on this device. Try again.`);
    expect(downloads).toBe(2);
    expect(errors).toEqual([]);
  });

  test(`${species}: nothing on the card is drawn over anything else, on a small phone or a wide screen`, async ({ page, context, baseURL }) => {
    // What a card says can be right while two of its lines sit in the same
    // place. A full card on a narrow screen is where that happens: long lines
    // wrap, and the sections stop being the same height.
    const { pet, state, serve, token } = standIn(species);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    state.stored = {
      blood_type: pet.blood, microchip_number: "985112345678903",
      primary_vet: { name: "Dr. Rivera, Maple Street Veterinary Hospital", phone: "555-0100", address: "1 Maple Street, Springfield" },
      emergency_vet: { name: "All Night Animal Emergency and Critical Care", phone: "555-0199" },
      owner_contacts: [
        { name: "Sam Lee", phone: "555-0111", relation: "Owner" }, { name: "Jo Park", phone: "555-0144", relation: "Neighbour two doors down" },
        { name: "Alexandria Montgomery-Fitzgerald", phone: "+1 (555) 010-0155 ext. 12", relation: "Sister" }, { phone: "555-0166" },
      ],
      notes: "Nervous at the vet. Hides under the bed when unwell, and will not take tablets unless they are hidden in food.",
      updated_at: "2026-11-29T10:00:00Z",
    };
    state.meds = [
      pet.scheduled, SUPPLEMENT,
      { name: "Gabapentin", amount: "Half a capsule", instructions: "Before travel or a vet visit, never on an empty stomach", schedule: "FREQ=DAILY", time: "18:00", source: "schedule" },
      { name: "Omega-3 fish oil", amount: "1 pump", instructions: "Mixed into the evening meal", schedule: "With dinner", time: null, source: "profile" },
    ];
    state.conditions = [{ label: pet.condition, detail: null }, { label: "Chronic kidney disease", detail: "Stage 2, rechecked every six months" }, { label: "Dental disease", detail: null }];
    state.allergies = [{ label: "Chicken", detail: "Vomiting within an hour", severity: "moderate" }];
    state.vaccines = [{ name: "Rabies", date: "2026-03-01", detail: "Due 2027-03-01" }, { name: "Core combination booster", date: "2025-09-12", detail: null }];
    state.link = { id: "f0000000-0000-4000-8000-000000000101", token: token(1), created_at: "2026-11-30T15:00:00Z", expires_at: null };
    await serve(context);
    await serveShareHost(context, baseURL!);

    const card = page.getByTestId("medical-id-card");
    for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 1280, height: 720 }]) {
      await page.setViewportSize(viewport);
      await page.goto("about:blank");
      await page.goto(`${SHARE_HOST}/medical-id-share#${state.link.token}`);
      await expect(card).toContainText("Omega-3 fish oil");
      await expect(card.getByRole("link", { name: "Call this number, 555-0166" })).toBeVisible();
      expect(await overlappingText(card), `at ${viewport.width} wide`).toEqual([]);
      // Every number can be tapped: none is squeezed off the side of the card.
      const cardBox = (await card.boundingBox())!;
      for (const number of ["555-0100", "555-0199", "555-0111", "555-0144", "+1 (555) 010-0155 ext. 12", "555-0166"]) {
        const box = (await card.getByText(number, { exact: true }).boundingBox())!;
        expect(box.x, `${number} at ${viewport.width} wide`).toBeGreaterThanOrEqual(cardBox.x);
        expect(box.x + box.width, `${number} at ${viewport.width} wide`).toBeLessThanOrEqual(cardBox.x + cardBox.width + 0.5);
      }
    }
    expect(errors).toEqual([]);
  });

  test(`${species}: the wallet card fits its two faces at true size, on paper and from an iPhone`, async ({ page }) => {
    // The printable card is a fixed size, so what a pet has must be made to fit
    // it. This draws the card for a pet with everything at its limit, and for
    // one with nothing, and looks at where the ink lands.
    const long = (words: string, length: number) => words.repeat(Math.ceil(length / words.length)).slice(0, length).trim();
    const pet = PETS[species];
    const base: MedicalIdCard = {
      version: 1, generated_at: "2026-11-30T15:00:00.000Z",
      pet: { name: pet.name, species, breed: pet.breed, age_years: 6, sex: "female", weight_lb: pet.weight },
      blood_type: null, microchip_number: null, primary_vet: {}, emergency_vet: {}, owner_contacts: [], notes: null, updated_at: null,
      chronic_conditions: [], allergies: [], medications_shared: true, current_meds: [], recent_vaccines: [],
    };
    const fullest: MedicalIdCard = {
      ...base,
      pet: { ...base.pet, name: long("Sir Reginald Fluffington the Third ", 60), breed: long("Wirehaired pointing griffon cross ", 80) },
      blood_type: long("DEA 1 negative, typed twice ", 40), microchip_number: "9".repeat(40),
      primary_vet: { name: long("Maple Street Veterinary Hospital and Dental Clinic ", 120), phone: "+1 (555) 010-0100 ext. 4321, ask for the desk", address: long("1 Maple Street ", 240) },
      emergency_vet: { name: long("All Night Animal Emergency and Critical Care ", 120), phone: "+1 (555) 010-0199 ext. 9" },
      owner_contacts: Array.from({ length: 4 }, (_, i) => ({ name: long(`Contact number ${i + 1} with a long name `, 120), phone: `+1 (555) 010-01${i}${i} ext. 12345`, relation: long("Neighbour two doors down ", 60) })),
      notes: long("Nervous at the vet and hides under the bed when unwell. ", 600),
      chronic_conditions: Array.from({ length: 8 }, (_, i) => ({ label: long(`Condition ${i + 1} with a long description `, 70), detail: "Stage 2" })),
      allergies: Array.from({ length: 8 }, (_, i) => ({ label: long(`Allergy ${i + 1} to a long-named ingredient `, 70), detail: null, severity: "moderate" })),
      current_meds: Array.from({ length: 9 }, (_, i) => ({ name: long(`Medication ${i + 1} extended release `, 50), amount: "1 and a half tablets", instructions: long("With food, never on an empty stomach ", 80), schedule: "FREQ=HOURLY;INTERVAL=12", time: "07:30", source: "schedule" as const })),
      recent_vaccines: Array.from({ length: 8 }, (_, i) => ({ name: long(`Vaccine ${i + 1} combination booster `, 60), date: "2026-03-01", detail: null })),
    };
    const typical: MedicalIdCard = {
      ...base, blood_type: pet.blood, microchip_number: "985112345678903",
      primary_vet: { name: "Dr. Rivera", phone: "555-0100" }, emergency_vet: { name: "All Night Animal ER", phone: "555-0199" },
      owner_contacts: [{ name: "Sam", phone: "555-0111", relation: "Owner" }], notes: "Nervous at the vet",
      chronic_conditions: [{ label: pet.condition, detail: null }], allergies: [{ label: "Chicken", detail: null, severity: "moderate" }],
      current_meds: [pet.scheduled, SUPPLEMENT], recent_vaccines: [{ name: "Rabies", date: "2026-03-01", detail: null }],
    };
    const shareUrl = medicalIdShareUrl(new URL(SHARE_HOST), "0123456789abcdef".repeat(4))!;
    const generatedAt = new Date("2026-11-30T15:00:00Z");

    // 96 units to the inch is a browser and Android. 72 is the iPhone, whose PDF
    // renderer gives a US Letter page 612 units of width: a card laid out in
    // CSS inches there prints a third too large and runs off the sheet.
    for (const unitsPerInch of [96, 72] as const) {
      await page.setViewportSize({ width: 8.5 * unitsPerInch, height: 11 * unitsPerInch });
      for (const [what, card, url] of [["fullest", fullest, shareUrl], ["fullest, sharing off", fullest, null], ["typical", typical, shareUrl], ["empty", base, null]] as const) {
        const label = `${what} card at ${unitsPerInch} units per inch`;
        await page.setContent(walletCardHtml(card, { shareUrl: url, generatedAt, unitsPerInch }));
        const measured = await measureWalletCard(page);
        expect(measured.faces.length, label).toBe(2);
        for (const face of measured.faces) {
          // A payment card: 3.375 by 2.125 inches.
          expect(Math.abs(face.width / unitsPerInch - 3.375), label).toBeLessThan(0.01);
          expect(Math.abs(face.height / unitsPerInch - 2.125), label).toBeLessThan(0.01);
          expect(face.spilled, label).toEqual([]);
          // Inside the sheet, clear of the quarter inch most home printers cannot reach.
          expect(face.right, label).toBeLessThanOrEqual(measured.page - 0.25 * unitsPerInch);
        }
        expect(await overlappingText(page.locator("body")), label).toEqual([]);
        if (url) expect(await scanPrintedCode(page, unitsPerInch), label).toBe(url);
        else await expect(page.locator("svg[data-qr]"), label).toHaveCount(0);

        const paper = page.locator(".sheet");
        if (card === fullest) {
          // Who to call is never cut: all four numbers are on the card, whole.
          for (const contact of fullest.owner_contacts) await expect(paper.getByText(contact.phone!, { exact: true }), label).toBeVisible();
          await expect(paper.getByText(fullest.primary_vet.phone!, { exact: true }), label).toBeVisible();
          await expect(paper.getByText(fullest.emergency_vet.phone!, { exact: true }), label).toBeVisible();
          // A list that was cut says so, and says where the rest is.
          const rest = url ? "scan for all" : "see the app";
          await expect(paper, label).toContainText(`Medications (${WALLET_CARD_LINES.medications} of 9, ${rest})`);
          await expect(paper, label).toContainText(`Conditions (${WALLET_CARD_LINES.conditions} of 8, ${rest})`);
          await expect(paper, label).toContainText(`Allergies (${WALLET_CARD_LINES.allergies} of 8, ${rest})`);
          await expect(paper, label).toContainText(`Vaccines (${WALLET_CARD_LINES.vaccines} of 8, ${rest})`);
          await expect(paper.getByText("Medication 1 extended release", { exact: false }).first(), label).toBeVisible();
          await expect(paper, label).not.toContainText(`Medication ${WALLET_CARD_LINES.medications + 1} extended`);
        }
        if (card === typical) {
          // Nothing was cut, so nothing says it was.
          await expect(paper, label).not.toContainText(/\(\d+ of \d+,/);
          await expect(paper, label).toContainText(pet.scheduledLine);
        }
        await expect(paper, label).toContainText("From Petwell records on Nov 30, 2026.");
      }
    }
  });
}

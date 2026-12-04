import { readFile } from "node:fs/promises";

import { expect, test, type BrowserContext, type Page, type Route } from "@playwright/test";

/**
 * Creator codes in the production web build, against a stand-in for the backend.
 *
 * The stand-in keeps what the real functions keep (which account holds which
 * code, and the code waiting in a new account's metadata) and answers the way
 * they answer: a code is checked signed out, redeemed only signed in, the first
 * code stays, and a statement is for admins. What the database itself decides,
 * and the payout arithmetic, are proven against real Postgres in
 * supabase/tests/creator-codes.sql. This file proves the screens do the right
 * thing with each answer.
 */

test.use({ timezoneId: "America/Los_Angeles" });

const API = "https://petwell-test.supabase.co";

const PEOPLE = {
  newcomer: { id: "f0000000-0000-4000-8000-0000000000c1", email: "newcomer@example.invalid", session: "newcomer-session", refresh: "newcomer-refresh" },
  member: { id: "f0000000-0000-4000-8000-0000000000c2", email: "member@example.invalid", session: "member-session", refresh: "member-refresh" },
  admin: { id: "f0000000-0000-4000-8000-0000000000c3", email: "admin@example.invalid", session: "admin-session", refresh: "admin-refresh" },
} as const;
type Person = keyof typeof PEOPLE;

const CREATORS: Record<string, string> = { SAMPLE: "Sample Creator", EXAMPLERESCUE: "Example Rescue" };
interface Held { code: string; name: string; attributed_at: string }

const terms = { share_percent: 25, term_months: 12, hold_days: 30, active: true };
const balances = { refunds_reversed_usd: 0, prior_balance_usd: 0, paid_usd: 0, unmatched_adjustments: 0, included_hold_days: 30 };
/** The figures supabase/tests/creator-codes.sql arrives at for the same two quarters, read on 15 February 2027. */
const STATEMENTS: Record<string, Record<string, unknown>[]> = {
  "2026-10-01": [
    { code: "SAMPLE", name: "Sample Creator", ...terms, ...balances, subscribers: 2, payments_usd: 40, refunds_usd: -10, settled_proceeds_usd: 25.5, held_proceeds_usd: 0, payable_usd: 6.38, held_usd: 0, unpriced_payments: 0, balance_usd: 6.38 },
    { code: "EXAMPLERESCUE", name: "Example Rescue", ...terms, ...balances, subscribers: 2, payments_usd: 59.99, refunds_usd: 0, settled_proceeds_usd: 35, held_proceeds_usd: 0, payable_usd: 8.75, held_usd: 0, unpriced_payments: 1, balance_usd: 8.75 },
  ],
  "2027-01-01": [
    { code: "SAMPLE", name: "Sample Creator", ...terms, ...balances, subscribers: 0, payments_usd: 0, refunds_usd: -10, settled_proceeds_usd: -8.5, held_proceeds_usd: 0, payable_usd: -2.13, held_usd: 0, unpriced_payments: 0, balance_usd: -2.13 },
    { code: "EXAMPLERESCUE", name: "Example Rescue", ...terms, ...balances, subscribers: 1, payments_usd: 50, refunds_usd: 0, settled_proceeds_usd: 0, held_proceeds_usd: 35, payable_usd: 0, held_usd: 8.75, unpriced_payments: 0, balance_usd: 0 },
  ],
};

function standIn() {
  const state = {
    /** False: a backend that has not been given creator codes. Its functions do not exist there. */
    released: true,
    /** False: checking and redeeming cannot be reached, as on a dropped connection. */
    reachable: true,
    metadata: { newcomer: {}, member: {}, admin: {} } as Record<Person, Record<string, unknown>>,
    held: {} as Partial<Record<Person, Held>>,
    /** True: the account's code was redeemed on another phone and this one has not heard yet. */
    mineIsStale: false,
    signups: [] as { email: string; data: Record<string, unknown> }[],
    checks: [] as string[],
    redeems: [] as { who: Person; code: string }[],
    metadataWrites: [] as Record<string, unknown>[],
    statementsAsked: [] as string[],
    asked: [] as string[],
  };
  /** The database's own rule for what was typed (private.creator_code_canonical). */
  const canonical = (typed: unknown) => String(typed ?? "").slice(0, 200).replace(/[^A-Za-z0-9]/g, "").toUpperCase();

  async function serve(context: BrowserContext) {
    await context.route(`${API}/**`, async (route: Route) => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname;
      state.asked.push(path);
      const bearer = (request.headers()["authorization"] ?? "").replace(/^Bearer /, "");
      const who = (Object.keys(PEOPLE) as Person[]).find(person => PEOPLE[person].session === bearer) ?? null;
      const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
      const refused = () => json({ code: "42501", details: null, hint: null, message: "insufficient_privilege" }, 403);
      const userOf = (person: Person) => ({
        id: PEOPLE[person].id, email: PEOPLE[person].email, aud: "authenticated", role: "authenticated",
        email_confirmed_at: "2026-11-01T00:00:00Z", app_metadata: {}, user_metadata: state.metadata[person], created_at: "2026-11-01T00:00:00Z",
      });

      if (path === "/auth/v1/signup") {
        const body = request.postDataJSON() as { email: string; data?: Record<string, unknown> };
        state.signups.push({ email: body.email, data: body.data ?? {} });
        const person = (Object.keys(PEOPLE) as Person[]).find(p => PEOPLE[p].email === body.email);
        if (person) state.metadata[person] = { ...(body.data ?? {}) };
        // No session comes back: the address has to be confirmed first.
        return json({ id: person ? PEOPLE[person].id : "f0000000-0000-4000-8000-0000000000cf", email: body.email, user_metadata: body.data ?? {} });
      }
      if (path === "/auth/v1/token") {
        const body = request.postDataJSON() as { email?: string; refresh_token?: string };
        const person = (Object.keys(PEOPLE) as Person[]).find(p => PEOPLE[p].email === body.email || PEOPLE[p].refresh === body.refresh_token);
        if (!person) return json({ code: "invalid_credentials", msg: "Invalid login credentials" }, 400);
        return json({ access_token: PEOPLE[person].session, token_type: "bearer", expires_in: 3600, refresh_token: PEOPLE[person].refresh, user: userOf(person) });
      }
      if (path === "/auth/v1/user") {
        if (!who) return json({ msg: "No session" }, 401);
        if (request.method() === "PUT") {
          const body = request.postDataJSON() as { data?: Record<string, unknown> };
          state.metadataWrites.push(body.data ?? {});
          state.metadata[who] = { ...state.metadata[who], ...(body.data ?? {}) };
        }
        return json(userOf(who));
      }
      if (path === "/rest/v1/profiles") {
        return request.method() === "GET" ? json(who ? [{ id: PEOPLE[who].id, is_admin: who === "admin" }] : []) : json({});
      }
      if (!path.startsWith("/rest/v1/rpc/")) return json([]);

      const rpc = path.slice("/rest/v1/rpc/".length);
      if (!/creator/.test(rpc)) return json([]);
      if (!state.released) {
        return json({ code: "PGRST202", details: null, hint: null, message: `Could not find the function public.${rpc} in the schema cache` }, 404);
      }
      const body = (request.postDataJSON() ?? {}) as { p_code?: string; p_quarter_start?: string };

      if (rpc === "check_creator_code") {
        if (!state.reachable) return route.abort("internetdisconnected");
        const code = canonical(body.p_code);
        // The empty question is the app asking whether this server has creator codes at all.
        if (code) state.checks.push(code);
        return json(CREATORS[code] ? { valid: true, code, name: CREATORS[code] } : { valid: false });
      }
      if (rpc === "my_creator_code") {
        if (!who) return refused();
        return json(state.mineIsStale ? null : state.held[who] ?? null);
      }
      if (rpc === "redeem_creator_code") {
        if (!who) return refused();
        if (!state.reachable) return route.abort("internetdisconnected");
        const code = canonical(body.p_code);
        state.redeems.push({ who, code });
        const already = state.held[who];
        if (already) return json({ status: "already", ...already });
        if (!CREATORS[code]) return json({ status: "unknown" });
        const held = { code, name: CREATORS[code], attributed_at: new Date().toISOString() };
        state.held[who] = held;
        return json({ status: "attributed", ...held });
      }
      if (rpc === "admin_creator_payouts") {
        if (who !== "admin") return refused();
        state.statementsAsked.push(String(body.p_quarter_start));
        // The real function lists every creator for every quarter, at zero when nothing happened in it.
        return json(STATEMENTS[String(body.p_quarter_start)] ?? STATEMENTS["2026-10-01"].map(row => ({
          ...row, ...balances, subscribers: 0, payments_usd: 0, refunds_usd: 0, settled_proceeds_usd: 0, held_proceeds_usd: 0, payable_usd: 0, held_usd: 0, unpriced_payments: 0, balance_usd: 0,
        })));
      }
      if (rpc === "admin_creator_partners") {
        if (who !== "admin") return refused();
        return json([
          { code: "SAMPLE", name: "Sample Creator", ...terms, subscribers: 37, created_at: "2026-12-02T18:00:00+00:00" },
          { code: "EXAMPLERESCUE", name: "Example Rescue", ...terms, subscribers: 4, created_at: "2026-12-02T18:00:00+00:00" },
        ]);
      }
      return json([]);
    });
  }
  return { state, serve };
}

async function signIn(page: Page, person: Person) {
  await page.addInitScript(() => localStorage.setItem("petwell.onboarded.v1", "true"));
  await page.goto("/account");
  await page.getByPlaceholder("you@example.com").fill(PEOPLE[person].email);
  await page.getByPlaceholder("Password", { exact: true }).fill("test-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
  await expect(page.getByRole("button", { name: /Add.*pet/i }).first()).toBeVisible();
}

const codeBox = (page: Page) => page.getByLabel(/^Creator code/);
const asksAbout = (state: { asked: string[] }, rpc: string) => state.asked.filter(path => path === `/rest/v1/rpc/${rpc}`).length;

test("a code typed at sign-up is checked before the account exists, travels with it, and is redeemed at the first sign-in", async ({ page, context }) => {
  const { state, serve } = standIn();
  await serve(context);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem("petwell.onboarded.v1", "true"));

  await page.goto("/account");
  // Signing in is not where a code is entered.
  await expect(page.getByPlaceholder("Password", { exact: true })).toBeVisible();
  await expect(codeBox(page)).toHaveCount(0);

  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(codeBox(page)).toBeVisible();
  await expect(page.getByText("If you subscribe to Petwell Pro, Petwell shares part of what you pay with them. Your price stays the same.", { exact: false })).toBeVisible();
  await page.getByPlaceholder("you@example.com").fill(PEOPLE.newcomer.email);
  await page.getByPlaceholder("At least 8 characters").fill("test-password");

  // A mistyped code is caught on the form. No account is made with it.
  await codeBox(page).fill("sampel");
  await page.getByRole("button", { name: "Create account", exact: true }).last().click();
  await expect(page.getByRole("alert").filter({ hasText: "We don’t recognise that code." })).toBeVisible();
  expect(state.signups).toEqual([]);
  expect(state.checks).toContain("SAMPEL");

  // Something that could not be a code is caught without asking the server.
  const checksSoFar = state.checks.length;
  await codeBox(page).fill("o!");
  await page.getByRole("button", { name: "Create account", exact: true }).last().click();
  await expect(page.getByRole("alert").filter({ hasText: "A creator code is 3 to 20 letters and numbers." })).toBeVisible();
  expect(state.signups).toEqual([]);
  expect(state.checks.length).toBe(checksSoFar);

  // The real code, typed loosely. Leaving the box says whose it is.
  await codeBox(page).fill(" sample ");
  await page.getByPlaceholder("you@example.com").click();
  await expect(page.getByText("That is Sample Creator’s code.", { exact: true })).toBeVisible();
  await expect(page.getByText("We don’t recognise that code.", { exact: false })).toHaveCount(0);

  await page.getByRole("button", { name: "Create account", exact: true }).last().click();
  await expect(page.getByText(/Check your inbox and spam folder/)).toBeVisible();
  expect(state.signups).toEqual([{ email: PEOPLE.newcomer.email, data: { creator_code: "SAMPLE" } }]);
  // Nothing is redeemed yet: there is no signed-in account to redeem it for.
  expect(state.redeems).toEqual([]);

  // The address is confirmed and the person signs in. The code is redeemed then, once, and stops waiting.
  await page.getByRole("button", { name: "Sign in", exact: true }).first().click();
  await page.getByPlaceholder("you@example.com").fill(PEOPLE.newcomer.email);
  await page.getByPlaceholder("Password", { exact: true }).fill("test-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
  await expect.poll(() => state.redeems).toEqual([{ who: "newcomer", code: "SAMPLE" }]);
  await expect.poll(() => state.metadataWrites).toEqual([{ creator_code: null }]);
  expect(state.held.newcomer?.code).toBe("SAMPLE");

  // The Pro screen says which code the account holds, and offers no way to change it.
  await page.goto("/premium");
  await expect(page.getByText(/You joined with Sample Creator \(code SAMPLE\)\./)).toBeVisible();
  await expect(page.getByText(/A creator code can’t be changed once it has been entered\./)).toBeVisible();
  await expect(codeBox(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add code" })).toHaveCount(0);

  // Coming back to the app does not redeem anything again.
  await page.reload();
  await expect(page.getByText(/You joined with Sample Creator \(code SAMPLE\)\./)).toBeVisible();
  expect(state.redeems).toEqual([{ who: "newcomer", code: "SAMPLE" }]);
  expect(state.metadataWrites).toEqual([{ creator_code: null }]);
  expect(errors).toEqual([]);
});

test("an account without a code can enter one on the Pro screen, and the first one stays", async ({ page, context }) => {
  const { state, serve } = standIn();
  await serve(context);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await signIn(page, "member");
  // Nothing was typed at sign-up, so signing in redeems nothing.
  expect(state.redeems).toEqual([]);

  await page.goto("/premium");
  await expect(page.getByText("Pro plans are not available yet")).toBeVisible();
  await expect(codeBox(page)).toBeVisible();
  const add = page.getByRole("button", { name: "Add code" });
  await expect(add).toBeDisabled();

  // Too short to be a code: said at once, and the server is not asked.
  await codeBox(page).fill("ab");
  await add.click();
  await expect(page.getByRole("alert").filter({ hasText: "A creator code is 3 to 20 letters and numbers." })).toBeVisible();
  expect(state.redeems).toEqual([]);

  // A code nobody has.
  await codeBox(page).fill("nosuchcode");
  await add.click();
  await expect(page.getByRole("alert").filter({ hasText: "We don’t recognise that code." })).toBeVisible();
  await expect(codeBox(page)).toHaveValue("nosuchcode");
  expect(state.held.member).toBeUndefined();

  // The connection drops. What was typed stays, and the message says to try again.
  state.reachable = false;
  await codeBox(page).fill("Example Rescue");
  await add.click();
  await expect(page.getByRole("alert").filter({ hasText: "Couldn’t check that code. Check your connection and try again." })).toBeVisible();
  await expect(codeBox(page)).toHaveValue("Example Rescue");
  expect(state.held.member).toBeUndefined();

  state.reachable = true;
  await add.click();
  await expect(page.getByText(/You joined with Example Rescue \(code EXAMPLERESCUE\)\./)).toBeVisible();
  await expect(codeBox(page)).toHaveCount(0);
  expect(state.held.member?.code).toBe("EXAMPLERESCUE");

  await page.reload();
  await expect(page.getByText(/You joined with Example Rescue \(code EXAMPLERESCUE\)\./)).toBeVisible();
  await expect(codeBox(page)).toHaveCount(0);
  expect(state.redeems.filter(redeem => redeem.code === "EXAMPLERESCUE")).toHaveLength(1);
  expect(errors).toEqual([]);
});

test("a code redeemed somewhere else in the meantime is the one that stays, and the screen says so", async ({ page, context }) => {
  const { state, serve } = standIn();
  await serve(context);
  await signIn(page, "member");
  // Redeemed on another phone a moment ago. This one still believes the account has no code.
  state.held.member = { code: "SAMPLE", name: "Sample Creator", attributed_at: "2026-12-02T18:00:00+00:00" };
  state.mineIsStale = true;

  await page.goto("/premium");
  await codeBox(page).fill("examplerescue");
  await page.getByRole("button", { name: "Add code" }).click();
  await expect(page.getByText("Your account already has a creator code: Sample Creator (SAMPLE). The first code entered is the one that stays.", { exact: true })).toBeVisible();
  await expect(page.getByText(/You joined with Sample Creator \(code SAMPLE\)\./)).toBeVisible();
  await expect(page.getByText(/Example Rescue/)).toHaveCount(0);
  expect(state.held.member.code).toBe("SAMPLE");
});

test("a server that has not been given creator codes shows no code box anywhere, and sign-up still works", async ({ page, context }) => {
  const { state, serve } = standIn();
  state.released = false;
  await serve(context);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem("petwell.onboarded.v1", "true"));

  await page.goto("/account");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByPlaceholder("At least 8 characters")).toBeVisible();
  // The app has asked, and been told there is no such thing here.
  await expect.poll(() => asksAbout(state, "check_creator_code")).toBeGreaterThan(0);
  await expect(codeBox(page)).toHaveCount(0);
  await expect(page.getByText(/creator code/i)).toHaveCount(0);

  await page.getByPlaceholder("you@example.com").fill(PEOPLE.member.email);
  await page.getByPlaceholder("At least 8 characters").fill("test-password");
  await page.getByRole("button", { name: "Create account", exact: true }).last().click();
  await expect(page.getByText(/Check your inbox and spam folder/)).toBeVisible();
  expect(state.signups).toEqual([{ email: PEOPLE.member.email, data: {} }]);

  await signIn(page, "member");
  await page.goto("/premium");
  await expect(page.getByText("Pro plans are not available yet")).toBeVisible();
  await expect.poll(() => asksAbout(state, "my_creator_code")).toBeGreaterThan(0);
  await expect(page.getByText(/creator code/i)).toHaveCount(0);
  expect(state.redeems).toEqual([]);
  expect(state.metadataWrites).toEqual([]);
  expect(errors).toEqual([]);
});

test("an admin reads each quarter's statement and exports it, and nobody else can", async ({ page, context }) => {
  const { state, serve } = standIn();
  await serve(context);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  // 15 February 2027, mid-morning in UTC. In California it is the same day; the quarter is counted in UTC either way.
  await page.clock.setFixedTime(new Date("2027-02-15T12:00:00Z"));

  await signIn(page, "admin");
  // Opened by its address, as a browser reload does: the admin rows must still be there once the session has loaded.
  await page.goto("/settings");
  await page.getByText("Creator codes & payouts", { exact: true }).click();
  await expect(page).toHaveURL(/\/admin-creators$/);

  // In the open quarter, refund debt carries forward on the creator's balance.
  await expect(page.getByRole("heading", { name: "January to March 2027" })).toBeVisible();
  await expect(page.getByText("The quarter remains on hold through May 1, 2027.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Later quarter" })).toBeDisabled();
  const total = (label: string) => page.getByText(label, { exact: true }).locator("xpath=following-sibling::*[1]");
  await expect(total("Positive balances, all creators")).toHaveText("$0.00");
  await expect(total("Offset against future earnings")).toHaveText("$2.13");
  await expect(total("On hold, all creators")).toHaveText("$8.75");

  // The quarter before, which closed on 31 January.
  await page.getByRole("button", { name: "Earlier quarter" }).click();
  await expect(page.getByRole("heading", { name: "October to December 2026" })).toBeVisible();
  await expect(page.getByText("Hold ended on January 31, 2027. Reconcile the statement with store reports before paying.", { exact: true })).toBeVisible();
  await expect(total("Positive balances, all creators")).toHaveText("$15.13");
  await expect(total("On hold, all creators")).toHaveText("$0.00");
  expect(state.statementsAsked).toEqual(["2027-01-01", "2026-10-01"]);

  const sample = page.getByText("Sample Creator", { exact: true }).locator("xpath=ancestor::*[.//*[text()='Accounts that entered this code']][1]");
  await expect(sample).toContainText("New referrals earn 25% of proceeds for 12 months, with a 30-day hold.");
  const sampleFigure = (label: string) => sample.getByText(label, { exact: true }).locator("xpath=following-sibling::*[1]");
  await expect(sampleFigure("Remaining balance")).toHaveText("$6.38");
  await expect(sampleFigure("Paying subscribers this quarter")).toHaveText("2");
  await expect(sampleFigure("Payments")).toHaveText("$40.00");
  await expect(sampleFigure("Refunds")).toHaveText("-$10.00");
  await expect(sampleFigure("Accounts that entered this code")).toHaveText("37");

  // A payment the store reported no proceeds for is pointed out. It is not quietly paid at zero.
  await expect(page.getByText("1 payment has no proceeds on file.", { exact: true })).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export this quarter (.csv)" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("petwell-creator-payouts-2026-10-01.csv");
  const lines = (await readFile(await download.path(), "utf8")).trimEnd().split("\r\n");
  expect(lines).toHaveLength(3);
  expect(lines[0]).toMatch(/^Quarter,Creator,Code,New referral share \(%\),Paying subscribers,Payments \(USD\),Refunds \(USD\)/);
  expect(lines[1]).toBe("October to December 2026,Sample Creator,SAMPLE,25,2,40.00,-10.00,0.00,25.50,0.00,6.38,0.00,0.00,0.00,6.38,0,0,2027-02-15T12:00:00.000Z");
  expect(lines[2]).toBe("October to December 2026,Example Rescue,EXAMPLERESCUE,25,2,59.99,0.00,0.00,35.00,0.00,8.75,0.00,0.00,0.00,8.75,1,0,2027-02-15T12:00:00.000Z");

  // A past quarter with no remaining balance.
  await page.getByRole("button", { name: "Earlier quarter" }).click();
  await expect(page.getByRole("heading", { name: "July to September 2026" })).toBeVisible();
  await expect(page.getByText("Hold ended on October 31, 2026. Reconcile the statement with store reports before paying.", { exact: true })).toBeVisible();
  await expect(total("Positive balances, all creators")).toHaveText("$0.00");
  await expect(page.getByText(/no proceeds on file/)).toHaveCount(0);
  await page.getByRole("button", { name: "Later quarter" }).click();
  await expect(page.getByRole("heading", { name: "October to December 2026" })).toBeVisible();

  // Back to the present, and no further.
  await page.getByRole("button", { name: "Later quarter" }).click();
  await expect(page.getByRole("heading", { name: "January to March 2027" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Later quarter" })).toBeDisabled();
  expect(errors).toEqual([]);
});

test("someone who is not an admin has no link to the statement, and the screen turns them away without asking for it", async ({ page, context }) => {
  const { state, serve } = standIn();
  await serve(context);
  await signIn(page, "member");
  await page.goto("/settings");
  await expect(page.getByText("Export all my data", { exact: true })).toBeVisible();
  // The admin check has been answered by now, and the answer was no.
  await expect.poll(() => state.asked.filter(path => path === "/rest/v1/profiles").length).toBeGreaterThan(0);
  await expect(page.getByText("Creator codes & payouts", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Data quality & review queue", { exact: true })).toHaveCount(0);
  await page.goto("/admin-creators");
  await expect(page.getByText("This area is for Petwell admins only.", { exact: true })).toBeVisible();
  expect(asksAbout(state, "admin_creator_payouts")).toBe(0);
  expect(asksAbout(state, "admin_creator_partners")).toBe(0);
});

test("the statement screen says so when the server has not been given creator codes", async ({ page, context }) => {
  const { state, serve } = standIn();
  state.released = false;
  await serve(context);
  await signIn(page, "admin");
  await page.goto("/admin-creators");
  await expect(page.getByText("Creator codes are not set up on this server yet.", { exact: true })).toBeVisible();
});

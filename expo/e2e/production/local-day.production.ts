import { expect, test, type BrowserContext, type Page } from "@playwright/test";

/**
 * "Today" is the day on the phone, in the production web build.
 *
 * The browser is put in California at 8:30 in the evening on December 1, when
 * the UTC clock already reads December 2. A log made then belongs to December
 * 1, and Home, the Timeline and the day's care tasks all have to mean December
 * 1 by "today". Then the clock is moved past midnight in California, and all
 * three have to move on together.
 *
 * Runs for a cat and for a dog, against a stand-in for the backend.
 */

test.use({ timezoneId: "America/Los_Angeles" });

const API = "https://petwell-test.supabase.co";
/** 8:30 pm on December 1 in California. */
const EVENING = "2026-12-02T04:30:00Z";
/** Half a minute past midnight on December 2 in California. */
const AFTER_MIDNIGHT = "2026-12-02T08:00:30Z";
const owner = {
  id: "f0000000-0000-4000-8000-000000000001", email: "owner@example.invalid", aud: "authenticated", role: "authenticated",
  email_confirmed_at: "2026-11-01T00:00:00Z", app_metadata: {}, user_metadata: {}, created_at: "2026-11-01T00:00:00Z",
};
const PETS = {
  cat: { id: "f0000000-0000-4000-8000-0000000000c1", name: "Miso", species: "cat", breed: "Domestic shorthair", age_years: 6, weight_lb: 9 },
  dog: { id: "f0000000-0000-4000-8000-0000000000d1", name: "Scout", species: "dog", breed: "Beagle", age_years: 6, weight_lb: 24 },
} as const;

interface EventRow { id: string; pet_id: string; category: string; title: string; detail: string | null; value: number | null; urgency: string | null; event_date: string; event_time: string | null }
interface Occurrence { schedule_id: string; kind: string; title: string; instructions: string | null; amount: string | null; scheduled_at: string; completed_at: string | null }

function standIn(species: keyof typeof PETS) {
  const pet = PETS[species];
  const state = {
    events: [
      { id: "f0000000-0000-4000-8000-00000000e001", pet_id: pet.id, category: "food", title: "Breakfast: usual food", detail: null, value: null, urgency: null, event_date: "2026-12-01", event_time: "7:40a" },
      { id: "f0000000-0000-4000-8000-00000000e002", pet_id: pet.id, category: "food", title: "Dinner: usual food", detail: null, value: null, urgency: null, event_date: "2026-11-30", event_time: "6:10p" },
    ] as EventRow[],
    // Three tasks. On the phone's calendar the first two are today's; by the
    // UTC date the second and third would be.
    occurrences: [
      { schedule_id: "f0000000-0000-4000-8000-0000000000b1", kind: "meal", title: "Breakfast", instructions: null, amount: null, scheduled_at: "2026-12-01T16:00:00+00:00", completed_at: null }, // 8 am Dec 1
      { schedule_id: "f0000000-0000-4000-8000-0000000000b2", kind: "med", title: "Evening tablet", instructions: null, amount: "1 tablet", scheduled_at: "2026-12-02T06:00:00+00:00", completed_at: null }, // 10 pm Dec 1
      { schedule_id: "f0000000-0000-4000-8000-0000000000b1", kind: "meal", title: "Breakfast", instructions: null, amount: null, scheduled_at: "2026-12-02T16:00:00+00:00", completed_at: null }, // 8 am Dec 2
    ] as Occurrence[],
    // Made at 7 pm on December 1 in California, which the database stores as 3 am UTC on the 2nd.
    checks: [{ id: "f0000000-0000-4000-8000-0000000000a1", urgency: "green", created_at: "2026-12-02T03:00:00.123456+00:00", symptom_sessions: { concern_label: "Vomiting" } }],
    /** What the app sent when it saved a log. */
    saved: [] as { date: string; time: string; title: string; category: string }[],
    /** Every day's worth of care tasks the app asked for. */
    ranges: [] as { after: string; before: string }[],
    /** How far back the app asked for symptom checks. */
    checksSince: [] as string[],
  };

  async function serve(context: BrowserContext) {
    await context.route(`${API}/**`, async route => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname;
      const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

      if (path === "/auth/v1/token") return json({ access_token: "owner-session", token_type: "bearer", expires_in: 3600, refresh_token: "owner-refresh", user: owner });
      if (path === "/auth/v1/user") return json(owner);
      if (path === "/rest/v1/profiles") return json({});
      if (path === "/rest/v1/pet_profiles") {
        return json([{ ...pet, owner_id: owner.id, status: "stable", status_note: "Stable", created_at: "2026-11-01T00:00:00Z", pet_conditions: [], pet_allergies: [] }]);
      }
      if (path === "/rest/v1/timeline_events") return json([...state.events].sort((a, b) => b.event_date.localeCompare(a.event_date)));
      if (path === "/rest/v1/triage_results") {
        const since = (url.searchParams.get("created_at") ?? "").replace(/^gte\./, "");
        state.checksSince.push(since);
        return json(state.checks.filter(check => new Date(check.created_at.replace(/(\.\d{3})\d+/, "$1")).getTime() >= new Date(since).getTime()));
      }
      if (path === "/rest/v1/rpc/list_care_schedule_occurrences") {
        const body = request.postDataJSON() as { p_after: string; p_before: string };
        state.ranges.push({ after: body.p_after, before: body.p_before });
        const [after, before] = [new Date(body.p_after).getTime(), new Date(body.p_before).getTime()];
        return json(state.occurrences.filter(item => {
          const at = new Date(item.scheduled_at).getTime();
          return at >= after && at < before;
        }));
      }
      if (path === "/rest/v1/rpc/add_timeline_event") {
        const { entry } = request.postDataJSON() as { entry: { date: string; time: string; title: string; category: string; detail?: string; value?: number } };
        state.saved.push({ date: entry.date, time: entry.time, title: entry.title, category: entry.category });
        const row: EventRow = {
          id: `f0000000-0000-4000-8000-00000000e1${String(state.saved.length).padStart(2, "0")}`, pet_id: pet.id, category: entry.category, title: entry.title,
          detail: entry.detail ?? null, value: entry.value ?? null, urgency: null, event_date: entry.date, event_time: entry.time,
        };
        state.events.push(row);
        return json(row);
      }
      return json([]);
    });
  }
  return { pet, state, serve };
}

async function signIn(page: Page, name: string) {
  // The date is fixed; timers still run.
  await page.clock.setFixedTime(new Date(EVENING));
  await page.addInitScript(() => localStorage.setItem("petwell.onboarded.v1", "true"));
  await page.goto("/account");
  await page.getByPlaceholder("you@example.com").fill(owner.email);
  await page.getByPlaceholder("Password", { exact: true }).fill("test-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
  await expect(page.getByTestId("pet-switcher").filter({ visible: true }).first()).toContainText(name);
  await page.goto("/");
  await expect(page.getByTestId("home-status-line")).toBeVisible();
}

/** Save a stool log from Home, and land on the Timeline as the app does. */
async function logStool(page: Page, name: string) {
  await page.getByRole("tab", { name: /Today/ }).or(page.getByRole("link", { name: /Today/ })).first().click();
  await page.getByRole("button", { name: `Log something for ${name}` }).click();
  await page.getByTestId("log-kind-stool").click();
  await page.getByTestId("log-save").click();
  await expect(page).toHaveURL(/\/timeline$/);
}

/** The block of the Timeline under one day's heading. */
const dayOf = (page: Page, heading: string) => page.getByText(heading, { exact: true }).filter({ visible: true }).locator("xpath=..");

for (const species of ["cat", "dog"] as const) {
  test(`${species}: an evening log in California is filed under today, and Home, the Timeline and the day's tasks agree`, async ({ page, context }) => {
    const { pet, state, serve } = standIn(species);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await serve(context);
    await signIn(page, pet.name);

    // Home: today's tasks are the two that fall on December 1 here, and the
    // symptom check made at 7 pm is dated the 1st, not the 2nd.
    const status = page.getByTestId("home-status-line");
    const feed = page.getByTestId("home-feed");
    await expect(status).toHaveText(`Still learning ${pet.name}’s baseline.Symptom check Dec 1: Vomiting, monitor at home; 0 of 2 care tasks done today.`);
    await expect(feed.getByRole("checkbox")).toHaveCount(2);
    await expect(feed.getByRole("checkbox", { name: /^Evening tablet, 10:00/ })).toBeVisible();
    // The day asked for is midnight to midnight in California, which is 8 am to 8 am UTC.
    expect(state.ranges.at(-1)).toEqual({ after: "2026-12-01T08:00:00.000Z", before: "2026-12-02T08:00:00.000Z" });
    // Symptom checks are asked for from the start of the day fourteen days back, here.
    expect(state.checksSince.at(-1)).toBe("2026-11-17T08:00:00.000Z");

    // Log something now. It is sent with today's date here, December 1.
    await logStool(page, pet.name);
    expect(state.saved).toHaveLength(1);
    expect(state.saved[0].date).toBe("2026-12-01");
    expect(state.saved[0].time).toMatch(/^8:30p$/);

    // The Timeline files it under Today, with this morning's breakfast. The day
    // is not called tomorrow's date, and this morning is not called yesterday.
    const today = dayOf(page, "Today · December 1");
    await expect(today).toContainText(state.saved[0].title);
    await expect(today).toContainText("Breakfast: usual food");
    await expect(dayOf(page, "Yesterday · November 30")).toContainText("Dinner: usual food");
    await expect(page.getByText(/December 2/)).toHaveCount(0);
    await expect(page.getByText("Yesterday · December 1", { exact: true })).toHaveCount(0);

    // Home lists it under the same date.
    await page.goto("/");
    await expect(feed.getByRole("button", { name: `${state.saved[0].title}, Dec 1` })).toBeVisible();

    // Midnight passes in California. Coming back to the app is enough for it to notice.
    await page.clock.setFixedTime(new Date(AFTER_MIDNIGHT));
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));

    // Home's day moves on: one task today, the breakfast at 8 am on the 2nd.
    await expect(status).toHaveText(`Still learning ${pet.name}’s baseline.Symptom check Dec 1: Vomiting, monitor at home; 0 of 1 care tasks done today.`);
    expect(state.ranges.at(-1)).toEqual({ after: "2026-12-02T08:00:00.000Z", before: "2026-12-03T08:00:00.000Z" });

    // A log made now is December 2's, and the Timeline has moved the 1st to Yesterday.
    await logStool(page, pet.name);
    expect(state.saved).toHaveLength(2);
    expect(state.saved[1].date).toBe("2026-12-02");
    await expect(dayOf(page, "Today · December 2")).toContainText(state.saved[1].title);
    const yesterday = dayOf(page, "Yesterday · December 1");
    await expect(yesterday).toContainText("Breakfast: usual food");
    await expect(page.getByText("Today · December 1", { exact: true })).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

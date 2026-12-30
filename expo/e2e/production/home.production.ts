import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { computeHealthScore } from "../../lib/health/score";

/**
 * Home in the production web build, against a stand-in for the backend.
 *
 * The layout is the pets, three shortcuts, then one feed that opens with the
 * status line. These tests hold the screen to what that line promises: it says
 * only what the pet's records support, logged areas replace the numeric grade, what could not be read is said or left out and never
 * guessed, and nothing on the screen is selling anything. Each runs for a cat
 * and for a dog.
 *
 * The clock is fixed so that dates in the line can be asserted exactly.
 */

test.use({ timezoneId: "UTC" });

const API = "https://petwell-test.supabase.co";
const NOW = "2026-12-01T15:00:00Z";
const TODAY = "2026-12-01";
const owner = {
  id: "f0000000-0000-4000-8000-000000000001", email: "owner@example.invalid", aud: "authenticated", role: "authenticated",
  email_confirmed_at: "2026-11-01T00:00:00Z", app_metadata: {}, user_metadata: {}, created_at: "2026-11-01T00:00:00Z",
};
const PETS = {
  cat: { id: "f0000000-0000-4000-8000-0000000000c1", name: "Miso", species: "cat", breed: "Domestic shorthair", age_years: 6, weight_lb: 9 },
  dog: { id: "f0000000-0000-4000-8000-0000000000d1", name: "Scout", species: "dog", breed: "Beagle", age_years: 6, weight_lb: 24 },
} as const;
type Species = keyof typeof PETS;
const other = (species: Species): Species => (species === "cat" ? "dog" : "cat");

interface EventRow { image_path?:string; ref_id?: string; id: string; pet_id: string; category: string; title: string; detail: string | null; value: number | null; urgency: string | null; event_date: string; event_time: string | null }
interface Occurrence { schedule_id: string; kind: string; title: string; instructions: string | null; amount: string | null; scheduled_at: string; completed_at: string | null }
interface Check { id: string; urgency: string; created_at: string; symptom_sessions: { concern_label: string } | null }
/** A saved score: its day, its number, and the coverage it rested on. */
interface SavedScore { generated_at: string; overall: number; confidence: "low" | "medium" | "high" | null }

const SELLING = /\b(upgrade|premium|subscribe|subscription|sponsored|affiliate|free trial|discount|coming soon|pay-to-rank|trusted picks|petwell pro|go pro|limited time|new feature|unlock|telehealth)\b/i;

function standIn(first: Species) {
  const order = [first, other(first)];
  const empty = () => ({ events: [] as EventRow[], occurrences: [] as Occurrence[], checks: [] as Check[], history: [] as SavedScore[] });
  const state = {
    pets: { cat: empty(), dog: empty() },
    /** False: the timeline, the schedules or the symptom checks cannot be read. */
    timelineUp: true,
    medicationsUp: true,medicated:false,medSchedule:false,
    allergies: [] as string[],
    schedulesUp: true,
    checksUp: true,
    completionsUp: true,
    completed: [] as { p_schedule_id: string; p_scheduled_at: string }[],
    asked: [] as string[],
  };
  const speciesOf = (petId: string | null | undefined) => (Object.keys(PETS) as Species[]).find(s => PETS[s].id === petId) ?? null;
  let nextId = 0;
  const event = (species: Species, category: string, event_date: string, title: string, value: number | null = null, more: Partial<EventRow> = {}): EventRow =>
    ({ id: `f0000000-0000-4000-8000-00000000e${String(++nextId).padStart(3, "0")}`, pet_id: PETS[species].id, category, title, detail: null, value, urgency: null, event_date, event_time: "09:00", ...more });

  async function serve(context: BrowserContext) {
    await context.route(`${API}/**`, async route => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname;
      state.asked.push(path);
      const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
      // A 500, not a 503: the backend client retries a 503 on its own for about
      // 35 seconds before the app hears of it, which is true to life and too slow for a test.
      const down = () => json({ message: "Internal error" }, 500);
      const petFilter = (url.searchParams.get("pet_id") ?? "").replace(/^eq\./, "");

      if (path === "/auth/v1/token") return json({ access_token: "owner-session", token_type: "bearer", expires_in: 3600, refresh_token: "owner-refresh", user: owner });
      if (path === "/auth/v1/user") return json(owner);
      if (path === "/rest/v1/profiles") return json({});
      if (path === "/rest/v1/pet_profiles") {
        return json(order.map((species, index) => ({
          ...PETS[species], owner_id: owner.id, status: "stable", status_note: "Stable", created_at: `2026-11-0${index + 1}T00:00:00Z`, pet_conditions: [], pet_allergies: state.allergies.map(label=>({label})),
        })));
      }
      if(path==="/rest/v1/care_schedules") return json(state.medSchedule?[{active:true,kind:"med",title:"Test medication"}]:[]);
      if (path === "/rest/v1/pet_medications") return state.medicationsUp ? json(state.medicated?[{id:"test",name:"Test medication",status:"active"}]:[]) : down();
      if (path === "/rest/v1/rpc/add_timeline_event") {
        const {pet_id,entry}=request.postDataJSON();
        const species=speciesOf(pet_id);
        if (!species || (entry.refId && !state.pets[species].events.some(e=>e.id===entry.refId))) return down();
        const row=event(species,entry.category,entry.date,entry.title,null,{detail:entry.detail,ref_id:entry.refId});
        state.pets[species].events.unshift(row);
        return json(row);
      }
      if (path === "/rest/v1/timeline_events") {
        const species = speciesOf(petFilter);
        if (!state.timelineUp) return down();
        return json(species ? [...state.pets[species].events].sort((a, b) => b.event_date.localeCompare(a.event_date)) : []);
      }
      if (path === "/rest/v1/health_scores") {
        if (request.method() !== "GET") return json([], 201);
        const species = speciesOf(petFilter);
        // Newest first, as the app asks for it.
        return json(species ? [...state.pets[species].history].sort((a, b) => b.generated_at.localeCompare(a.generated_at)) : []);
      }
      if (path === "/rest/v1/triage_results") {
        const species = speciesOf(petFilter);
        if (!state.checksUp) return down();
        const since = (url.searchParams.get("created_at") ?? "").replace(/^gte\./, "");
        return json(species ? state.pets[species].checks.filter(check => !since || check.created_at >= since) : []);
      }
      if (path === "/rest/v1/rpc/list_care_schedule_occurrences") {
        if (!state.schedulesUp) return down();
        const species = speciesOf((request.postDataJSON() as { p_pet_id?: string }).p_pet_id);
        return json(species ? state.pets[species].occurrences : []);
      }
      if (path === "/rest/v1/rpc/complete_care_schedule") {
        if (!state.completionsUp) return down();
        const body = request.postDataJSON() as { p_schedule_id: string; p_scheduled_at: string };
        state.completed.push(body);
        for (const pet of Object.values(state.pets)) {
          for (const occurrence of pet.occurrences) {
            if (occurrence.schedule_id === body.p_schedule_id && occurrence.scheduled_at === body.p_scheduled_at) occurrence.completed_at = NOW;
          }
        }
        return json("f0000000-0000-4000-8000-000000000999");
      }
      return json([]);
    });
  }

  return { state, serve, event };
}

async function signIn(page: Page, name: string) {
  // The date is fixed; timers still run, so swipes settle and failed requests retry as they would on a phone.
  await page.clock.setFixedTime(new Date(NOW));
  await page.addInitScript(() => localStorage.setItem("petwell.onboarded.v1", "true"));
  await page.goto("/account");
  await page.getByPlaceholder("you@example.com").fill(owner.email);
  await page.getByPlaceholder("Password", { exact: true }).fill("test-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
  await expect(page.getByTestId("pet-switcher").filter({ visible: true }).first()).toContainText(name);
  await page.goto("/");
  await expect(page.getByTestId("home-status-line")).toBeVisible();
}

test("emergency phone numbers open offline without an account", async ({page,context})=>{
  await page.goto("/account");
  const open=page.getByRole("button",{name:"Emergency help",exact:true});
  await expect(open).toBeVisible();
  await context.setOffline(true);
  await open.click();
  await expect(page.getByText("(888) 426-4435",{exact:true})).toBeVisible();
  await expect(page.getByText("(855) 764-7661",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Close emergency help"}).click();
});

test("weekly goals persist with the selected pet and guide the seven-day report",async({page,context})=>{
  const {state,serve,event}=standIn("cat");
  state.pets.cat.events.push(event("cat","food",TODAY,"Changed food for Miso",null,{detail:"Food changed"}));
  state.pets.cat.events.push(event("cat","stool",TODAY,"Stool logged · 2/5",2));
  state.pets.dog.events.push(event("dog","food",TODAY,"Other pet entry",null,{detail:"Food changed"}));
  await serve(context);
  await signIn(page,"Miso");
  await page.getByText("Choose weekly goals for Miso").click();
  await page.getByRole("checkbox",{name:/Track digestion/}).click();
  await page.getByText("Save goals",{exact:true}).click();
  await expect(page.getByText("Focus entries on 1 of 7 days")).toBeVisible();
  await page.reload();
  await page.getByText("Open weekly report").click();
  const report=page.getByText(/Care goals · Track digestion/);
  await expect(report).toContainText("Changed food for Miso");
  await expect(report).toContainText("Which appetite");
  await expect(report).not.toContainText("Other pet entry");
});

test("food checks preserve warnings, recover and require a label receipt",async({page,context})=>{
  const {serve}=standIn("dog");
  await serve(context);
  let broken="product";
  let recalled=true;
  let failedSubmission=true;
  let productSpecies="dog";
  let writes=0;
  const id="b0000000-0000-4000-8000-000000000001";
  await context.route(API+"/rest/v1/**",route=>{
    const url=new URL(route.request().url());
    const table=url.pathname.split("/").pop();
    const ok=(json:unknown)=>route.fulfill({json});
    const fail=()=>route.fulfill({status:500,json:{message:"Simulated failure"}});
    if(table==="food_products") return ok([{id,brand_id:"b",name:"Test meal",species:productSpecies,
      food_brands:{id:"b",name:"Test kitchen"},product_type:"food",life_stage:"adult",
      aafco_statement:"Formulated to meet the AAFCO Dog Food Nutrient Profiles for adult maintenance."}]);
    if(table==="food_product_ingredients") return broken==="ingredients" ? fail() :
      ok([{product_id:id,position:1,food_ingredients:{name:"Chicken",category:"protein",ingredient_flags:[]}}]);
    if(table==="recall_events") {
      const byBrand=url.searchParams.has("brand_id");
      if(broken===(byBrand?"brand":"product"))return fail();
      return ok(recalled && !byBrand ? [{product_id:id,severity:"bad",reason:"Exact test lot",recall_date:TODAY}]:[]);
    }
    if(table==="food_scans" || table==="food_scores"){writes++;return ok({id});}
    if(table==="ocr_label_submissions") return failedSubmission ? fail() : ok({id});
    return route.fallback();
  });
  await signIn(page,"Scout");
  const result="/food-result?productId="+id+"&raw=Test%20label";
  await page.goto(result);
  for (const [target,next] of [["product recalls","brand"],["brand recalls","ingredients"],["ingredient list",""]]){
    await expect(page.getByText("Food suggestions paused")).toBeVisible();
    await expect(page.getByText("Couldn’t check "+target,{exact:false})).toBeVisible();
    if(target!=="product recalls")await expect(page.getByText(/Recall on file · Exact test lot/)).toBeVisible();
    await expect(page.getByText("Score breakdown")).toHaveCount(0);
    await expect(page.getByText("Save to food log")).toHaveCount(0);
    expect(writes).toEqual(0);
    broken=next;
    await page.getByRole("button",{name:"Retry",exact:true}).click();
  }
  await expect(page.getByText("Avoid for this pet",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Submit this label for review"}).click();
  await expect(page.getByText(/Couldn’t confirm submission/)).toBeVisible();
  await expect(page.getByText(/Submitted for review/)).toHaveCount(0);
  failedSubmission=false;
  await page.getByRole("button",{name:"Retry label submission"}).click();
  await expect(page.getByText(/Submitted for review/)).toBeVisible();
  recalled=false;
  productSpecies="cat";
  await page.reload();
  await expect(page.getByText(/does not match the selected pet/)).toBeVisible();
  await expect(page.getByText("Score breakdown")).toHaveCount(0);
});

/** The score the app must show for these rows: the app's own function, on the same inputs. */
function expectedScore(species: Species, events: EventRow[]) {
  const pet = PETS[species];
  return computeHealthScore(
    { name: pet.name, species, weightLb: pet.weight_lb, ageYears: pet.age_years, conditions: [] },
    events.map(row => ({ category: row.category, date: row.event_date, title: row.title, detail: row.detail ?? undefined, value: row.value ?? undefined })),
    undefined, TODAY,
  );
}

test("Settings is available before adding a pet", async ({ page, context }) => {
  await standIn("dog").serve(context);
  await signIn(page, PETS.dog.name);
  await context.route(`${API}/rest/v1/pet_profiles**`, route => route.fulfill({ json: [] }));
  await page.setViewportSize({ width: 320, height: 568 });
  await page.reload();
  await expect(page.getByText("Add your first pet", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page).toHaveURL(/\/settings$/);
});

for (const species of ["cat", "dog"] as const) {
  const pet = PETS[species];
  const second = PETS[other(species)];

  test(species + " · production hides the Devices preview and shows the published privacy disclosures", async ({ page, context }) => {
    const { serve } = standIn(species);
    await serve(context);
    await signIn(page, pet.name);
    await page.getByText("Records", { exact: true }).first().click();
    await expect(page).toHaveURL(/\/records$/);
    await expect(page.getByText("Add record", { exact: true })).toBeVisible();
    await expect(page.getByText(/^Devices( \(preview\))?$/i)).toHaveCount(0);
    await page.getByRole("button", { name: "Settings", exact: true }).filter({ visible: true }).first().click();
    await expect(page).toHaveURL(/\/settings$/);
    const privacy = page.getByText("Privacy policy", { exact: true });
    await expect(privacy).toBeVisible();
    await expect(page.getByText(/Connected devices/i)).toHaveCount(0);
    await privacy.click();
    await expect(page).toHaveURL(/\/privacy-policy$/);
    await expect(page.getByText(/^Referral links and creator codes are optional/)).toBeVisible();
    await expect(page.getByText(/^RevenueCat uses your purchase history and country/)).toBeVisible();

    // An old link must not expose the sample device switches either.
    await page.goto("/devices");
    await expect(page.getByText(/Wearable syncing isn't available/)).toBeVisible();
    await expect(page.getByRole("switch")).toHaveCount(0);
    await expect(page.getByText("PREVIEW", { exact: true })).toHaveCount(0);
  });

  test(`${species}: home is the pets, three shortcuts, the status line and the feed, and sells nothing`, async ({ page, context }) => {
    const { serve } = standIn(species);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    await serve(context);
    await signIn(page, pet.name);

    // A pet with nothing recorded: the line says it is still learning, and no number stands in for a score.
    const status = page.getByTestId("home-status-line");
    await expect(status).toHaveText(`Still learning ${pet.name}’s baseline.No care tasks today.`);
    await expect(status).not.toContainText(/\d/);
    await expect(page.getByText("/ 100")).toHaveCount(0);
    const feed = page.getByTestId("home-feed");
    await expect(feed.getByText("Set a schedule for meals or medications.", { exact: true }).last()).toBeVisible();
    await expect(feed.getByText(`Nothing in ${pet.name}’s record yet.`)).toBeVisible();

    // Top to bottom: the pets, the three shortcuts in order, then the feed that opens with the status line.
    const top = async (testId: string) => (await page.getByTestId(testId).boundingBox())!.y;
    const order = [await top("pet-switcher"), await top("home-shortcut-medical-id"), await top("home-status-line")];
    expect(order[0]).toBeLessThan(order[1]);
    expect(order[1]).toBeLessThan(order[2]);
    const shortcuts = page.locator('[data-testid^="home-shortcut-"]');
    await expect(shortcuts).toHaveText(["Medical ID", "Scan a symptom", "Ask Petwell"]);
    const across = await shortcuts.evaluateAll(nodes => nodes.map(node => Math.round(node.getBoundingClientRect().x)));
    expect([...across].sort((a, b) => a - b)).toEqual(across);
    expect(await page.getByTestId("home-feed").locator(":scope > *").first().getAttribute("data-testid")).toBe("home-status-line");

    // The selected pet is the large one, and it is named.
    const carousel = page.getByTestId("pet-switcher");
    await expect(carousel).toContainText(pet.name);
    await expect(carousel).toContainText(species === "cat" ? "Cat" : "Dog");
    await expect(carousel).not.toContainText(second.name);
    await expect(page.getByRole("button", { name: `${pet.name}, selected` })).toBeVisible();
    await expect(page.getByRole("button", { name: `Switch to ${second.name}` })).toBeVisible();

    // Nothing on the screen is an advertisement, an upsell or an announcement.
    const words = await page.locator("body").innerText();
    expect(words.match(SELLING)?.[0]).toBeUndefined();
    for (const gone of [/Quick actions/, /Integrative care/, /Smart insight/, /Health Score/, /HEALTH STATUS/, /care items? today/]) {
      await expect(page.getByText(gone)).toHaveCount(0);
    }

    // The line opens the score breakdown, which says the same thing: not enough to score.
    await status.click();
    await expect(page).toHaveURL(/\/health-score$/);
    await expect(page.getByText("Not enough data", { exact: true }).first()).toBeVisible();
    await page.goBack();

    // Each shortcut goes where it says.
    for (const [key, url] of [["medical-id", /\/medical-id$/], ["scan", /\/scan$/], ["ask", /\/ai-assistant$/]] as const) {
      await page.getByTestId(`home-shortcut-${key}`).click();
      await expect(page).toHaveURL(url);
      await page.goBack();
      await expect(status).toBeVisible();
    }

    // What used to sit on this screen is one tap away, not gone.
    await page.getByRole("button", { name: "All tools" }).click();
    await expect(page).toHaveURL(/\/tools$/);
    for (const tool of ["Medical ID", "Health history", "Health check-in", "Patterns", "Support plans", "Meal planner", "Treat audit", "Home check", "Programs", "Trusted picks", "Vet report", "Log food"]) {
      await expect(page.getByRole("button", { name: tool, exact: true })).toBeVisible();
    }
    await page.getByRole("button", { name: "Treat audit", exact: true }).click();
    await expect(page).toHaveURL(/\/treat-audit$/);
    await page.goBack();
    await page.goBack();

    // On the smallest phone the app supports, nothing sits on top of anything else:
    // the status line is whole, and the three shortcuts fit side by side.
    await page.setViewportSize({ width: 320, height: 568 });
    const settings = page.getByRole("button", { name: "Settings", exact: true });
    await expect(settings).toHaveText("Settings");
    const controls = await Promise.all(["All tools", `Log something for ${pet.name}`, "Reminders", "Settings"]
      .map(async id => ({ id, ...(await page.getByRole("button", { name: id, exact: true }).boundingBox())! })));
    for (const button of controls) {
      expect(button.width).toBeGreaterThanOrEqual(44);
      expect(button.height).toBeGreaterThanOrEqual(44);
    }
    // "pet-carousel", not "pet-switcher": the Scan tab, visited above, keeps its own switcher mounted.
    const boxes = await Promise.all(["pet-carousel", "home-shortcut-medical-id", "home-shortcut-scan", "home-shortcut-ask", "home-status-line"]
      .map(async id => ({ id, ...(await page.getByTestId(id).boundingBox())! })));
    boxes.push(...controls);
    const overlaps = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
      Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1;
    for (const box of boxes) {
      expect(box.x, `${box.id} starts on screen`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${box.id} ends on screen`).toBeLessThanOrEqual(320);
      for (const next of boxes) if (next !== box) expect(overlaps(box, next), `${box.id} and ${next.id}`).toBe(false);
    }
    expect(await status.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);

    await settings.click();
    await expect(page).toHaveURL(/\/settings$/);
    await page.getByRole("button", { name: /Petwell Pro/ }).click();
    await expect(page).toHaveURL(/\/premium$/);
    await expect(page.getByText(/Proposed 14-day free trial/)).toBeVisible();
    await expect(page.getByText(/Preview only\. Nothing starts or renews here/)).toBeVisible();
    await expect(page.getByRole("button", { name: /with Apple/ })).toHaveCount(0);
    await page.goBack();
    await page.goBack();

    // Logging is still one tap from home.
    await page.getByRole("button", { name: `Log something for ${pet.name}` }).click();
    await expect(page).toHaveURL(/\/log$/);
    expect(errors).toEqual([]);
  });

  test(`${species}: the status line states coverage, symptom checks and care exactly as recorded`, async ({ page, context }) => {
    const { state, serve, event } = standIn(species);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    const mine = state.pets[species];

    // Two logged systems: enough for a score, too thin for a trend.
    mine.events = [event(species, "stool", "2026-11-30", "Stool check", 8), event(species, "activity", "2026-11-29", "Evening walk", 6)];
    mine.history = [{ generated_at: "2026-11-24", overall: 12, confidence: "high" }];
    mine.checks = [
      { id: "f0000000-0000-4000-8000-0000000000a1", urgency: "green", created_at: "2026-11-28T10:00:00Z", symptom_sessions: { concern_label: "Vomiting" } },
      { id: "f0000000-0000-4000-8000-0000000000a2", urgency: "red", created_at: "2026-11-01T10:00:00Z", symptom_sessions: { concern_label: "Low energy" } }, // a month old
    ];
    mine.occurrences = [
      { schedule_id: "f0000000-0000-4000-8000-0000000000b1", kind: "med", title: "Morning tablet", instructions: "With food", amount: "1 tablet", scheduled_at: "2026-12-01T07:30:00Z", completed_at: "2026-12-01T07:41:00Z" },
      { schedule_id: "f0000000-0000-4000-8000-0000000000b2", kind: species === "cat" ? "litter" : "walk", title: species === "cat" ? "Check litter box" : "Daily walk", instructions: null, amount: null, scheduled_at: "2026-12-01T09:00:00Z", completed_at: null },
      { schedule_id: "f0000000-0000-4000-8000-0000000000b1", kind: "med", title: "Evening tablet", instructions: "With food", amount: "1 tablet", scheduled_at: "2026-12-01T19:30:00Z", completed_at: null },
    ];
    const due = species === "cat" ? "Check litter box" : "Daily walk";
    const low = expectedScore(species, mine.events);
    expect(low.overall).not.toBeNull();
    expect(low.confidence).toBe("low");

    await serve(context);
    await signIn(page, pet.name);
    const status = page.getByTestId("home-status-line");
    await expect(status).toHaveText(
      `${pet.name}’s check-in covers 2 logged areas.` +
      "Symptom check Nov 28: Vomiting, monitor at home; 1 of 3 care tasks done today.");

    // Today's care, in the order it falls due. The evening dose cannot be ticked off this afternoon.
    const feed = page.getByTestId("home-feed");
    const tasks = feed.getByRole("checkbox");
    await expect(tasks).toHaveCount(3);
    await expect(tasks.nth(0)).toHaveAccessibleName(/^Morning tablet, 7:30/);
    await expect(tasks.nth(0)).toBeChecked();
    await expect(tasks.nth(0)).toContainText("Done");
    await expect(tasks.nth(0)).toContainText("Prescribed dose · 1 tablet · With food");
    await expect(tasks.nth(1)).toHaveAccessibleName(new RegExp(`^${due}, 9:00`));
    await expect(tasks.nth(1)).not.toBeChecked();
    await expect(tasks.nth(1)).toBeEnabled();
    await expect(tasks.nth(2)).toHaveAccessibleName(/^Evening tablet, 7:30/);
    await expect(tasks.nth(2)).toBeDisabled();

    // A completion that fails says so and counts nothing.
    state.completionsUp = false;
    await tasks.nth(1).click();
    await expect(feed.getByRole("alert")).toHaveText("Couldn’t mark the task complete. Try again.");
    await expect(status).toContainText("1 of 3 care tasks done today.");
    expect(state.completed).toEqual([]);
    // One tap completes it through the schedule's own completion call, and the line follows.
    state.completionsUp = true;
    await tasks.nth(1).click();
    await expect(tasks.nth(1)).toBeChecked();
    await expect(status).toContainText("2 of 3 care tasks done today.");
    expect(state.completed).toEqual([{ p_schedule_id: "f0000000-0000-4000-8000-0000000000b2", p_scheduled_at: "2026-12-01T09:00:00Z" }]);

    // The newest entries in the record close the feed.
    await expect(feed.getByRole("button", { name: "Stool check, Nov 30" })).toBeVisible();
    await expect(feed.getByRole("button", { name: "Evening walk, Nov 29" })).toBeVisible();

    // The number on the line is the number the breakdown shows.
    await status.click();
    await expect(page).toHaveURL(/\/health-score$/);
    await expect(page.getByText(String(low.overall), { exact: true })).toHaveCount(0);
    await expect(page.getByText("This week and last week")).toBeVisible();

    // Four logged systems and an earlier saved score: now a trend can be stated, with its date.
    mine.events = [
      ...mine.events, event(species, "skin", "2026-11-28", "Itch check", 2),
      event(species, "weight", "2026-11-27", "Weigh-in", pet.weight_lb), event(species, "weight", "2026-11-01", "Weigh-in", pet.weight_lb),
    ];
    const medium = expectedScore(species, mine.events);
    expect(medium.confidence).toBe("medium");
    mine.history = [
      { generated_at: "2026-11-10", overall: 5, confidence: "medium" },
      { generated_at: "2026-11-24", overall: medium.overall! - 5, confidence: "medium" },
    ];
    await page.goto("/");
    await expect(status).toContainText(`${pet.name}’s check-in covers 4 logged areas.`);
    mine.history = [{ generated_at: "2026-11-24", overall: medium.overall! + 1, confidence: "high" }];
    await page.goto("/");
    await expect(status).toContainText(`${pet.name}’s check-in covers 4 logged areas.`);
    // An earlier score that rested on too little is not something to compare with.
    mine.history = [{ generated_at: "2026-11-24", overall: medium.overall! - 30, confidence: "low" }];
    await page.goto("/");
    await expect(status).toContainText(`${pet.name}’s check-in covers 4 logged areas.`);
    mine.history = [];
    await page.goto("/");
    await expect(status).toContainText(`${pet.name}’s check-in covers 4 logged areas.`);
    expect(errors).toEqual([]);
  });

  test(`${species}: swiping to another pet changes everything below it`, async ({ page, context }) => {
    const { state, serve, event } = standIn(species);
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    const mine = state.pets[species];
    const theirs = state.pets[other(species)];
    mine.events = [event(species, "stool", "2026-11-30", "Stool check", 8), event(species, "activity", "2026-11-29", "Evening walk", 6)];
    theirs.events = [event(other(species), "vet", "2026-11-20", "Annual checkup")];
    theirs.occurrences = [{ schedule_id: "f0000000-0000-4000-8000-0000000000b9", kind: "meal", title: "Breakfast", instructions: null, amount: "Half a cup", scheduled_at: "2026-12-01T08:00:00Z", completed_at: null }];
    await serve(context);
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, pet.name);

    const carousel = page.getByTestId("pet-switcher");
    const row = page.getByTestId("pet-carousel");
    const status = page.getByTestId("home-status-line");
    const feed = page.getByTestId("home-feed");
    await expect(status).toContainText(`${pet.name}’s check-in covers`);
    await expect(feed.getByRole("button", { name: "Stool check, Nov 30" })).toBeVisible();

    // The selected pet sits in the middle of the row.
    const centred = async (name: string) => {
      const [box, frame] = [await page.getByRole("button", { name: `${name}, selected` }).boundingBox(), await row.boundingBox()];
      return Math.abs(box!.x + box!.width / 2 - (frame!.x + frame!.width / 2));
    };
    await expect.poll(() => centred(pet.name)).toBeLessThan(3);

    // Swipe one place along. The pet the row comes to rest on becomes the selected pet.
    await row.hover();
    await page.mouse.wheel(116, 0);
    await expect(carousel).toContainText(second.name);
    await expect(carousel).not.toContainText(pet.name);
    await expect(page.getByRole("button", { name: `${second.name}, selected` })).toBeVisible();
    // Everything under the pets is now about the other pet.
    await expect(status).toHaveText(`Still learning ${second.name}’s baseline.0 of 1 care tasks done today.`);
    await expect(feed.getByRole("checkbox", { name: /^Breakfast, 8:00/ })).toBeVisible();
    await expect(feed.getByRole("button", { name: "Annual checkup, Nov 20" })).toBeVisible();
    await expect(feed.getByRole("button", { name: "Stool check, Nov 30" })).toHaveCount(0);
    await expect(feed.getByText(`From ${second.name}’s record`)).toBeVisible();
    await expect.poll(() => centred(second.name)).toBeLessThan(3);

    // Tapping a photo does the same, and the row follows.
    await page.getByRole("button", { name: `Switch to ${pet.name}` }).click();
    await expect(carousel).toContainText(pet.name);
    await expect(status).toContainText(`${pet.name}’s check-in covers`);
    await expect(feed.getByRole("checkbox")).toHaveCount(0);
    await expect.poll(() => centred(pet.name)).toBeLessThan(3);

    // Changing one's mind quickly ends on the last pet tapped, with the row and
    // the screen agreeing. A row that mistook its own movement for a swipe would
    // flip back here.
    for (const name of [second.name, pet.name, second.name, pet.name]) {
      await page.getByRole("button", { name: `Switch to ${name}` }).click();
    }
    await expect(carousel).toContainText(pet.name);
    await page.waitForTimeout(1200);
    await expect(carousel).toContainText(pet.name);
    await expect(status).toContainText(`${pet.name}’s check-in covers`);
    await expect.poll(() => centred(pet.name)).toBeLessThan(3);

    // The choice is remembered, and the other tabs follow it.
    await page.getByRole("button", { name: `Switch to ${second.name}` }).click();
    await expect(carousel).toContainText(second.name);
    await page.reload();
    await expect(page.getByTestId("pet-switcher").filter({ visible: true }).first()).toContainText(second.name);
    await expect(status).toContainText(`Still learning ${second.name}’s baseline.`);

    // The last place in the row adds a pet.
    await page.getByTestId("pet-switcher-add").click();
    await expect(page).toHaveURL(/\/add-pet$/);
    expect(errors).toEqual([]);
  });

  test(`${species}: what could not be read is said or left out, never guessed`, async ({ page, context }) => {
    const { state, serve, event } = standIn(species);
    const mine = state.pets[species];
    mine.events = [event(species, "stool", "2026-11-30", "Stool check", 8), event(species, "activity", "2026-11-29", "Evening walk", 6)];
    mine.history = [{ generated_at: "2026-11-24", overall: 93, confidence: "high" }];
    mine.checks = [{ id: "f0000000-0000-4000-8000-0000000000a1", urgency: "amber", created_at: "2026-11-30T10:00:00Z", symptom_sessions: { concern_label: "Skin / itching" } }];
    mine.occurrences = [{ schedule_id: "f0000000-0000-4000-8000-0000000000b2", kind: "meal", title: "Breakfast", instructions: null, amount: null, scheduled_at: "2026-12-01T08:00:00Z", completed_at: null }];
    await serve(context);

    // Nothing can be read: the logs, the schedules, the symptom checks.
    state.timelineUp = false;
    state.schedulesUp = false;
    state.checksUp = false;
    await signIn(page, pet.name);
    const status = page.getByTestId("home-status-line");
    const feed = page.getByTestId("home-feed");
    // The line says the logs did not load. It does not fall back to a saved score, to
    // "still learning", to "no care tasks" or to an all-clear on symptom checks.
    await expect(status).toHaveText(`${pet.name}’s logs didn’t load, so there is no score to show.`, { timeout: 30_000 });
    await expect(status).not.toContainText(/\d/);
    await expect(feed.getByText("Couldn’t load scheduled tasks.")).toBeVisible();
    await expect(feed.getByText(`Couldn’t load ${pet.name}’s record.`)).toBeVisible();
    await expect(feed.getByText("No care tasks today.")).toHaveCount(0);
    await expect(feed.getByText(/Nothing in .* record yet/)).toHaveCount(0);

    // Each comes back on its own, and the line fills in as it does.
    state.schedulesUp = true;
    await feed.getByRole("button", { name: "Couldn’t load scheduled tasks. Try again" }).click();
    await expect(feed.getByRole("checkbox", { name: /^Breakfast/ })).toBeVisible();
    await expect(status).toHaveText(`${pet.name}’s logs didn’t load, so there is no score to show.0 of 1 care tasks done today.`);

    state.timelineUp = true;
    await feed.getByRole("button", { name: `Couldn’t load ${pet.name}’s record. Try again` }).click();
    await expect(feed.getByRole("button", { name: "Stool check, Nov 30" })).toBeVisible();
    await expect(status).toHaveText(`${pet.name}’s check-in covers 2 logged areas.0 of 1 care tasks done today.`);

    state.checksUp = true;
    await page.goto("/");
    await expect(status).toHaveText(
      `${pet.name}’s check-in covers 2 logged areas.Symptom check Nov 30: Skin / itching, book vet soon; 0 of 1 care tasks done today.`);
  });
}

for (const species of ["dog","cat"] as const) {
  test(species + " · urgent signs override routine care and incomplete reports cannot be shared",async({page,context})=>{
    const {state,event,serve}=standIn(species);
    state.pets[species].events=[event(species,"symptom",TODAY,"No vomiting, but trouble breathing")];
    await serve(context);
    await signIn(page,PETS[species].name);
    await expect(page.getByTestId("urgent-action").first()).toContainText("Trouble breathing");
    await page.goto("/meal-planner");
    await expect(page.getByText("Care suggestions are paused")).toBeVisible();
    await page.goto("/health-score");
    await expect(page.getByText("Compare photos",{exact:true})).toBeVisible();
    await expect(page.getByRole("button",{name:"Resolved",exact:true})).toBeVisible();
    state.medicationsUp=false;
    await page.goto("/vet-report");
    await expect(page.getByText("Couldn’t load the complete vet report")).toBeVisible();
    await expect(page.getByText("Export PDF",{exact:true})).toHaveCount(0);
    state.medicationsUp=true;
    await page.getByText("Retry report").click();
    await expect(page.getByText("Reported",{exact:true}).first()).toBeVisible();
    await expect(page.getByText("Absent",{exact:true})).toHaveCount(0);
    await page.goto("/health-score");
    await page.getByRole("button",{name:"Resolved",exact:true}).click();
    await expect(page.getByText(/Saved resolved for/)).toBeVisible();
    await page.reload();
    await expect(page.getByText("Symptom notes and scans will appear here.")).toBeVisible();
    await expect(page.getByTestId("urgent-action")).toHaveCount(0);
    expect(state.pets[species].events[0].ref_id).toBe(state.pets[species].events[1].id);
    await page.goto("/vet-report");
    await expect(page.getByText("Reported",{exact:true}).first()).toBeVisible();
  });
  test(species + " · known allergy pauses food suggestions",async({page,context})=>{
    const {state,serve}=standIn(species);
    state.allergies=["Chicken"];
    await serve(context);
    await signIn(page,PETS[species].name);
    await page.goto("/meal-planner");
    await expect(page.getByText("Allergy review needed")).toBeVisible();
  });
}
test("household pricing is interactive and cannot start a trial",async({page,context})=>{
  const {serve}=standIn("dog");
  await serve(context);
  await signIn(page,"Scout");
  await page.goto("/premium");
  await expect(page.getByText(/Individual · \$9.99\/month/)).toBeVisible();
  await expect(page.getByText(/Family · \$14.99\/month/)).toBeVisible();
  await expect(page.getByText(/Unlimited · \$19.99\/month/)).toBeVisible();
  await page.getByRole("radio",{name:"Five or more pets"}).click();
  await expect(page.getByText(/Unlimited pets · Fits this household/)).toBeVisible();
  await page.getByText("Compare with pricing per pet").click();
  await expect(page.getByText(/5 pets would cost \$30.00/)).toBeVisible();
  await expect(page.getByRole("button",{name:/subscribe|start trial/i})).toHaveCount(0);
});

for(const species of ["dog","cat"] as const){
  test(species+" · observation guide, linked check-in and vet handoff survive reload",async({page,context})=>{
    const {serve,state}=standIn(species);
    await serve(context);
    await signIn(page,PETS[species].name);
    await page.goto("/protocols");
    const name=species==="cat"?"Cat ear discomfort":"Ear scratching or head shaking";
    await page.getByLabel("Search care guides").fill("ear");
    await expect(page.getByRole("button",{name:species==="dog"?"Cat ear discomfort":"Ear scratching or head shaking",exact:true})).toHaveCount(0);
    await page.getByRole("button",{name,exact:true}).click();
    await page.getByLabel("When did it start?").fill("This morning");
    await page.getByLabel("What did you observe?").fill("Three head shakes outside");
    await page.getByRole("button",{name:"4 hr",exact:true}).click();
    await page.getByText("Add to timeline",{exact:true}).click();
    await expect(page.getByText(/Check-in saved for/)).toBeVisible();
    await page.goto("/reminders");
    await page.getByText("Open this check-in",{exact:true}).click();
    await expect(page.getByText(/Three head shakes outside/)).toBeVisible();
    await page.getByLabel(/Progress for Care note/).fill("One head shake today");
    await page.getByRole("button",{name:"Better",exact:true}).click();
    await expect(page.getByText(/Saved better/)).toBeVisible();
    await page.reload();
    await expect(page.getByText(/One head shake today/).first()).toBeVisible();
    const [followUp,original]=state.pets[species].events;
    expect(followUp.ref_id).toBe(original.id);
    await page.goto("/reminders");
    await expect(page.getByText(/Care, medication, and follow-up/)).toBeVisible();
    await expect(page.getByText("Open this check-in")).toHaveCount(0);
    await page.goto("/vet-report");
    await expect(page.getByText(/One head shake today/).first()).toBeVisible();
  });
  test(species+" · medication and schedule records pause products and fail closed",async({page,context})=>{
    const {serve,state}=standIn(species);
    state.medicated=true;
    await serve(context);
    await signIn(page,PETS[species].name);
    await page.goto("/protocol-detail?id=itchy_skin");
    await expect(page.getByText("Medication review needed")).toBeVisible();
    state.medicated=false;
    state.medSchedule=true;
    await page.goto("/marketplace");
    await expect(page.getByText("Medication review needed")).toBeVisible();
    state.medSchedule=false;
    state.medicationsUp=false;
    await page.goto("/meal-planner");
    await expect(page.getByText("Checking recent records")).toBeVisible();
    await expect(page.getByText(/What would you like to discuss/)).toHaveCount(0);
  });
  test(species+" · program deep links and meal handoff respect species",async({page,context})=>{
    const {serve}=standIn(species);
    await serve(context);
    await signIn(page,PETS[species].name);
    if(species==="dog"){
      await page.goto("/protocol-detail?id=kidney_hydration");
      await expect(page.getByText("Kidney hydration support",{exact:true}).first()).toBeVisible();
      await expect(page.getByText(/Start: Senior Cat Hydration Watch/)).toHaveCount(0);
    }
    await page.goto("/program-detail?id="+(species==="dog"?"senior_cat_hydration_14":"pancreatitis_recovery_14"));
    await expect(page.getByText(/program couldn.t be found/)).toBeVisible();
    await page.goto("/protocol-detail?id=pancreatitis");
    await expect(page.getByText(species==="dog"?"Pancreatitis low-fat support":"Feline pancreatitis care",{exact:true}).first()).toBeVisible();
    if(species==="cat") await expect(page.getByText(/Feed a low-fat plan/)).toHaveCount(0);
    await page.getByText("View the meal plan",{exact:true}).click();
    await expect(page.getByText(species==="dog"?"Low-fat pancreatitis support":"Feline pancreatitis nutrition review",{exact:true}).first()).toBeVisible();
    await expect(page.getByText(species==="cat"?"Low-fat pancreatitis support":"Feline pancreatitis nutrition review",{exact:true})).toHaveCount(0);
  });
}

for(const species of ["dog","cat"] as const){
  test(species+" · urgent answer stops guided questions and removes routine actions",async({page,context})=>{
    const {serve}=standIn(species);
    await serve(context);
    await signIn(page,PETS[species].name);
    await page.goto("/ask-flow?concern=urinary");
    await page.getByTestId("ask-opt-none").click();
    await page.getByTestId("ask-opt-straining").click();
    await expect(page).toHaveURL(/triage-result$/);
    await expect(page.getByTestId("urgent-action").first()).toContainText("Find an emergency vet");
    await expect(page.getByText(/Log a photo|12-hour check-in|Set a check-in|Integrative support plan|Possible causes/i)).toHaveCount(0);
    await page.goto("/health-score?petId="+PETS[species==="cat"?"dog":"cat"].id+"&focus=example");
    await expect(page.getByText("This check-in belongs to another pet.")).toBeVisible();
    await expect(page.getByText("Resolved",{exact:true})).toHaveCount(0);
  });
}

for(const species of ["dog","cat"] as const){
  test(species+" · daily wellness persists a goal and separates tracker totals",async({page,context})=>{
    const {serve,state}=standIn(species);
    await serve(context);
    await signIn(page,PETS[species].name);
    await page.goto("/tools");
    await page.getByText("Daily wellness",{exact:true}).click();
    await page.getByText("Meals finished",{exact:true}).click();
    await page.getByLabel("Daily comparison number").fill("2");
    await page.getByText("Start 30 days",{exact:true}).click();
    await page.getByLabel("Meals finished today").fill("1");
    await page.getByText("Save today’s observation",{exact:true}).click();
    await expect(page.getByText("Today’s observation saved.")).toBeVisible();
    await page.reload();
    await expect(page.getByText("Today’s observation saved.")).toBeVisible();
    await page.getByRole("button",{name:"Nutrition",exact:true}).click();
    await page.getByLabel("Body condition from 1 to 9").fill("5");
    await page.getByLabel("Food today in kcal").fill("200");
    await page.getByLabel("Treats today in kcal").fill("10");
    await page.getByText("Save nutrition entry",{exact:true}).click();
    await expect(page.getByText("Today’s nutrition entry saved.")).toBeVisible();
    await page.getByRole("button",{name:"Activity",exact:true}).click();
    await page.getByLabel("Daily totals with header").fill("date,active_minutes,sleep_minutes\n2025-01-02,60,800");
    await page.getByText("Save activity for 2025-01-02").click();
    await expect(page.getByText(/Already logged/)).toBeVisible();
    await page.getByRole("button",{name:"Refills",exact:true}).click();
    await page.getByLabel("Product name").fill("Example");
    await page.getByLabel("Units left").fill("10");
    await page.getByLabel("Units already used per day").fill("2");
    await page.getByLabel(/Days ahead to check/).fill("2");
    await expect(page.getByText(/5 full days left/)).toBeVisible();
    await page.getByText("Save supply check",{exact:true}).click();
    await expect(page.getByText(/· Example/)).toBeVisible();
    expect(state.pets[species].events.filter(e=>e.title.startsWith("Wellness ·"))).toHaveLength(4);
    expect(state.pets[species==="dog"?"cat":"dog"].events.filter(e=>e.title.startsWith("Wellness ·"))).toHaveLength(0);
  });
  test(species+" · care plan saves labs and clinic feedback without mixing pets",async({page,context})=>{
    const {serve,state}=standIn(species);
    await serve(context);
    const name=PETS[species].name;
    await signIn(page,name);
    await page.goto("/tools");
    await page.getByText("Care plan",{exact:true}).click();
    await expect(page.getByText("Healthy aging",{exact:true})).toBeVisible();
    await page.getByText("Interactions",{exact:true}).click();
    await page.getByLabel("Other medicines").fill("carprofen");
    await page.getByLabel("Proposed supplement").fill("salmon oil");
    await expect(page.getByText("Ask before combining")).toBeVisible();
    await page.getByLabel("Proposed supplement").fill("Unknown product");
    await expect(page.getByText(/Safety is unknown/)).toBeVisible();
    await page.getByText("Labs",{exact:true}).click();
    await page.getByLabel("Laboratory",{exact:true}).fill("Demo lab");
    await page.getByLabel("Lab values").fill("Marker|3|U/L|2|1");
    await expect(page.getByText(/Check every row/)).toBeVisible();
    await page.getByLabel("Lab values").fill("Marker|3|U/L|1|2");
    await expect(page.getByText(/Above range · 1 to 2/)).toBeVisible();
    await page.getByText("Save reviewed lab report").click();
    await expect(page.getByText(/Added to .*timeline/)).toBeVisible();
    await page.reload();
    await page.getByText("Weekly report",{exact:true}).click();
    await expect(page.getByText(/Demo lab/)).toContainText("Above range");
    await page.getByText("Visit feedback",{exact:true}).click();
    const field=page.getByLabel("Clinic reply",{exact:true});
    await field.fill("Petwell visit · Other · dog\nCorrections or findings · Example");
    await expect(page.getByText(/Check the selected pet/)).toBeVisible();
    await field.fill("Petwell visit · "+name+" · "+species+"\nRecheck timing · Call tomorrow");
    await page.getByText("Confirm and save for "+name).click();
    await expect(page.getByText(/Added to .*timeline/)).toBeVisible();
    expect(state.pets[species].events.map(e=>e.title)).toEqual(["Visit feedback · unverified","Lab report · owner entry"]);
    expect(state.pets[other(species)].events).toHaveLength(0);
    await page.goto("/vet-report");
    await expect(page.getByText(/Call tomorrow/).first()).toBeVisible();
  });
  test(species+" · trauma and photo warning block routine flows",async({page,context})=>{
    const {serve}=standIn(species);
    await serve(context);
    await signIn(page,PETS[species].name);
    await page.goto("/ask-flow?concern=mobility");
    await page.getByTestId("ask-opt-safety_trauma").click();
    await expect(page.getByTestId("urgent-action").first()).toBeVisible();
    await expect(page.getByText(/unranked possibilities|Set a check-in|Integrative support plan/i)).toHaveCount(0);
    await page.goto("/scan-result?type=skin&notes=Dry%20heaving%20with%20swollen%20belly");
    await expect(page.getByTestId("urgent-action")).toContainText("Swollen abdomen");
    await expect(page.getByText(/Continue guided check/i)).toHaveCount(0);
  });
}
test("product comparison ignores merchant portals and gates vet-only products",async({page,context})=>{
  const {serve}=standIn("dog");
  await serve(context);
  await context.route(API+"/rest/v1/marketplace_products**",route=>route.fulfill({json:["Alpha","Beta","Gamma"].map((name,i)=>({
    name,slug:name.toLowerCase(),brand:"Demo merchant",category:"food",species:"both",evidence:"B",transparency:4,ingredient_quality:3,lab_tested:false,
    reported_outcomes:1,fit_tags:[],app_action:i===2?"vet_only":"recommend",safety_rule_ids:[],affiliate_url:"https://drjudymorgan.com/pages/affiliate",
    product_url:"https://drjudymorgan.com/products/"+name.toLowerCase()
  }))}));
  await signIn(page,PETS.dog.name);
  await page.getByRole("button", { name: "All tools" }).click();
  await page.getByRole("button", { name: "Trusted picks", exact: true }).click();
  await expect(page).toHaveURL(/\/marketplace$/);
  for(const name of ["Alpha","Beta"]) await page.getByLabel("Compare "+name).click();
  await expect(page.getByText("Compare for Scout")).toBeVisible();
  await expect(page.getByText(/Batch certificate unverified/)).toHaveCount(2);
  await expect(page.getByText("View at Demo merchant")).toHaveCount(2);
  await expect(page.getByText("affiliate link",{exact:true})).toHaveCount(0);
  await page.getByText("Clear comparison").click();
  await expect(page.getByText(/Batch certificate unverified/)).toHaveCount(0);
});

test("no demo products when the catalog is unavailable on a signed-in reload",async({page,context})=>{
  const {serve}=standIn("dog");
  await serve(context);
  await context.route(API+"/rest/v1/marketplace_products**",route=>route.fulfill({status:500,json:{message:"Simulated error"}}));
  await signIn(page,PETS.dog.name);
  await page.goto("/marketplace");
  await expect(page.getByText(/reach the reviewed catalog/)).toBeVisible();
  await expect(page.getByText("Research preview")).toHaveCount(0);
  await expect(page.getByText("Compare",{exact:true})).toHaveCount(0);
});

test("before and after notes use dated photos and stay with the correct pet",async({page,context})=>{
  const {serve,state,event}=standIn("cat");
  state.pets.cat.events=[
    event("cat","scan",TODAY,"Ear today",null,{image_path:"demo/cat/today.jpg"}),
    event("cat","scan","2026-11-24","Ear last week",null,{image_path:"demo/cat/last.jpg"}),
  ];
  await serve(context);
  await signIn(page,PETS.cat.name);
  await page.goto("/health-score");
  await page.getByRole("checkbox",{name:/Ear today/}).click();
  await page.getByRole("checkbox",{name:/Ear last week/}).click();
  await expect(page.getByText("Before",{exact:true})).toBeVisible();
  await expect(page.getByText("After",{exact:true})).toBeVisible();
  await page.getByLabel("Photo comparison note").fill("Left ear on the same side");
  await page.getByText("Save comparison note").click();
  await expect(page.getByText(/Saved photo comparison/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Left ear on the same side/)).toBeVisible();
  const note=state.pets.cat.events[0];
  expect(note.detail).toMatch(/Ear last week[\s\S]+Ear today/);
  expect(note.detail).not.toMatch(/\.jpg/);
  expect(note.ref_id).toBe(state.pets.cat.events[1].id);
  expect(state.pets.dog.events).toHaveLength(0);
});

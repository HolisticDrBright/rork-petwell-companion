import { PHOTO_QUESTIONS, PHOTO_REVISION } from "../../lib/ai/photoSafety";
import { expect, test } from "@playwright/test";

const photoReadTest = process.env.EXPO_PUBLIC_PETWELL_PHOTO_REVIEWED === "1";
test(photoReadTest ? "photo settings preserve the scan and Guided Check saves multiple answers"
  : "public photo settings keep guided checks and timeline access without photo AI", async ({ page, baseURL }) => {
  test.setTimeout(100_000);
  await page.setViewportSize({width: 390, height: 844});
  const user = {
    id: "f0000000-0000-4000-8000-000000000001",
    email: "test@example.invalid",
    aud: "authenticated",
    role: "authenticated",
    email_confirmed_at: new Date().toISOString(),
    app_metadata: {},
    user_metadata: {},
    created_at: new Date().toISOString(),
  };
  let storedRating:string|undefined;
  const pet = {
    id: "f0000000-0000-4000-8000-000000000002",
    owner_id: user.id,
    name: "Scout",
    species: "dog",
    age_years: 3,
    weight_lb: 20,
    status: "stable",
    pet_conditions: [],
    pet_allergies: [{label:"Fish"}],
  };
  let storePhotos = false;
  let uploads = 0;
  let photoReads = 0;
  let preflights = 0;
  let paused = true;
  let liveResult: "detail" | "legacy" | "flag" | "hold" = "detail";
  let releasePreflight: () => void = () => {};
  const delayed = new Promise<void>(resolve => { releasePreflight = resolve; });
  const screen = { revision: PHOTO_REVISION, answers: Object.fromEntries(PHOTO_QUESTIONS.map(q => [q.id, "no"])) };
  let savedAnswers: { question_id: string; answer_id: string; answer_label:string }[] = [];
  const writes: string[] = [];
  await page.addInitScript(() => localStorage.setItem("petwell.onboarded.v1", "true"));
  await page.route("**/fixture-photo.png", (route) => route.fulfill({ path: "assets/images/icon.png" }));
  await page.route("https://petwell-test.supabase.co/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    let body: unknown = [];
    if (path === "/auth/v1/token") {
      body = { access_token: "test-session-token", token_type: "bearer", expires_in: 3600, refresh_token: "test-refresh", user };
    } else if (path === "/auth/v1/user") {
      body = user;
    } else if (path === "/rest/v1/pet_profiles") {
      body = [pet];
    } else if (path === "/rest/v1/profiles") {
      if (request.method() === "PATCH") storePhotos = request.postDataJSON().store_photos;
      body = { id: user.id, store_photos: storePhotos };
    } else if (path.startsWith("/storage/v1/object/documents/") && request.method() === "POST") {
      uploads++;
      body = { Key: path.slice("/storage/v1/object/".length) };
    } else if (path === "/functions/v1/ai-vision-symptom") {
      const input = request.postDataJSON();
      expect(input.screen).toEqual(screen);
      if (input.action === "checkAvailability") {
        preflights++;
        if (liveResult === "hold") await delayed;
        expect(input.imagePath).toBeUndefined();
        expect(input.notes).toBeUndefined();
        return route.fulfill({json: paused ? {ok:false, disabled:true, disabledReason:"Paused for veterinary review."} : {ok:true, data:{revision:PHOTO_REVISION, preview:false}}});
      }
      photoReads++;
      body = { ok: true, data: { preview: false, revision: liveResult === "legacy" ? undefined : PHOTO_REVISION,
        area: "ear", quality: "clear", subject:"single_match",
        observations: [{feature:"surface",value:"red",confidence:"high"}], observedRedFlags: liveResult === "flag" ? ["severe_swelling"] : ["none"],
      } };
    } else if (path === "/rest/v1/symptom_answers") {
      savedAnswers = request.postDataJSON();
    } else if(path==="/rest/v1/triage_results" && request.method()==="GET") {
      body=[];
    } else if (path === "/rest/v1/symptom_sessions" || path === "/rest/v1/triage_results") {
      if(path==="/rest/v1/triage_results") {
        writes.push(request.postDataJSON().id);
        if(writes.length===1) return route.fulfill({status:500,json:{message:"simulated interrupted save"}});
        storedRating=request.postDataJSON().confidence;
      }
      body = { id: "f0000000-0000-4000-8000-000000000003" };
    }
    await route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
  });

  await page.goto("/account");
  await page.getByPlaceholder("you@example.com").fill(user.email);
  await page.getByPlaceholder("Password", { exact: true }).fill("test-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).last().click();
  await expect(page.getByTestId("pet-switcher").filter({ visible: true }).first()).toContainText("Scout");
  await page.goto("/scan-flow?type=ear&priorNotes=Right%20ear");
  const notes = page.getByPlaceholder(/Softer than usual/);
  await expect(notes).toHaveValue("Right ear");
  await notes.fill("Right ear, since yesterday");
  for (const name of ["Choose from library", "Replace from library"]) {
    const [file] = await Promise.all([
      page.waitForEvent("filechooser"),
      page.getByRole("button", { name }).click(),
    ]);
    await file.setFiles("assets/images/icon.png");
    await expect(page.getByRole("button", { name: "Replace from library" })).toBeVisible();
    await expect(notes).toHaveValue("Right ear, since yesterday");
    expect(photoReads).toBe(0);
  }
  const photo = `${baseURL}/fixture-photo.png`;
  const url = `/scan-result?type=ear&photo=${encodeURIComponent(photo)}`;
  const read = page.getByRole("button", { name: "Read this photo with AI, observations only" });
  for (const choice of ["gums-yes", "exposure-unsure"]) {
    await page.goto(url + "&answers=all-no");
    await page.getByTestId("photo-" + choice).click();
    await expect(page.getByTestId("urgent-action")).toContainText("Find an emergency vet");
    await expect(read).toHaveCount(0);
    await expect(page.getByRole("button", {name:"Continue to guided check"})).toHaveCount(0);
  }
  await page.goto(url + "&notes=Possible%20snakebite");
  await expect(page.getByTestId("urgent-action")).toBeVisible();
  expect([preflights, uploads, photoReads]).toEqual([0, 0, 0]);
  await page.goto(url);
  for (const { id } of PHOTO_QUESTIONS) {
    await expect(read).toHaveCount(0);
    await page.getByTestId("photo-" + id + "-no").click();
  }
  if (!photoReadTest) {
    await expect(page.getByText("Photo preview",{exact:true})).toBeVisible();
    await expect(read).toHaveCount(0);
    await expect(page.getByText("Save to timeline",{exact:true})).toBeVisible();
    await page.getByRole("button",{name:"Continue to guided check"}).click();
    await expect(page).toHaveURL(/ask-flow/);
    expect([preflights, uploads, photoReads]).toEqual([0, 0, 0]);
    return;
  }
  await read.click();
  await expect(page.getByText("Turn on Enable AI features in Settings & privacy.")).toBeVisible();
  await page.getByRole("link", { name: "Open photo settings" }).click();
  await expect(page.getByText("Set up AI photo reading")).toBeVisible();
  const ai = page.getByRole("switch", { name: "Enable AI features" });
  const docs = page.getByRole("switch", { name: "Allow AI to process my documents" });
  const cloud = page.getByRole("switch", { name: "Store scan photos in the cloud" });
  await expect(docs).toBeDisabled();
  await ai.click();
  await expect(ai).toBeChecked();
  await docs.click();
  await expect(docs).toBeChecked();
  await page.getByRole("button", { name: "Back to photo" }).click();
  await expect(read).toBeVisible();
  await read.click();
  await expect(page.getByText("Turn on Store scan photos in the cloud to read this photo.")).toBeVisible();
  await page.getByRole("link", { name: "Open photo settings" }).click();
  await expect(cloud).not.toBeChecked();
  await cloud.click();
  await expect(cloud).toBeChecked();
  await page.getByRole("button", { name: "Back to photo" }).click();
  expect(uploads).toBe(0);
  expect(photoReads).toBe(0);
  await read.click();
  await expect(page.getByText("Paused for veterinary review.")).toBeVisible();
  expect([preflights, uploads, photoReads]).toEqual([1, 0, 0]);
  paused = false;
  await read.click();
  await expect(page.getByText("red",{exact:true})).toBeVisible();
  await expect(page.getByTestId("private-photo-preview")).toHaveCount(0);
  expect(preflights).toBe(2);
  expect(uploads).toBe(1);
  expect(photoReads).toBe(1);

  await page.getByRole("checkbox",{name:/These details match/}).click();
  await page.getByRole("button", { name: "Continue to guided check" }).click();
  await expect(page.getByText(/Photo check · ear · surface=red/).first()).toBeVisible();
  await page.getByTestId("ask-opt-none").click();
  await page.getByTestId("ask-opt-no").click();
  await expect(page.getByText("Select all that apply, then tap Continue.")).toBeVisible();
  const shaking = page.getByRole("checkbox", { name: "Head shaking / scratching" });
  const odor = page.getByRole("checkbox", { name: "Odor or discharge" });
  await shaking.click();
  await odor.click();
  await expect(shaking).toBeChecked();
  await expect(odor).toBeChecked();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByTestId("ask-back").click();
  await expect(shaking).toBeChecked();
  await expect(odor).toBeChecked();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByTestId("ask-opt-one").click();
  const neither = page.getByRole("checkbox", { name: "Neither" });
  await neither.click();
  await page.getByTestId("ask-opt-water").click();
  await expect(neither).not.toBeChecked();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page).toHaveURL(/triage-result$/);
  await page.getByRole("button",{name:"Retry save"}).click();
  await expect.poll(()=>storedRating).toBe("Unrated");
  expect(writes).toEqual([writes[0],writes[0]]);
  expect(savedAnswers.find(a=>a.question_id==="photo-context")?.answer_label).toContain("Photo check · ear · surface=red");
  await expect.poll(() => savedAnswers.filter((a) => a.question_id === "signs").map((a) => a.answer_id))
    .toEqual(["shake", "odor"]);
  await expect(page.getByText("Ear scratching or head shaking",{exact:true}).first()).toBeVisible();
  await expect(page.getByText(/cross-contact risks/).first()).toBeVisible();
  await expect(page.getByText(/sardines|fish.oil|white fish|elimination diet/i)).toHaveCount(0);

  // Each new scan needs new answers. A legacy detail payload cannot escape
  // validation and a warning from either model takes precedence.
  for (const example of ["legacy","flag","hold"] as const) {
    liveResult = example;
    await page.goto(url);
    await expect(page.getByTestId("photo-breathing-no")).toBeVisible();
    await expect(read).toHaveCount(0);
    for (const {id} of PHOTO_QUESTIONS) await page.getByTestId("photo-" + id + "-no").click();
    const before = preflights;
    const uploadsBefore = uploads;
    await read.click();
    if (example === "legacy") {
      await expect(page.getByText(/Photo checks have changed/)).toBeVisible();
    } else {
      if (example === "hold") {
        await expect.poll(() => preflights).toBe(before + 1);
        await page.getByRole("button", {name:/A warning sign appeared/}).click();
        releasePreflight();
        await page.waitForLoadState("networkidle");
        expect(uploads).toBe(uploadsBefore);
      }
      await expect(page.getByTestId("urgent-action")).toBeVisible();
      await expect(page.getByRole("button", {name:"Continue to guided check"})).toHaveCount(0);
    }
    await expect(page.getByText("red",{exact:true})).toHaveCount(0);
  }
});

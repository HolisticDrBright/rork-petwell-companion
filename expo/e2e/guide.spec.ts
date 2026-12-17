import { test, expect } from "@playwright/test";

for (const species of ["dog", "cat"]) {
  test("shopping guide and saved observations for a " + species, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript((kind) => {
      localStorage.setItem("petwell.onboarded.v1", "true");
      if (!localStorage.getItem("petwell.state.v1")) {
        const pet = {
          id: "guide-" + kind,
          name: "Pip",
          species: kind,
          sex: "female",
          ageYears: 5,
          weightLb: 15,
          breed: "Mix",
          photo: "",
          conditions: [],
          allergies: [],
          medications: [],
          status: "stable",
          statusNote: "",
          recentChange: "",
          riskWatch: "",
        };
        localStorage.setItem("petwell.state.v1", JSON.stringify({ extraPets: [pet], selectedPetId: pet.id }));
      }
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === "petwell.state.v1" && localStorage.getItem("guide-fail") === "1") throw new Error("Full");
        return write.call(this, key, value);
      };
    }, species);
    const tap = (name: string) => page.getByRole("button", { name, exact: true }).first().click();
    await page.goto("/tools");
    await tap("Shopping guide");
    await expect(
      page.getByText("Pawzler " + (species === "dog" ? "Smarty Set" : "Curious Cat Set")),
    ).toBeVisible();
    await expect(page.getByText("WOOF Pupsicle")).toHaveCount(species === "dog" ? 1 : 0);
    await tap("Healthy aging");
    await expect(page.getByText(/Dog is Human/)).toHaveCount(species === "dog" ? 1 : 0);
    await tap("Dental");
    await tap("Save to list");
    await expect(page.getByText("Remove from list").first()).toBeVisible();
    await tap("My list");
    await page.getByLabel("Price in USD").fill("30");
    await page.getByLabel("Days it lasts").fill("60");
    await tap("Save estimate");
    await expect(page.getByText(/1 of 1 priced/)).toBeVisible();
    await tap("Labels");
    for (const [name, label] of [
      ["Meal", "DHA, vitamin D3"],
      ["Oil", "fish oil, cholecalciferol"],
    ]) {
      await page.getByLabel("Food or supplement name").fill(name);
      await page.getByLabel("Ingredients from label").fill(label);
      await tap("Add label");
      await expect(page.getByLabel("Food or supplement name")).toHaveValue("");
    }
    await expect(page.getByText("Omega-3 sources · Meal, Oil")).toBeVisible();
    await tap("Follow-ups");
    await page.getByLabel("Supplement or routine").fill("Observation");
    await page.getByLabel(/Sign to track/).fill("Scratching");
    await tap("4");
    await page.evaluate(() => localStorage.setItem("guide-fail", "1"));
    await tap("Save baseline");
    await expect(page.getByText(/Couldn’t save on this device/)).toBeVisible();
    await expect(page.getByLabel(/Sign to track/)).toHaveValue("Scratching");
    await page.evaluate(() => localStorage.removeItem("guide-fail"));
    await tap("Save baseline");
    await expect(page.getByText(/Day 14 on/)).toBeVisible();
    await page.reload();
    await tap("My list");
    await expect(page.getByText(/1 of 1 priced/)).toBeVisible();
    await tap("Follow-ups");
    await expect(page.getByText(/Day 14 on/)).toBeVisible();
    await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem("petwell.state.v1")!);
      const trial = state.routines.device[state.selectedPetId].trials[0];
      const start = new Date(trial.baseline.date);
      start.setUTCDate(start.getUTCDate() - 15);
      trial.baseline.date = start.toISOString().slice(0, 10);
      localStorage.setItem("petwell.state.v1", JSON.stringify(state));
    });
    await page.goto("/tools");
    await tap("1 routine check-in due");
    await tap("2");
    await tap("Save check-in");
    await expect(page.getByText(/Change -2/)).toBeVisible();
    await expect(page.getByText(/Day 30 on/)).toBeVisible();
    await tap("Clear this pet’s guide");
    await tap("Erase this guide");
    await tap("My list");
    await expect(page.getByText(/No current matches/)).toBeVisible();
    await page.evaluate(() => {
      const state = JSON.parse(localStorage.getItem("petwell.state.v1")!);
      state.extraPets[0].allergies = ["Beef"];
      state.routines.otherOwner = {
        [state.selectedPetId]: { saved: [], trials: [], costs: {}, labels: [{name:"Private label", text:"DHA"}] },
      };
      localStorage.setItem("petwell.state.v1", JSON.stringify(state));
    });
    await page.reload();
    await expect(page.getByText("Shopping paused")).toBeVisible();
    await expect(page.getByText(/Pupsicle|View at store|Dog is Human/)).toHaveCount(0);
    await tap("Labels");
    await expect(page.getByText("Private label")).toHaveCount(0);
    await tap("Follow-ups");
    await expect(page.getByText("New observation")).toBeVisible();
  });
}

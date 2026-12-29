import { expect, test, type Page } from "@playwright/test";

/** A sign set file with drawn hands: chords on Peace (made two ways, with a modifier) and Point, congas on Horns, and a recorded Stop. */
async function loadSigns(page: Page) {
  const json = await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { SUGGESTIONS } = await load("/src/core/signs/suggested.ts");
    const shape = (id: string) => ({ samples: Array.from({ length: 12 }, () => SUGGESTIONS.find((s: { id: string }) => s.id === id).picture) });
    const take = { hand: "Right", frames: Array.from({ length: 12 }, (_, i) => ({ t: i * 33, x: 0.5, y: 0.5, roll: i * 0.1, palm: 0.2, tips: [1, 2, 2, 2, 2] })) };
    return JSON.stringify({
      version: 3, name: "Demo",
      signs: [
        { id: "stop", name: "Stop", intent: { type: "PAUSE" }, variants: [{ id: "v1", ...shape("fist") }] },
        { id: "a", name: "Peace", intent: { type: "SET_CHORD", degree: 3 }, variants: [{ id: "a1", ...shape("number-2") }, { id: "a2", ...shape("number-3") }], modifiers: [{ id: "m", change: { type: "CHORD", to: "minor" }, takes: [take, take, take], leaving: [], shared: true }] },
        { id: "b", name: "Point", intent: { type: "SET_CHORD", degree: 0 }, variants: [{ id: "b1", ...shape("number-1") }] },
        { id: "c", name: "Horns", intent: { type: "RHYTHM_TOGGLE", pattern: "congas" }, variants: [{ id: "c1", ...shape("number-4") }] },
      ],
    });
  });
  await page.setInputFiles("input[type=file]", { name: "demo.json", mimeType: "application/json", buffer: Buffer.from(json) });
  await expect(page.locator("#signList tr")).toHaveCount(5);
}

const row = (page: Page, name: string) => page.locator("#signList tr").filter({ hasText: name });

test.beforeEach(async ({ page }) => {
  page.on("dialog", (d) => {
    throw new Error(`a browser pop-up: ${d.message()}`);
  });
  await page.goto("/");
});

test("the kind first, then only its choices", async ({ page }) => {
  await page.getByRole("button", { name: "+ New sign" }).click();
  const editor = page.locator(".editor");
  const kind = (name: string) => editor.getByRole("group", { name: "Kind of action" }).getByRole("button", { name, exact: true });
  await expect(kind("Chord")).toHaveAttribute("aria-pressed", "true");
  await expect(editor.getByLabel("Chord", { exact: true })).toBeVisible();

  // Looking at another kind changes nothing yet.
  await kind("Rhythm").click();
  await expect(editor.getByLabel("Chord", { exact: true })).toHaveCount(0);
  await expect(editor.getByText("Still plays: chord I. Pick one above to change it.")).toBeVisible();
  await expect(row(page, "Sign 1")).toContainText("chord I");
  await editor.getByRole("button", { name: "Congas" }).click();
  await expect(row(page, "Sign 1")).toContainText("rhythm on/off: congas");
  await expect(editor.getByRole("button", { name: "Congas" })).toHaveAttribute("aria-pressed", "true");

  // Chords by name keep their quality menu.
  await kind("Chord").click();
  await editor.getByLabel(/Diatonic chords/).uncheck();
  await editor.getByLabel("Quality", { exact: true }).selectOption("minor");
  await editor.getByLabel("Chord", { exact: true }).selectOption({ label: "B" });
  await expect(row(page, "Sign 1")).toContainText("chord Bm");
});

test("a suggested sign is added but not recorded, and the fist is for Stop", async ({ page }) => {
  await page.getByText("Suggested signs", { exact: true }).click();
  const two = page.locator("[data-suggestion=number-2]");
  await expect(two).toContainText("ii, Em");
  await two.getByRole("button").click();
  await expect(row(page, "Two")).toContainText("chord II");
  await expect(row(page, "Two")).toContainText("not taught yet");
  await expect(two.getByRole("button")).toHaveText("Added: record it");
  await two.getByRole("button").click();
  await expect(page.locator("#signList tr")).toHaveCount(3); // not twice
  await page.locator("[data-suggestion=fist]").getByRole("button").click();
  await expect(page.locator("#signList tr.sel")).toContainText("Stop");
  await expect(page.locator(".suggested")).not.toContainText("ASL");
});

test("deleting happens at once, and can be undone or restored later", async ({ page }) => {
  await loadSigns(page);
  const undo = page.locator(".undo-bar");
  await row(page, "Peace").click();
  await page.getByRole("button", { name: "Delete sign" }).click();
  await expect(row(page, "Peace")).toHaveCount(0);
  await expect(undo).toContainText("Deleted “Peace”. Its modifiers no longer work on your other signs.");
  await row(page, "Point").click();
  await page.getByRole("button", { name: "Delete sign" }).click();
  await undo.getByRole("button", { name: "Undo" }).click();
  await undo.getByRole("button", { name: "Undo" }).click();
  await expect(undo).toHaveCount(0);
  await expect(row(page, "Peace")).toContainText("✓ · 2 ways · 1 modifier");
  await expect(row(page, "Point")).toContainText("✓");

  // One of its ways, and its modifier.
  await row(page, "Peace").click();
  await page.getByText("More ways to make this sign (1)").click();
  await page.locator(".more-ways").getByRole("button", { name: "Remove" }).click();
  await page.getByRole("button", { name: "Remove modifier" }).click();
  await expect(row(page, "Peace").locator("td").last()).toHaveText("✓");
  await undo.getByRole("button", { name: "Undo" }).click();
  await undo.getByRole("button", { name: "Undo" }).click();
  await expect(row(page, "Peace")).toContainText("✓ · 2 ways · 1 modifier");

  // Everything, and the page closed before undoing: an earlier version still has it.
  await page.getByText("Files and earlier versions").click();
  await page.getByRole("button", { name: "Delete all signs in this set" }).click();
  await expect(page.locator("#signList tr")).toHaveCount(2);
  await page.waitForTimeout(1000); // signs save a moment after a change
  await page.reload();
  await page.getByText("Files and earlier versions").click();
  await page.locator(".versions li").filter({ hasText: "Peace, Point, Horns" }).first().getByRole("button").click();
  await page.locator(".sign-sets").getByLabel("Sign set").selectOption({ label: "Demo" });
  await expect(row(page, "Peace")).toContainText("✓ · 2 ways · 1 modifier");
  await expect(row(page, "Stop")).toContainText("✓");
});

test("a big training session ends with a reminder to save a file", async ({ page }) => {
  await loadSigns(page);
  const reminder = page.locator(".reminder");
  await expect(reminder).toHaveCount(0);
  await page.evaluate(() => localStorage.setItem("bandmate.notInFile.v1", JSON.stringify(["a", "b", "c"])));
  await page.waitForTimeout(1000);
  await page.reload();
  await page.getByRole("button", { name: /Train/ }).first().click();
  await page.locator(".sign-sets").getByLabel("Sign set").selectOption({ label: "Demo" });
  await expect(reminder).toContainText("You recorded 3 signs that are only in this browser.");
  const download = page.waitForEvent("download");
  await reminder.getByRole("button", { name: "Save to file" }).click();
  expect((await download).suggestedFilename()).toBe("bandmate-demo.json");
  await expect(reminder).toHaveCount(0);
});

test("the cheat sheet groups signs by meaning, and prints alone", async ({ page }) => {
  await loadSigns(page);
  await page.getByText("Cheat sheet: Demo").click();
  const sheet = page.locator(".cheat");
  await expect(sheet.locator("h3")).toHaveText(["Chords", "Rhythms", "Stop"]);
  await expect(sheet.locator(".item b")).toHaveText(["Point", "Peace", "Horns", "Stop"]);
  const peace = sheet.locator(".item").filter({ hasText: "Peace" });
  await expect(peace.locator("canvas")).toHaveCount(2);
  await expect(peace).toContainText("IV, G");
  await expect(peace).toContainText("+ move: minor");

  await page.evaluate(() => (window.print = () => void (document.title = "printed")));
  await sheet.getByRole("button", { name: "Print large" }).click();
  await expect(page).toHaveTitle("printed");
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("heading", { name: "Bandmate", exact: true })).toBeHidden();
  await expect(page.locator("#signList")).toBeHidden();
  await expect(peace).toBeVisible();
});

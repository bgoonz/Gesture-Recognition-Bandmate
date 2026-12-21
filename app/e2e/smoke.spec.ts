import { expect, test } from "@playwright/test";

test("loads, switches modes, and manages vocabularies in Settings", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (m) => m.type() === "error" && problems.push(`console: ${m.text()}`));
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));

  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Bandmate", exact: true })).toBeVisible();

  // Train / Play
  const train = page.getByRole("button", { name: /Train/ }).first();
  const play = page.getByRole("button", { name: /Play/ }).first();
  await play.click();
  await expect(play).toHaveClass(/on/);
  await train.click();
  await expect(train).toHaveClass(/on/);
  await expect(page.getByRole("heading", { name: "Train: teach hand signs" })).toBeVisible();

  // Settings
  await page.getByRole("button", { name: /Settings/ }).click();
  const settings = page.getByRole("complementary", { name: "Settings" });
  await expect(settings).toBeVisible();
  const card = (name: string) => settings.locator(".vocab").filter({ has: page.locator(".vname", { hasText: new RegExp(`^${name}$`) }) });

  // Create
  await settings.getByLabel("New vocabulary name").fill("Jazz");
  await settings.getByRole("button", { name: "+ New" }).click();
  await expect(card("Jazz")).toBeVisible();
  await expect(card("Jazz")).toContainText("in use");

  // Rename
  await card("Jazz").getByRole("button", { name: "Rename" }).click();
  await settings.getByLabel("Vocabulary name", { exact: true }).fill("Jazz set");
  await settings.getByRole("button", { name: "Save" }).click();
  await expect(card("Jazz set")).toBeVisible();

  // Mark Main
  await card("Jazz set").getByRole("button", { name: "Make Main" }).click();
  await expect(card("Jazz set")).toContainText("★ Main");
  await expect(card("Main")).not.toContainText("★ Main");

  // Delete (the Main one can't be deleted, so hand Main back first)
  await card("Main").getByRole("button", { name: "Make Main" }).click();
  page.once("dialog", (d) => void d.accept());
  await card("Jazz set").getByRole("button", { name: "Delete" }).click();
  await expect(card("Jazz set")).toHaveCount(0);
  await expect(card("Main")).toContainText("★ Main");

  expect(problems).toEqual([]);
});

test("starts camera and sound with the fake webcam and runs without errors", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (m) => m.type() === "error" && problems.push(`console: ${m.text()}`));
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));

  await page.goto("/");
  await page.getByRole("button", { name: "Start camera + sound" }).click();
  await expect(page.getByRole("button", { name: "Running" })).toBeVisible({ timeout: 90_000 });
  await expect(page.locator(".hidden-note")).toHaveCount(0);

  // A key press plays a chord through the scheduler and shows up in the MIDI log.
  await page.keyboard.press("1");
  await expect(page.locator("#log")).toContainText("Note On", { timeout: 5000 });
  await page.keyboard.press("Escape");

  expect(problems).toEqual([]);
});

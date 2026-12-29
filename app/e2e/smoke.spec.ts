import { expect, test } from "@playwright/test";

test("loads, switches modes, and manages sign sets in Train", async ({ page }) => {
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

  // Sign sets: no picker until there is a second one
  const sets = page.locator(".sign-sets");
  const picker = sets.getByLabel("Sign set");
  await expect(picker).toHaveCount(0);
  const card = (name: string) => sets.locator(".vocab").filter({ has: page.locator(".vname", { hasText: new RegExp(`^${name}$`) }) });

  // Create
  await sets.getByRole("button", { name: "New set" }).click();
  await sets.getByLabel("New set name").fill("Jazz");
  await sets.getByRole("button", { name: "Start empty" }).click();
  await expect(picker.locator("option:checked")).toHaveText("Jazz");
  await sets.getByRole("button", { name: "Manage sets" }).click();
  await expect(card("Jazz")).toContainText("in use");

  // Rename
  await card("Jazz").getByRole("button", { name: "Rename" }).click();
  await sets.getByLabel("Set name", { exact: true }).fill("Jazz set");
  await sets.getByRole("button", { name: "Save", exact: true }).click();
  await expect(card("Jazz set")).toBeVisible();

  // Make it the default
  await card("Jazz set").getByRole("button", { name: "Make default" }).click();
  await expect(card("Jazz set").locator(".tag.main")).toHaveText("default");
  await expect(card("Main").locator(".tag.main")).toHaveCount(0);

  // Delete (the default one can't be deleted, so hand that back first)
  await card("Main").getByRole("button", { name: "Make default" }).click();
  await card("Jazz set").getByRole("button", { name: "Delete" }).click();
  await expect(card("Jazz set")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(card("Jazz set")).toBeVisible();
  await card("Jazz set").getByRole("button", { name: "Delete" }).click();
  await expect(card("Jazz set")).toHaveCount(0);
  await expect(card("Main").locator(".tag.main")).toHaveText("default");
  await expect(card("Main").getByRole("button", { name: "Delete" })).toHaveCount(0);
  await expect(picker).toHaveCount(0);

  expect(problems).toEqual([]);
});

test("starts camera and sound with the fake webcam and runs without errors", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (m) => m.type() === "error" && problems.push(`console: ${m.text()}`));
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));

  await page.goto("/");
  await page.getByRole("button", { name: "Start camera + sound" }).click();
  await expect(page.getByRole("button", { name: "Camera on" })).toBeVisible({ timeout: 90_000 });
  await expect(page.locator(".hidden-note")).toHaveCount(0);

  // A key press plays a chord through the scheduler and shows up in the MIDI log.
  await page.keyboard.press("1");
  await expect(page.locator("#log")).toContainText("Note On", { timeout: 5000 });
  await page.keyboard.press("Escape");

  expect(problems).toEqual([]);
});

test("keeps a beat going when the camera goes away, but lets go of a held chord", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start camera + sound" }).click();
  await expect(page.getByRole("button", { name: "Camera on" })).toBeVisible({ timeout: 90_000 });
  const playing = page.locator(".sub").first();
  await page.getByRole("button", { name: "Congas" }).click();
  await page.keyboard.press("1");
  await expect(playing).toContainText("I in", { timeout: 10_000 });
  await expect(playing).toContainText("congas");

  await page.locator("video").evaluate((v: HTMLVideoElement) => (v.srcObject as MediaStream).getVideoTracks()[0].dispatchEvent(new Event("ended")));
  await expect(page.getByText("The camera was disconnected.").first()).toBeVisible();
  await expect(playing).not.toContainText("I in", { timeout: 10_000 });
  await expect(playing).toContainText("congas");
});

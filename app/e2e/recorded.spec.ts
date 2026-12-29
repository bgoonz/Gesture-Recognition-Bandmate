import { expect, test, type Page } from "@playwright/test";

const RECORDINGS = "**/sounds/band/**";
const recorded = (page: Page) => page.getByRole("complementary", { name: "Settings" }).getByLabel("Recorded instruments");

async function start(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start camera + sound" }).click();
  await expect(page.getByRole("button", { name: "Camera on" })).toBeVisible({ timeout: 90_000 });
}

test("the recorded instruments load by themselves, and one tick compares them with the synth", async ({ page }) => {
  await start(page);
  await expect(page.locator("#log")).toContainText("Recorded drums, bass and electric piano loaded.");
  await page.getByRole("button", { name: /Settings/ }).click();
  await expect(recorded(page)).toBeChecked();
  await recorded(page).uncheck();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("bandmate.settings.v1")!).recorded)).toBe(false);
});

test("with the synth chosen, nothing is downloaded until the recordings are wanted", async ({ page }) => {
  let asked = 0;
  await page.route(RECORDINGS, (route) => (asked++, route.continue()));
  await page.addInitScript(() => localStorage.setItem("bandmate.settings.v1", JSON.stringify({ recorded: false })));
  await start(page);
  expect(asked).toBe(0);
  await page.getByRole("button", { name: /Settings/ }).click();
  await recorded(page).check();
  await expect(page.locator("#log")).toContainText("Recorded drums, bass and electric piano loaded.");
});

test("starting doesn't wait for the recordings, and without them the synth plays", async ({ page }) => {
  let fail = () => {};
  const held = new Promise<void>((resolve) => (fail = resolve));
  await page.route(RECORDINGS, async (route) => {
    await held;
    await route.abort();
  });
  await start(page);
  await page.keyboard.press("1");
  await expect(page.locator("#log")).toContainText("Note On");
  fail();
  await expect(page.locator("#log")).toContainText("The recorded instruments couldn't be loaded, so the synth plays instead.");
});

import { expect, test, type Page } from "@playwright/test";

/** The real app and camera loop, with generated hands instead of what the camera sees. */
async function openWithHands(page: Page) {
  await page.addInitScript(() => {
    // Nothing is spoken here; what would be is kept.
    const w = window as unknown as { said: string[] };
    w.said = [];
    const voice = { localService: true, default: true, lang: "en-US", name: "Test" };
    Object.defineProperty(window, "speechSynthesis", { value: { getVoices: () => [voice], cancel: () => {}, speak: (u: { text: string }) => w.said.push(u.text) } });
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: class { text: string; constructor(text: string) { this.text = text; } } });
  });
  await page.goto("/");
  await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { WorkerHandTracker } = await load("/src/services/workerHandTracker.ts");
    const { handAt } = await load("/src/core/signs/motion/testing.ts");
    const w = window as unknown as { hand: { open: number; busy?: boolean } | null };
    w.hand = null;
    WorkerHandTracker.prototype.detect = async () => {
      if (!w.hand) return [];
      const jitter = () => (Math.random() - 0.5) * 0.004;
      const t = performance.now() / 300;
      const move = w.hand.busy ? { x: 0.05 * Math.sin(t), y: 0.05 * Math.cos(t * 1.3), open: 0.1 * Math.sin(t) } : { x: 0, y: 0, open: 0 };
      return [{ lm: handAt(0.5 + move.x + jitter(), 0.5 + move.y + jitter(), { size: 0.12, open: w.hand.open + move.open + jitter() * 4 }), handedness: "Right" }];
    };
  });
}
const show = (page: Page, hand: { open: number; busy?: boolean } | null) => page.evaluate((h) => void ((window as unknown as { hand: unknown }).hand = h), hand);
const said = (page: Page) => page.evaluate(() => (window as unknown as { said: string[] }).said);

test.describe("a new player", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("gets from the first screen to a chord with one sign, then to Play", async ({ page }) => {
    const problems: string[] = [];
    page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
    page.on("pageerror", (e) => problems.push(e.message));
    await openWithHands(page);
    const panel = page.locator(".first-run-panel");
    const guide = page.locator(".guide");
    await expect(page.locator("header")).toHaveCount(0);
    await panel.getByRole("button", { name: "Start camera and sound" }).click();

    // It waits for a hand, not for a clock.
    await expect(guide.getByText("Show me your hand")).toBeVisible({ timeout: 90_000 });
    await expect(page.locator(".mic-question")).toHaveCount(0);
    await show(page, { open: 1 });
    await expect(page.locator(".stage.recording")).toBeVisible({ timeout: 10_000 });
    await show(page, null);
    await expect(guide.getByText("I can't see your hand")).toBeVisible();
    await show(page, { open: 1 });

    // Hand down, hand up: the chord.
    await expect(panel.getByRole("heading", { name: "Got it. Now drop your hand" })).toBeVisible({ timeout: 10_000 });
    await show(page, null);
    await expect(panel.getByRole("heading", { name: "Now show it again" })).toBeVisible();
    await show(page, { open: 1 });
    await expect(panel.getByRole("heading", { name: "That's the D chord!" })).toBeVisible();

    // What not signing looks like, for someone without an instrument.
    await panel.getByRole("button", { name: "Next" }).click();
    await panel.getByLabel("I play").selectOption({ label: "No instrument" });
    await expect(panel.getByRole("heading", { name: "Now show it what not signing looks like" })).toBeVisible();
    await show(page, { open: 0.2, busy: true });
    await panel.getByRole("button", { name: "Record 30 seconds" }).click();
    await expect(panel.getByRole("heading", { name: "You're ready" })).toBeVisible({ timeout: 50_000 });
    expect((await said(page)).join(" ")).not.toMatch(/drum|stick/i);

    await panel.getByRole("button", { name: "Play", exact: true }).click();
    await expect(page.locator("header")).toBeVisible();
    await expect(page.locator(".now-playing .chord")).toHaveText("—");
    await show(page, { open: 1 });
    await expect(page.locator(".now-playing .chord")).toHaveText("D");

    // Next time, straight to the app.
    await page.waitForTimeout(500);
    await page.reload();
    await expect(page.locator("header")).toBeVisible();
    await expect(panel).toHaveCount(0);
    expect(problems).toEqual([]);
  });

  test("can skip to the whole app", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Skip this and show me the whole app" }).click();
    await expect(page.getByRole("heading", { name: "Train: teach hand signs" })).toBeVisible();
    await page.reload();
    await expect(page.locator("header")).toBeVisible();
  });
});

test("after a recording: show it back, hear it, and learn that it clashes", async ({ page }) => {
  await openWithHands(page);
  await page.evaluate(() => localStorage.setItem("bandmate.settings.v1", JSON.stringify({ instrument: "none", micAsked: true, kazoo: false })));
  await page.reload();
  await openWithHands(page);
  await page.getByRole("button", { name: "Start camera + sound" }).click();
  await expect(page.getByRole("button", { name: "Camera on" })).toBeVisible({ timeout: 90_000 });
  const card = page.locator(".sign-check");
  const chord = page.locator(".now .chord");

  await page.getByRole("button", { name: "+ New sign" }).click();
  await show(page, { open: 1 });
  await page.locator(".editor").getByRole("button", { name: "● Record" }).click();
  await expect(card.getByText("Drop your hand")).toBeVisible({ timeout: 40_000 });
  await expect(chord).toHaveText("—"); // the hand still up from recording plays nothing
  await show(page, null);
  await expect(card.getByText("Now show it to me")).toBeVisible();
  await show(page, { open: 1 });
  await expect(card.getByText("That's the D chord")).toBeVisible();
  await expect(card.getByText("Strong")).toBeVisible();
  await expect(chord).toHaveText("D");
  await expect(chord).toHaveText("—", { timeout: 6000 }); // only for a moment

  // The next one, the same shape by mistake.
  await card.getByRole("button", { name: "Teach another sign" }).click();
  await expect(card.getByText("Drop your hand")).toBeVisible({ timeout: 40_000 });
  await show(page, null);
  await expect(card.getByText("Now show it to me")).toBeVisible();
  await show(page, { open: 1 });
  await expect(card.getByText("Clashes with Sign 1")).toBeVisible({ timeout: 12_000 });
  await expect(page.locator(".variant .verdict")).toHaveText("Clashes with Sign 1");

  // Another shape puts it right.
  await show(page, { open: 0.1 });
  await card.getByRole("button", { name: "Use another shape" }).click();
  await expect(card.getByText("Drop your hand")).toBeVisible({ timeout: 40_000 });
  await show(page, null);
  await expect(card.getByText("Now show it to me")).toBeVisible();
  await show(page, { open: 0.1 });
  await expect(card.getByText("That's the Em chord")).toBeVisible();
  await expect(card.getByText("Strong")).toBeVisible();
});

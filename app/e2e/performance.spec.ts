import { expect, test, type Page } from "@playwright/test";

/** Play with the camera running. Without recordings the app goes to Train first, so switch. */
async function play(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "② Play" }).click();
  await page.getByRole("button", { name: "Start camera + sound" }).click();
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(page.getByRole("button", { name: "Camera on" })).toBeVisible({ timeout: 90_000 });
  await page.getByRole("button", { name: "② Play" }).click();
}
const part = (page: Page, name: string) => page.locator(".part-lights li").filter({ hasText: name });

test("Play shows the chord, the parts and Panic; the workshop is behind Details", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await play(page);
  const chord = page.locator(".chord");
  const outcome = page.locator(".outcome");

  // The same video carries on in the small picture.
  expect(await page.locator("video").evaluate((v: HTMLVideoElement) => !!v.srcObject && !v.paused)).toBe(true);
  await expect(page.locator("#log")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Settings/ })).toHaveCount(0);

  await page.keyboard.press("4");
  await expect(chord).toHaveText("G");
  await expect(outcome).toContainText("G");
  expect(await chord.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThan(160);
  await page.keyboard.press("d");
  await expect(outcome).toContainText("Drone on");
  await expect(part(page, "Drone")).toHaveClass("on");
  await page.keyboard.press("d");
  await expect(outcome).toContainText("Drone off");
  await expect(part(page, "Drone")).toHaveClass("off");

  // Details brings the workshop back beside it. Changes on the next bar wait, and say so.
  await page.getByRole("button", { name: "Details" }).click();
  await expect(page.locator("#log")).toContainText("Note On");
  await page.getByRole("button", { name: "Right away" }).click();
  await page.getByLabel("Time signature").selectOption("5/4");
  await expect(page.locator(".beats span")).toHaveCount(5, { timeout: 8000 });
  await page.getByLabel("Tempo (BPM)").fill("60");
  await page.getByLabel("Tempo (BPM)").press("Enter");
  await expect(async () => {
    await page.getByRole("button", { name: "Congas" }).click();
    await expect(part(page, "Congas")).toHaveClass(/coming|leaving/, { timeout: 300 });
  }).toPass();
  await expect(part(page, "Congas")).toHaveClass(/^(on|off)$/, { timeout: 8000 });
  await page.getByRole("button", { name: "Hide details" }).click();

  await page.getByRole("button", { name: "Panic" }).click();
  await expect(chord).toHaveText("—");
  await expect(outcome).toContainText("All stopped");
  expect(problems).toEqual([]);
});

test("a lost camera is said in large words, and again when it is back", async ({ page }) => {
  await play(page);
  await page.keyboard.press("1");
  await expect(page.locator(".chord")).toHaveText("D");
  await page.locator("video").evaluate((v: HTMLVideoElement) => (v.srcObject as MediaStream).getVideoTracks()[0].dispatchEvent(new Event("ended")));
  const banner = page.locator(".problems b");
  await expect(banner).toContainText("Camera lost. Reconnecting.");
  expect(await banner.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(28);
  await expect(page.locator(".outcome")).toContainText("Camera back", { timeout: 10_000 });
  await expect(page.locator(".outcome")).toContainText("Show your chord again");
  await expect(banner).toHaveCount(0);
});

test("the same sign says whether it brought the congas in or took them out", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "② Play" }).click();
  const show = () => page.evaluate(async () => {
    // A second app instance, fed with generated hands instead of the camera. It shares the screen's state.
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { Bandmate } = await load("/src/bandmate/Bandmate.ts");
    const { handAt, rng } = await load("/src/core/signs/motion/testing.ts");
    const { handFeature } = await load("/src/core/signs/features.ts");
    const w = window as unknown as { fed?: { app: InstanceType<typeof Bandmate>; t: number } };
    const r = rng(5);
    const hand = () => handAt(0.5 + r() * 0.002, 0.5, { size: 0.1, open: 1 + r() * 0.03 });
    if (!w.fed) {
      const app = new Bandmate();
      app.updateSettings({ quant: "none" });
      app.commitSigns([...app.signs, { id: "c", name: "Open hand", intent: { type: "RHYTHM_TOGGLE", pattern: "congas" }, variants: [{ id: "v", samples: Array.from({ length: 12 }, () => handFeature(hand(), "Right")) }] }]);
      app.setMode("play");
      w.fed = { app, t: 1000 };
    }
    const { fed } = w;
    const video = { videoWidth: 480, videoHeight: 480 };
    for (let i = 0; i < 20; i++) fed.app.onHands([{ lm: hand(), handedness: "Right" }], video, (fed.t += 33));
    for (let i = 0; i < 20; i++) fed.app.onHands([], video, (fed.t += 33));
  });
  await show();
  await expect(page.locator(".outcome")).toContainText("Congas in");
  await show();
  await expect(page.locator(".outcome")).toContainText("Congas out");
});

// The page gets Esc here either way, so this can't show that the browser hands it over (see fullScreen.ts).
test("in full screen, Esc still stops the music", async ({ page }) => {
  await play(page);
  await page.keyboard.press("1");
  await expect(page.locator(".chord")).toHaveText("D");
  await page.getByRole("button", { name: "Full screen" }).click();
  await expect(page.getByRole("button", { name: "Leave full screen" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".chord")).toHaveText("—");
});

for (const [name, width, height] of [["laptop", 1280, 720], ["half a window", 720, 900], ["low half", 1440, 450]] as const) {
  test(`everything in Play fits without scrolling: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await play(page);
    for (const key of ["7", "d"]) await page.keyboard.press(key); // C#dim, the longest name in the key
    await expect(page.locator(".chord")).toHaveText("C#dim");
    const cut = await page.evaluate(() => {
      const inside = (sel: string) => [...document.querySelectorAll(sel)].filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width === 0 || r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1;
      }).map((el) => el.textContent || sel);
      return ["header button", ".chord", ".beats", ".part-lights li", ".stage"].flatMap(inside);
    });
    expect(cut).toEqual([]);
  });
}

import { expect, test } from "@playwright/test";

test("only the closest hand counts, unless both hands are turned on in Settings", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Settings/ }).click();
  const both = page.getByLabel("Use both hands for signs");
  await expect(both).not.toBeChecked();
  await both.check();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("bandmate.settings.v1")!).bothHands)).toBe(true);
  await both.uncheck();

  const played = await page.evaluate(async () => {
    // A second app instance, fed with generated hands instead of the camera.
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { Bandmate } = await load("/src/bandmate/Bandmate.ts");
    const { handAt, rng } = await load("/src/core/signs/motion/testing.ts");
    const { handFeature } = await load("/src/core/signs/features.ts");
    const app = new Bandmate();
    app.updateSettings({ tonic: "D", mode: "major", quant: "none", bothHands: false });
    const r = rng(5);
    const lm = (x: number, size: number, open: number) => handAt(x + r() * 0.002, 0.5, { size, open });
    const sign = (id: string, open: number, degree: number) => ({ id, name: id, intent: { type: "SET_CHORD", degree }, variants: [{ id: "v", samples: Array.from({ length: 12 }, () => handFeature(lm(0.5, 0.1, open + r() * 0.03), "Right")) }] });
    app.commitSigns([...app.signs, sign("one", 1, 0), sign("four", 0.5, 3)]);
    app.setMode("play");
    let t = 1000;
    const show = (nearOpen: number, farOpen: number) => {
      for (let i = 0; i < 20; i++) {
        const readings = [{ lm: lm(0.75, 0.05, farOpen), handedness: "Left" }, { lm: lm(0.3, 0.12, nearOpen), handedness: "Right" }];
        app.onHands(readings, { videoWidth: 480, videoHeight: 480 }, (t += 33));
      }
      return app.engine.currentChord?.name;
    };
    const out = [show(0, 1), show(1, 0.5), show(0.5, 1)];
    app.dispose();
    return out;
  });
  // The hand in the background shows chord I: nothing. Then the close one plays, whatever the other shows.
  expect(played).toEqual([undefined, "D", "G"]);
});

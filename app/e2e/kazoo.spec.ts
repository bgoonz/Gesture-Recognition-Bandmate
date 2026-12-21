import { expect, test, type Page } from "@playwright/test";

/** Stands in for the browser's speech recognition: say() delivers a finished sentence. */
async function fakeSpeech(page: Page) {
  await page.addInitScript(() => {
    class FakeRecognition {
      onresult: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        (window as unknown as { say: (t: string) => void }).say = (t) =>
          this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: t }], { isFinal: true })] });
      }
      stop() {}
      abort() {}
    }
    Object.assign(window, { SpeechRecognition: FakeRecognition, webkitSpeechRecognition: FakeRecognition });
  });
  return (text: string) => page.evaluate((t) => (window as unknown as { say: (t: string) => void }).say(t), text);
}

test("layers a looping chord progression over congas in 6/8, and undoes it", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  const say = await fakeSpeech(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Start camera + sound" }).click();
  await expect(page.getByRole("button", { name: "Running" })).toBeVisible({ timeout: 90_000 });

  const caption = page.locator(".caption");
  await say("Kazoo, bring in the congas");
  await expect(caption).toContainText("Congas now playing in 4/4", { timeout: 10_000 });
  await say("Kazoo, okay can you make them 6/8");
  await expect(caption).toContainText("Congas now playing in 6/8", { timeout: 10_000 });
  await say("Kazoo, put a chord progression over that");
  await expect(caption).toContainText("Congas and chords I V vi IV now playing in 6/8", { timeout: 10_000 });

  // D major: every chord of the loop comes around, then the first one again.
  const chordShown = page.locator(".chord");
  for (const chord of ["A", "Bm", "G", "D"]) await expect(chordShown).toHaveText(chord, { timeout: 10_000 });

  await say("Kazoo, undo");
  await expect(caption).toContainText("✓ Congas now playing in 6/8", { timeout: 10_000 });
  expect(problems).toEqual([]);
});

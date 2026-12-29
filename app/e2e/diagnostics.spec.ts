import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test("the health light, the hidden numbers, saved diagnostics and the rehearsal log", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (m) => m.type() === "error" && problems.push(`console: ${m.text()}`));
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  await page.goto("/");
  await expect(page.locator(".health")).toHaveCount(0); // nothing to report before Start
  await page.getByRole("button", { name: "Start camera + sound" }).click();
  await expect(page.getByRole("button", { name: "Camera on" })).toBeVisible({ timeout: 90_000 });
  await expect(page.locator(".health")).toBeVisible();

  const numbers = page.getByLabel("Performance numbers");
  await expect(numbers).toHaveCount(0);
  await page.keyboard.press("h");
  await expect(numbers).toContainText("Hand tracking");
  await expect(numbers).toContainText("Picture size");

  await page.getByPlaceholder(/Type what you'd say/).fill("bring in the congas");
  await page.keyboard.press("Enter");
  await expect(page.locator(".sub").first()).toContainText("congas", { timeout: 10_000 });

  const [file] = await Promise.all([page.waitForEvent("download"), numbers.getByRole("button", { name: "Save diagnostics" }).click()]);
  const text = readFileSync(await file.path(), "utf8");
  expect(JSON.parse(text)).toHaveProperty("seconds");
  expect(text).toContain("bring in the congas");
  await page.keyboard.press("h");
  await expect(numbers).toHaveCount(0);

  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByText("Rehearsal log", { exact: true }).click();
  await expect(page.locator(".rehearsal")).toHaveCount(1);
  await expect(page.locator(".rehearsal")).toContainText("1 for Kazoo");

  // The next visit still has it.
  await page.reload();
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByText("Rehearsal log", { exact: true }).click();
  await expect(page.locator(".rehearsal")).toContainText("1 for Kazoo");
  expect(problems).toEqual([]);
});

test("a saved sign test opens and shows what was caught and what went off by itself", async ({ page }) => {
  await page.goto("/");
  const recording = await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { generateHands } = await load("/src/core/replay/generated.ts");
    const { CIRCLE, SWIPE_OUT } = await load("/src/core/signs/motion/testing.ts");
    return JSON.stringify(generateHands({ moves: { "Swipe out": SWIPE_OUT, Circle: CIRCLE }, times: 4, playingSeconds: 10 }));
  });
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByText("Test my signs", { exact: true }).click();
  await page.locator(".settings input[type=file], details input[type=file]").last().setInputFiles({ name: "test.json", mimeType: "application/json", buffer: Buffer.from(recording) });
  const result = page.locator(".test-result");
  await expect(result).toContainText("Swipe out: caught 2 of 2", { timeout: 30_000 });
  await expect(result).toContainText("no false triggers");
});

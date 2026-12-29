import { expect, test, type Page } from "@playwright/test";

const start = async (page: Page) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start camera + sound" }).click();
  await expect(page.getByRole("button", { name: "Camera on" })).toBeVisible({ timeout: 90_000 });
  await page.getByRole("button", { name: "Not now" }).click();
};
const ask = async (page: Page, text: string) => {
  await page.getByLabel("Ask Kazoo").fill(text);
  await page.getByLabel("Ask Kazoo").press("Enter");
};

test("chooses the exact notes of a sign's chord, and they are still there after a reload", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "+ New sign" }).click();
  await page.getByRole("button", { name: "Choose the exact notes" }).click();
  const editor = page.getByRole("group", { name: "Exact notes" });
  const lit = editor.locator(".piano [aria-pressed=true]");
  await expect(editor.locator(".chord-name")).toHaveText("D");
  await expect(lit).toHaveCount(3);

  await editor.getByRole("button", { name: "C5", exact: true }).click();
  await expect(editor.locator(".chord-name")).toHaveText("D7");
  await editor.getByLabel("Bass").selectOption({ label: "G" });
  const row = page.locator("#signList tr").filter({ hasText: "Sign 1" });
  await expect(row).toContainText("chord D7 (exact notes)");
  const c5 = editor.getByRole("button", { name: "C5", exact: true });
  await expect(editor.getByRole("button", { name: "Octave up" })).toBeDisabled(); // C5 up would run off the keyboard
  await editor.getByRole("button", { name: "Octave down" }).click();
  await expect(c5).toHaveAttribute("aria-pressed", "false");
  await editor.getByRole("button", { name: "Octave up" }).click();
  await expect(c5).toHaveAttribute("aria-pressed", "true");

  await page.waitForTimeout(500); // signs are saved a moment after the last change
  await page.reload();
  await row.click();
  await expect(lit).toHaveCount(4);
  await expect(editor.getByLabel("Bass").locator("option:checked")).toHaveText("G");
  // A plain chord from the menu again.
  await page.getByLabel("Chord", { exact: true }).selectOption({ index: 4 });
  await expect(row).toContainText("chord IV");
});

test("loops what was played, adds a layer, takes it off and undoes", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await start(page);
  await ask(page, "tempo 200");
  const meter = page.locator(".loop-meter");
  await page.locator("h1").click();

  // Two chords, a bar (1.2 s) each, on the same keys as the chord signs' actions.
  await page.keyboard.press("1");
  await page.waitForTimeout(1200);
  await page.keyboard.press("5");
  await page.waitForTimeout(600);
  await page.keyboard.press("l");
  await expect(page.locator(".caption")).toContainText(/Looping \d bars? from the next bar/);
  await expect(meter).toBeVisible();
  await expect(meter.locator("i.on")).toHaveCount(1, { timeout: 5000 });
  // Hands off: both chords keep coming round.
  const chord = page.locator(".now .chord");
  for (const name of ["D", "A", "D", "A"]) await expect(chord).toHaveText(name, { timeout: 6000 });

  await page.keyboard.press("4");
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: /Play$/ }).first().click();
  await expect(page.locator(".part-lights li").filter({ hasText: "Loop" })).toHaveClass("on");
  await page.getByRole("button", { name: "Details" }).click();
  await page.getByRole("button", { name: "⟳ Loop that" }).click();
  await expect(meter).toHaveAttribute("aria-label", /2 layers/);
  await page.getByRole("button", { name: "Take off last layer" }).click();
  await expect(meter).not.toHaveAttribute("aria-label", /2 layers/);
  await page.getByRole("button", { name: "Mute loop" }).click();
  await expect(meter).toHaveCount(0);
  await page.getByRole("button", { name: "Bring loop back" }).click();
  await expect(meter).toBeVisible();

  await page.getByRole("button", { name: /Train$/ }).first().click();
  await ask(page, "stop the loop");
  await expect(meter).toHaveCount(0);
  await ask(page, "undo");
  await expect(meter).toBeVisible();
  expect(problems).toEqual([]);
});

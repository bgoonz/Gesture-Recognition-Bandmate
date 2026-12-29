import { expect, test } from "@playwright/test";

test("Esc stops the music right after a menu was used, and closes Settings without stopping it", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start camera + sound" }).click();
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(page.getByRole("button", { name: "Camera on" })).toBeVisible({ timeout: 90_000 });
  const chord = page.locator(".chord");
  const key = page.locator("header select").first();

  // The menu still has the keyboard: Esc works anyway.
  await page.keyboard.press("1");
  await expect(chord).toHaveText("D");
  await key.focus();
  await page.keyboard.press("Escape");
  await expect(chord).toHaveText("—");

  // Changed with the mouse, a menu lets go of the keyboard, so D is the drone and not a key.
  await key.dispatchEvent("pointerdown");
  await key.selectOption("E");
  await expect(key).not.toBeFocused();
  await page.keyboard.press("d");
  await expect(page.locator(".now .sub")).toContainText("drone");
  await expect(key).toHaveValue("E");

  await page.getByRole("button", { name: /Settings/ }).click();
  const settings = page.getByRole("complementary", { name: "Settings" });
  await page.keyboard.press("Escape");
  await expect(settings).toHaveCount(0);
  await expect(page.locator(".now .sub")).toContainText("drone");
  await page.keyboard.press("Escape");
  await expect(page.locator(".now .sub")).toHaveText("silent");
});

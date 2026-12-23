import { expect, test } from "@playwright/test";

test("a sign is renamed by clicking its name, the built-in ones too", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "+ New sign" }).click();
  const rows = page.locator("#signList tr");
  const field = page.locator("#signList").getByLabel("Name of the sign");
  const rename = async (row: number, name: string) => {
    await rows.nth(row).locator(".sign-name").click();
    await expect(field).toBeFocused();
    await field.fill(name);
    await field.press("Enter");
  };

  await rename(2, "Fist");
  await expect(rows.nth(2)).toContainText("Fist");
  await rename(1, "Freeze");
  await expect(rows.nth(1)).toContainText("Freeze");
  await expect(rows.nth(1)).toContainText("pauses everything");
  await rename(0, "Drumming");
  await expect(rows.nth(0)).toContainText("never triggers");
  await expect(page.getByText("Drumming (first row)")).toBeVisible();

  // A name already in use is refused, and Esc leaves the old one.
  await rename(2, "freeze");
  await expect(page.locator("#signList").getByRole("alert")).toHaveText("Another sign is already called Freeze.");
  await field.press("Escape");
  await expect(rows.nth(2)).toContainText("Fist");

  // Leaving the field keeps the name; it is still there after a reload.
  await rows.nth(2).locator(".sign-name").click();
  await field.fill("Open hand");
  await page.getByRole("heading", { name: "Train: teach hand signs" }).click();
  await expect(rows.nth(2)).toContainText("Open hand");
  await expect(page.locator(".editor").getByLabel("Name of the sign")).toHaveValue("Open hand");
  await page.waitForTimeout(1000); // signs save a moment after a change
  await page.reload();
  await expect(page.locator("#signList .sign-name")).toHaveText(["Drumming", "Freeze", "Open hand"]);
});

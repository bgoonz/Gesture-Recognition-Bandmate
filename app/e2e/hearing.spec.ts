import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

// Kazoo's own hearing, for real: the browser's pretend microphone plays a computer-made voice that
// says "Kazoo, bring in the congas" and, some seconds later, "Kazoo, stop" twice, as people do.
const sound = fileURLToPath(new URL("./sounds/kazoo-congas-then-stop.wav", import.meta.url));
test.use({
  permissions: ["camera", "microphone"],
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", `--use-file-for-fake-audio-capture=${sound}%noloop`] },
});

test("hears its name and what follows on this computer, and stops on “Kazoo, stop”", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("bandmate.settings.v1", JSON.stringify({ hearing: "own", micAsked: true, kazoo: true })));
  await page.goto("/");
  test.skip(!(await page.request.get("/hearing/files.json")).headers()["content-type"]?.includes("json"), "the speech models aren't downloaded");
  const elsewhere: string[] = [];
  page.on("request", (r) => !/^(?:http:\/\/127\.0\.0\.1|data:|blob:)/.test(r.url()) && elsewhere.push(r.url()));
  await page.getByRole("button", { name: "Start camera + sound" }).click();
  const log = page.locator(".kazoo-log");
  await expect(log).toContainText("bring in the congas", { ignoreCase: true, timeout: 90_000 });
  await expect(page.locator(".caption")).toContainText("Congas now playing", { timeout: 10_000 });
  await expect(page.locator(".now .sub, .hud .sub, .sub").first()).toContainText("silent", { timeout: 15_000 });
  await expect(log).toContainText("stop");
  expect(elsewhere.filter((u) => !/mediapipe|salamander/.test(u))).toEqual([]);
});

test("a microphone can be chosen, and Kazoo's own hearing is off until it is", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "⚙ Settings" }).click();
  await expect(page.getByLabel("Kazoo hears with")).toHaveValue("browser");
  await page.getByLabel("Kazoo hears with").selectOption("own");
  await expect(page.getByText("Kazoo now listens on this computer")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByLabel("Kazoo hears with")).toHaveValue("own");
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Start camera + sound" }).click();
  await page.getByRole("button", { name: "Yes, listen" }).click();
  await page.getByRole("button", { name: "⚙ Settings" }).click();
  const mic = page.getByLabel("Kazoo's microphone");
  await expect(mic.locator("option")).not.toHaveCount(1);
  await mic.selectOption({ index: 1 });
  await expect(page.getByRole("button", { name: /Kazoo listening/ })).toContainText("listening");
});

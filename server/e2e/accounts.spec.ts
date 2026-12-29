import { expect, test, type Browser, type Page } from "@playwright/test";
import { APP } from "../playwright.config";

/** The first run is over: these tests are about the whole app. */
const storageState = { cookies: [], origins: [{ origin: APP, localStorage: [{ name: "bandmate.firstRun.v1", value: "true" }] }] };
/** A computer of its own: nothing is shared with the others but the account. */
const computer = async (browser: Browser) => (await browser.newContext({ permissions: ["camera"], storageState })).newPage();
const drawer = (page: Page) => page.getByRole("complementary", { name: "Settings" });
const account = (page: Page) => drawer(page).getByRole("region", { name: "Account" });
const openSettings = (page: Page) => page.getByRole("button", { name: /Settings/ }).click();

async function signIn(page: Page, as = "demo-drummer") {
  if (page.url() === "about:blank") await page.goto("/");
  await openSettings(page);
  await account(page).getByRole("button", { name: "Sign in with GitHub" }).click();
  await page.getByRole("link", { name: as }).click();
}
const signedIn = async (page: Page, as = "demo-drummer") => {
  await signIn(page, as);
  await expect(account(page)).toContainText(`Signed in as ${as}`);
  await expect(account(page)).toContainText("Everything is saved to your account.");
  expect(page.url()).not.toContain("signin"); // the code doesn't stay in the address
};

async function newSet(page: Page, name: string) {
  const sets = page.locator(".sign-sets");
  await sets.getByRole("button", { name: "New set" }).click();
  await sets.getByLabel("New set name").fill(name);
  await sets.getByRole("button", { name: "Start empty" }).click();
}
const setNames = (page: Page) => page.locator(".sign-sets").getByLabel("Sign set").locator("option");

test("signs and settings follow you to another computer, and nothing is asked of you after that", async ({ browser }) => {
  const [one, two] = [await computer(browser), await computer(browser)];
  await one.goto("/");
  await newSet(one, "Jazz");
  await signedIn(one);
  await drawer(one).getByLabel("7th chords").check();
  await expect(account(one)).toContainText("Saving to your account…");
  await expect(account(one)).toContainText("Everything is saved to your account.");

  await signedIn(two);
  await expect(drawer(two).getByLabel("7th chords")).toBeChecked();
  await drawer(two).getByRole("button", { name: "Close" }).click();
  await expect(setNames(two)).toHaveText(["Main (default)", "Jazz"]);

  await two.reload(); // still signed in, and still there
  await expect(setNames(two)).toHaveText(["Main (default)", "Jazz"]);
  await openSettings(two);
  await expect(account(two)).toContainText("Signed in as demo-drummer");
});

test("Kazoo understands your own wording without a key, and your own key still comes first", async ({ browser }) => {
  const page = await computer(browser);
  await signedIn(page, "demo-partner");
  await expect(drawer(page)).toContainText("Not needed while you are signed in");
  await drawer(page).getByRole("button", { name: "Close" }).click();
  await page.getByLabel("Ask Kazoo").fill("give it a bit more oomph please");
  await page.getByLabel("Ask Kazoo").press("Enter");
  await expect(page.locator(".caption")).toContainText(/Intensity/i);

  let direct = 0;
  await page.route("https://openrouter.ai/**", (route) => {
    direct++;
    return route.fulfill({ json: { choices: [{ message: { role: "assistant", content: "Straight from your key" } }] } });
  });
  await openSettings(page);
  await drawer(page).getByPlaceholder("sk-or-…").fill("my-own-key");
  await drawer(page).getByRole("button", { name: "Close" }).click();
  await page.getByLabel("Ask Kazoo").fill("give it even more oomph please");
  await page.getByLabel("Ask Kazoo").press("Enter");
  await expect(page.locator(".caption")).toContainText("Straight from your key");
  expect(direct).toBe(1);
});

test("someone who isn't on the list is told so, and keeps what they have", async ({ browser }) => {
  const page = await computer(browser);
  await page.goto("/");
  await newSet(page, "Mine");
  await signIn(page, "demo-stranger");
  await expect(account(page)).toContainText("isn't on this server's list");
  await expect(account(page).getByRole("button", { name: "Sign in with GitHub" })).toBeVisible();
  await drawer(page).getByRole("button", { name: "Close" }).click();
  await expect(setNames(page)).toHaveText(["Main (default)", "Mine"]);
});

test("while playing there is no sign-in and nothing goes to the server; it catches up afterwards", async ({ browser }) => {
  const page = await computer(browser);
  await signedIn(page);
  await drawer(page).getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: /Start camera/ }).click();
  await expect(page.getByRole("button", { name: "Camera on" })).toBeVisible({ timeout: 45_000 }); // without signs, starting ends in Train
  await page.getByRole("button", { name: /Play/ }).first().click();
  await page.getByRole("button", { name: "Details" }).click();

  const asked: string[] = [];
  page.on("request", (r) => /\/(items|auth|ai)\b/.test(new URL(r.url()).pathname) && !r.url().includes("/src/") && asked.push(r.url()));
  await openSettings(page);
  await expect(drawer(page).getByLabel("Metronome")).toBeVisible();
  await expect(account(page)).toHaveCount(0);
  await drawer(page).getByLabel("Metronome").check();
  await page.waitForTimeout(4500); // longer than it waits after a change
  expect(asked).toEqual([]);

  await drawer(page).getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: /Train/ }).first().click();
  await expect.poll(() => asked.length, { timeout: 15_000 }).toBeGreaterThan(0);
});

test("with the server gone, everything works from this computer", async ({ browser }) => {
  const page = await computer(browser);
  await signedIn(page);
  await page.route(/\/(items|ai)\b(?!.*\.ts)/, (route) => route.abort());
  await page.reload();
  await expect(page.getByRole("heading", { name: "Bandmate", exact: true })).toBeVisible();
  await newSet(page, "Offline");
  await expect(setNames(page).last()).toHaveText("Offline");
  await openSettings(page);
  await expect(account(page)).toContainText("Bandmate's server can't be reached. Everything is safe on this computer.");
});

test("signing out leaves the signs here", async ({ browser }) => {
  const page = await computer(browser);
  await signedIn(page);
  await account(page).getByRole("button", { name: "Sign out" }).click();
  await expect(account(page)).toContainText("Your signs are still on this computer.");
  await expect(account(page).getByRole("button", { name: "Sign in with GitHub" })).toBeVisible();
});

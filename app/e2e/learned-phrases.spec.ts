import { expect, test } from "@playwright/test";

// The AI is a stand-in: it always answers with "a bit louder", and counts how often it was asked.
test("remembers a wording the AI worked out, and then doesn't need the AI for it", async ({ page }) => {
  let asked = 0;
  await page.route("https://openrouter.ai/**", (route) => {
    asked++;
    const call = { id: "1", type: "function", function: { name: "set_knob", arguments: JSON.stringify({ knob: "Intensity", change: 25 }) } };
    return route.fulfill({ json: { choices: [{ message: { role: "assistant", content: null, tool_calls: [call] } }] } });
  });
  await page.addInitScript(() => localStorage.setItem("bandmate.openrouterKey", "test-key"));
  await page.goto("/");
  const say = async (text: string) => {
    await page.getByLabel("Ask Kazoo").fill(text);
    await page.getByRole("button", { name: "Ask", exact: true }).click();
  };

  await say("thicken things up");
  const offer = page.getByRole("region", { name: "Phrases to remember" });
  await expect(offer).toContainText("“thicken things up”");
  await offer.getByRole("button", { name: "Remember", exact: true }).click();
  await expect(offer).toBeHidden();
  expect(asked).toBe(1);

  await page.reload();
  await say("could you thicken things up please");
  await expect(page.locator(".kazoo-log")).toContainText("understood locally: set_knob");
  expect(asked).toBe(1);

  await page.getByText("Phrases Kazoo learned (1)").click();
  await page.screenshot({ path: "test-results/learned.png" });
  await page.getByRole("button", { name: "Forget “thicken things up”" }).click();
  await expect(page.getByText("Phrases Kazoo learned")).toBeHidden();
});

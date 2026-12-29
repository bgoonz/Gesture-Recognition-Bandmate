import { expect, test, type Page } from "@playwright/test";

/** Stands in for the computer's MIDI ports. */
const fakeMidi = (page: Page, outputs: string[]) =>
  page.addInitScript((names) => {
    const ports = (type: string, list: string[]) => new Map(list.map((name) => [name, { id: name, name, type, state: "connected", send() {}, addEventListener() {}, removeEventListener() {} }]));
    const access = { outputs: ports("output", names), inputs: ports("input", ["IAC Driver Bandmate Clock"]), onstatechange: null };
    Object.defineProperty(navigator, "requestMIDIAccess", { value: async () => access });
  }, outputs);

const KEY = "bandmate.settings.v1";
const saved = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "{}"), KEY);

async function openSettings(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: /Settings/ }).click();
  return page.getByRole("complementary", { name: "Settings" });
}

test("sound from Logic or this computer: one press sets output, clock and muting", async ({ page }) => {
  await fakeMidi(page, ["IAC Driver Bandmate", "IAC Driver Bandmate Clock"]);
  const settings = await openSettings(page);
  const logic = settings.getByRole("button", { name: "Logic", exact: true });
  const computer = settings.getByRole("button", { name: "This computer" });
  await expect(computer).toHaveAttribute("aria-pressed", "true");

  await logic.click();
  await expect(logic).toHaveAttribute("aria-pressed", "true");
  await expect(settings).toContainText("Notes go to “IAC Driver Bandmate”");
  expect(await saved(page)).toMatchObject({ midiOut: "IAC Driver Bandmate", clockIn: "auto", mute: true });

  await computer.click();
  await expect(computer).toHaveAttribute("aria-pressed", "true");
  expect(await saved(page)).toMatchObject({ midiOut: "", mute: false });
});

test("undoing an earlier Kazoo command after choosing Logic doesn't unmute this computer", async ({ page }) => {
  await fakeMidi(page, ["IAC Driver Bandmate"]);
  await page.goto("/");
  const ask = async (text: string) => {
    await page.getByLabel("Ask Kazoo").fill(text);
    await page.getByLabel("Ask Kazoo").press("Enter");
  };
  await ask("metronome on");
  await expect(page.locator(".caption")).toContainText("Metronome on");
  await page.getByRole("button", { name: /Settings/ }).click();
  await page.getByRole("button", { name: "Logic", exact: true }).click();
  await page.getByRole("button", { name: "Close" }).click();
  await ask("undo");
  await expect.poll(async () => (await saved(page)).metro).toBe(false);
  expect(await saved(page)).toMatchObject({ midiOut: "IAC Driver Bandmate", mute: true });
});

test("without a server there is no sign-in, only the key", async ({ page }) => {
  const settings = await openSettings(page);
  await expect(settings.getByLabel("Kazoo's AI key (OpenRouter)")).toBeVisible();
  await expect(settings).toContainText("Optional: “louder” or “bring in the congas” work without it.");
  await expect(settings).not.toContainText(/sign in|account/i);
});

test("asks which port when it isn't clear", async ({ page }) => {
  await fakeMidi(page, ["Bus 1", "Bus 2"]);
  const settings = await openSettings(page);
  await settings.getByRole("button", { name: "Logic", exact: true }).click();
  const which = settings.getByLabel("Which one goes to Logic?");
  await expect(which).toBeVisible();
  expect((await saved(page)).midiOut ?? "").toBe(""); // nothing changes until it is answered
  await which.selectOption("Bus 2");
  await expect(which).toHaveCount(0);
  expect(await saved(page)).toMatchObject({ midiOut: "Bus 2", mute: true });
});

test("no port: says how to make one, and changes nothing", async ({ page }) => {
  await fakeMidi(page, []);
  const settings = await openSettings(page);
  await settings.getByRole("button", { name: "Logic", exact: true }).click();
  await expect(settings.getByRole("alert")).toContainText("Audio MIDI Setup");
  await expect(settings.getByRole("button", { name: "This computer" })).toHaveAttribute("aria-pressed", "true");
});

test("settings saved before keep working: a custom sound setup stays, 'next beat' becomes 'next bar'", async ({ page }) => {
  await page.addInitScript((k) => localStorage.getItem(k) ?? localStorage.setItem(k, JSON.stringify({ midiOut: "Old bus", clockIn: "", mute: false, quant: "beat" })), KEY);
  const settings = await openSettings(page);
  await expect(settings).toContainText("Custom: notes go to “Old bus” and also play on this computer");
  await expect(settings.locator(".choice [aria-pressed=true]")).toHaveCount(0);
  await expect(page.locator("header button.timing")).toHaveText("⏱ Next bar");
  await settings.getByLabel("Metronome").check();
  expect(await saved(page)).toMatchObject({ midiOut: "Old bus", clockIn: "", mute: false, quant: "bar", metro: true });
});

test("fixes a problem, says what changed, and undoes it", async ({ page }) => {
  const settings = await openSettings(page);
  const slider = settings.getByRole("slider", { name: "Signs fire" });
  await settings.getByRole("button", { name: "Signs fire while I play" }).click();
  await expect(settings.getByRole("status")).toContainText("a closer match (100% → 90%) and a longer hold (200 → 250 ms)");
  await expect(slider).toHaveValue("90");
  await settings.getByRole("button", { name: "Undo" }).click();
  await expect(slider).toHaveValue("100");
  expect((await saved(page)).dwell).toBe(200);
});

test("the tempo can be typed exactly in the top bar", async ({ page }) => {
  await page.goto("/");
  const tempo = page.getByLabel("Tempo (BPM)");
  await tempo.fill("127");
  await tempo.press("Enter");
  await expect(tempo).toHaveValue("127");
  expect((await saved(page)).bpm).toBe(127);
  await tempo.fill("999");
  await tempo.press("Enter");
  await expect(tempo).toHaveValue("220");
});

test("every setting in the control list is on screen under its own name", async ({ page }) => {
  const settings = await openSettings(page);
  await settings.getByText("Exact numbers", { exact: true }).click();
  const labels = await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { CONTROLS } = await load("/src/core/controls/catalogue.ts");
    const inSettings = (CONTROLS as { id: string; label: string; section: string }[]).filter((x) => x.section !== "top bar");
    return inSettings.map((x) => x.label);
  });
  expect(labels.length).toBeGreaterThan(10);
  for (const label of labels) await expect(settings.getByLabel(label).first(), label).toBeVisible();
});

test("undo keeps what was changed by hand since", async ({ page }) => {
  await page.goto("/");
  const ask = async (text: string) => {
    await page.getByLabel("Ask Kazoo").fill(text);
    await page.getByLabel("Ask Kazoo").press("Enter");
  };
  await ask("metronome on");
  await expect(page.locator(".caption")).toContainText("Metronome on");
  const tempo = page.getByLabel("Tempo (BPM)");
  await tempo.fill("127");
  await tempo.press("Enter");
  await ask("undo");
  await expect(page.locator(".caption")).toContainText("Metronome back to off");
  expect(await saved(page)).toMatchObject({ metro: false, bpm: 127 });
});

test("the instrument: drums at first, and no instrument skips the step with it in hand", async ({ page }) => {
  const settings = await openSettings(page);
  const plays = settings.getByLabel("I play");
  await expect(plays).toHaveValue("drums");
  await expect(settings).toContainText("Training also asks for each sign with a stick in your hand.");
  await plays.selectOption({ label: "Guitar" });
  await expect(settings).toContainText("with your guitar in your hands");
  await plays.selectOption({ label: "No instrument" });
  await expect(settings).toContainText("Training skips the steps that need an instrument.");
  await page.reload();
  expect((await saved(page)).instrument).toBe("none");

  // What a real recording asks for, with a second app instance that is given no camera.
  const lastStep = (instrument: string) =>
    page.evaluate(async (instrument) => {
      const load = (path: string) => import(/* @vite-ignore */ path);
      const { Bandmate } = await load("/src/bandmate/Bandmate.ts");
      const app = new Bandmate();
      app.canRecord = () => true;
      app.updateSettings({ instrument });
      app.commitSigns([...app.signs, { id: "s", name: "One", intent: { type: "SET_CHORD", degree: 0 }, variants: [{ id: "v", samples: [Array(63).fill(0)] }] }]);
      app.startRecording("s", "v");
      return app.recording.recorder.phases.at(-1).title as string;
    }, instrument);
  expect(await lastStep("guitar")).toBe("Now hold it with your guitar in your hands");
  expect(await lastStep("none")).toBe("Now raise and lower it");
});

test("the links at the bottom are readable, visited or not", async ({ page }) => {
  const settings = await openSettings(page);
  for (const name of ["source code", "Strudel"]) await expect(settings.getByRole("link", { name })).toHaveCSS("color", "rgb(124, 196, 255)");
});

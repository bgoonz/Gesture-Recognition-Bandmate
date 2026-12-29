import { expect, test } from "@playwright/test";

test("one way to add a sign, and modifiers next to it", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText(/movement/i)).toHaveCount(0);
  await page.getByRole("button", { name: "+ New sign" }).click();
  await page.getByRole("button", { name: "+ Add modifier" }).click();

  const row = page.locator("[data-modifier]");
  const does = row.getByLabel("What the modifier does");
  await expect(does.locator("option")).toHaveText(["swap major / minor", "minor", "major", "augmented", "diminished", "seventh"]);
  await expect(row.getByLabel("Works on all my chord signs")).toBeChecked();
  await expect(row.getByText("Not recorded yet, so it does nothing.")).toBeVisible();
  await expect(row.locator("ul.check")).toHaveCSS("opacity", "1");

  // Another chord sign gets it too.
  await page.getByRole("button", { name: "+ New sign" }).click();
  await expect(page.getByText("Also from your other signs: swap major / minor (taught on Sign 1)")).toBeVisible();

  // The Stop sign offers other ways to stop, and nothing about chords' quality.
  await page.locator("#signList tr").filter({ hasText: "Stop" }).first().click();
  await page.getByRole("button", { name: "+ Add modifier" }).click();
  await expect(does.locator("option")).toHaveText([
    "back in after 1 bar", "back in after 2 bars", "back in after 4 bars", "back in after 8 bars",
    "stop only the chord", "stop only the rhythms", "stop everything for good (panic)",
  ]);
  await expect(row.getByLabel("Works on all my stop signs")).toBeChecked();
  await does.selectOption({ label: "stop only the rhythms" });
  await expect(row.getByLabel("Works on all my stop signs")).toHaveCount(0);

  // Give the first sign another meaning: its modifier no longer fits, and the menu follows.
  await page.locator("#signList tr").filter({ hasText: "Sign 1" }).click();
  await page.getByRole("button", { name: "Rhythm", exact: true }).click();
  await page.locator(".editor").getByRole("button", { name: "Congas" }).click();
  await expect(row.getByText("This doesn't fit what the sign does now. Pick another change.")).toBeVisible();
  await does.selectOption({ label: "only this one" });
  await expect(row.getByText("This doesn't fit")).toHaveCount(0);
});

test("Kazoo adds a modifier to a sign, ready to record", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "+ New sign" }).click();
  await page.getByRole("button", { name: "+ New sign" }).click();
  const ask = async (text: string) => {
    await page.getByLabel("Ask Kazoo").fill(text);
    await page.getByLabel("Ask Kazoo").press("Enter");
  };
  const row = page.locator("[data-modifier]");
  await ask("add a modifier to sign one that makes it minor");
  await expect(page.locator("#signList tr.sel")).toContainText("Sign 1");
  await expect(row.getByLabel("What the modifier does").locator("option:checked")).toHaveText("minor");
  await expect(row.getByRole("button", { name: "● Record" })).toBeInViewport();
  await expect(row.getByRole("button", { name: "● Record" })).toBeEnabled();

  await ask("undo");
  await expect(row).toHaveCount(0);
});

test("a modifier changes what plays, from the sign the hand just showed", async ({ page }) => {
  await page.goto("/");
  const heard = await page.evaluate(async () => {
    // A second app instance, fed with generated hands instead of the camera.
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { Bandmate } = await load("/src/bandmate/Bandmate.ts");
    const { handAt, rng } = await load("/src/core/signs/motion/testing.ts");
    const { handFeature } = await load("/src/core/signs/features.ts");
    const { motionFrame } = await load("/src/core/signs/motion/frames.ts");
    type State = { roll?: number; open?: number; y?: number };
    const app = new Bandmate();
    app.updateSettings({ tonic: "D", mode: "major", quant: "none" });
    const r = rng(5);
    const hand = (s: State) => handAt(0.5 + r() * 0.002, 0.5 + (s.y ?? 0) + r() * 0.002, s);
    const samples = (open: number) => Array.from({ length: 12 }, () => handFeature(hand({ open: open + r() * 0.03 }), "Right"));
    const takes = (roll: number, y: number) => Array.from({ length: 6 }, () => ({ hand: "Right", frames: Array.from({ length: 14 }, (_, i) => motionFrame(hand({ roll: (roll * i) / 13, y: (y * i) / 13 }), i * 33)) }));
    const modifier = (id: string, change: object, roll: number, y = 0) => ({ id, change, takes: takes(roll, y), leaving: takes(0, 0.4), shared: true });
    const sign = (id: string, open: number, intent: object, modifiers: object[] = []) => ({ id, name: id, intent, variants: [{ id: "v", samples: samples(open) }], modifiers });
    app.commitSigns([
      ...app.signs,
      sign("one", 1, { type: "SET_CHORD", degree: 0 }, [modifier("minor", { type: "CHORD", to: "minor" }, 90)]),
      sign("four", 0.5, { type: "SET_CHORD", degree: 3 }),
      sign("congas", 0, { type: "RHYTHM_TOGGLE", pattern: "congas" }, [modifier("only", { type: "ONLY" }, 90), modifier("else", { type: "INSTEAD", intent: { type: "RHYTHM_TOGGLE", pattern: "arp" } }, 0, -0.25)]),
    ]);
    app.setMode("play");
    let t = 1000;
    const video = { videoWidth: 480, videoHeight: 480 };
    const play = (ms: number, at: (u: number) => State) => {
      for (let i = 0, n = Math.round(ms / 33); i <= n; i++) app.onHands([{ lm: hand(at(i / n)), handedness: "Right" }], video, (t += 33));
    };
    const away = () => { for (let i = 0; i < 15; i++) app.onHands([], video, (t += 33)); };
    const chord = () => app.engine.currentChord?.name;
    const out: Record<string, unknown> = {};

    play(600, () => ({}));
    out.plain = chord();
    const knobs = [...app.macroVals];
    play(430, (u) => ({ roll: 90 * u }));
    play(900, () => ({ roll: 90 }));
    out.modified = chord();
    out.knobsPutBack = JSON.stringify(knobs) === JSON.stringify(app.macroVals);
    play(500, () => ({ open: 0.5 }));
    out.next = chord();
    away();
    play(100, () => ({})); // too short to count as the sign itself
    play(430, (u) => ({ roll: 90 * u }));
    play(400, () => ({ roll: 90 }));
    out.quick = chord();
    away();
    play(500, () => ({}));
    out.plainAgain = chord();
    away();

    app.player.start("shaker");
    play(500, () => ({ open: 0 }));
    out.both = app.player.list();
    play(430, (u) => ({ open: 0, roll: 90 * u }));
    play(400, () => ({ open: 0, roll: 90 }));
    out.only = app.player.list();
    away();
    app.player.stop("congas");
    play(500, () => ({ open: 0 }));
    play(430, (u) => ({ open: 0, y: -0.25 * u }));
    play(400, () => ({ open: 0, y: -0.25 }));
    out.instead = app.player.list();
    app.dispose();
    return out;
  });
  expect(heard).toEqual({
    plain: "D", modified: "Dm", knobsPutBack: true, next: "G", quick: "Dm", plainAgain: "D",
    both: ["shaker", "congas"], only: ["congas"], instead: ["arp"],
  });
});

test("a modified stop brings back what it should leave playing", async ({ page }) => {
  await page.goto("/");
  const heard = await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { Bandmate } = await load("/src/bandmate/Bandmate.ts");
    const { handAt, rng } = await load("/src/core/signs/motion/testing.ts");
    const { handFeature } = await load("/src/core/signs/features.ts");
    const { motionFrame } = await load("/src/core/signs/motion/frames.ts");
    type State = { roll?: number; y?: number };
    const app = new Bandmate();
    app.updateSettings({ tonic: "D", mode: "major", quant: "none", bpm: 240 });
    const r = rng(5);
    const hand = (s: State) => handAt(0.5 + r() * 0.002, 0.5 + (s.y ?? 0) + r() * 0.002, s);
    const takes = (roll: number, y: number) => Array.from({ length: 6 }, () => ({ hand: "Right", frames: Array.from({ length: 14 }, (_, i) => motionFrame(hand({ roll: (roll * i) / 13, y: (y * i) / 13 }), i * 33)) }));
    const modifier = (id: string, change: object, roll: number, y = 0) => ({ id, change, takes: takes(roll, y), leaving: takes(0, 0.4), shared: false });
    app.commitSigns([
      ...app.signs,
      {
        id: "halt", name: "halt", intent: { type: "PAUSE" },
        variants: [{ id: "v", samples: Array.from({ length: 12 }, () => handFeature(hand({}), "Right")) }],
        modifiers: [modifier("rhythms", { type: "INSTEAD", intent: { type: "RHYTHM_STOP" } }, 90), modifier("back", { type: "BACK_IN", bars: 1 }, 0, -0.25)],
      },
    ]);
    app.setMode("play");
    let t = 1000;
    const video = { videoWidth: 480, videoHeight: 480 };
    const play = (ms: number, at: (u: number) => State) => {
      for (let i = 0, n = Math.round(ms / 33); i <= n; i++) app.onHands([{ lm: hand(at(i / n)), handedness: "Right" }], video, (t += 33));
    };
    const away = () => { for (let i = 0; i < 15; i++) app.onHands([], video, (t += 33)); };
    const now = () => ({ chord: app.engine.currentChord?.name ?? null, rhythms: app.player.list() });
    const out: Record<string, unknown> = {};
    app.internalClock.start();
    app.scheduler.start();
    const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

    app.runIntent({ type: "SET_CHORD", degree: 0 }, "test");
    app.player.start("congas");
    play(600, () => ({}));
    out.stopped = now();
    play(430, (u) => ({ roll: 90 * u }));
    play(400, () => ({ roll: 90 }));
    out.onlyRhythms = now();
    away();

    app.player.start("congas");
    play(600, () => ({}));
    play(430, (u) => ({ y: -0.25 * u }));
    play(400, () => ({ y: -0.25 }));
    out.waiting = now();
    await wait(1600); // a bar lasts one second
    out.back = now();
    away();

    // Something played while waiting stays; panic forgets the rest.
    play(600, () => ({}));
    play(430, (u) => ({ y: -0.25 * u }));
    play(400, () => ({ y: -0.25 }));
    app.runIntent({ type: "SET_CHORD", degree: 3 }, "test");
    await wait(1600);
    out.joined = now();
    // The camera goes away meanwhile: the beat comes back, a held chord doesn't.
    app.runIntent({ type: "SET_CHORD", degree: 0, change: "minor" }, "test");
    out.modified = now();
    app.runIntent({ type: "STOP_FOR", what: { type: "PAUSE" }, bars: 1 }, "test");
    app.releaseHeld();
    await wait(1600);
    out.noCamera = now();
    app.runIntent({ type: "STOP_FOR", what: { type: "PAUSE" }, bars: 1 }, "test");
    app.panic();
    await wait(1600);
    out.panicked = now();
    app.dispose();
    return out;
  });
  expect(heard).toEqual({
    stopped: { chord: null, rhythms: [] },
    onlyRhythms: { chord: "D", rhythms: [] },
    waiting: { chord: null, rhythms: [] },
    back: { chord: "D", rhythms: ["congas"] },
    joined: { chord: "G", rhythms: ["congas"] },
    modified: { chord: "Dm", rhythms: ["congas"] },
    noCamera: { chord: null, rhythms: ["congas"] },
    panicked: { chord: null, rhythms: [] },
  });
});

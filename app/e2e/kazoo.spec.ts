import { expect, test, type Page } from "@playwright/test";

/** Stands in for the browser's speech recognition: say() delivers a sentence word by word, then the finished one. */
async function fakeSpeech(page: Page) {
  await page.addInitScript(() => {
    class FakeRecognition {
      onresult: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        const hear = (t: string, isFinal: boolean) => this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: t }], { isFinal })] });
        (window as unknown as { say: (t: string) => void }).say = (t) => {
          const words = t.split(" ");
          words.forEach((_, i) => hear(words.slice(0, i + 1).join(" ").toLowerCase().replace(/[,?]/g, ""), false));
          hear(t, true);
        };
      }
      stop() {}
      abort() {}
    }
    Object.assign(window, { SpeechRecognition: FakeRecognition, webkitSpeechRecognition: FakeRecognition });
  });
  return (text: string) => page.evaluate((t) => (window as unknown as { say: (t: string) => void }).say(t), text);
}

async function start(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start camera + sound" }).click();
  await page.getByRole("button", { name: "Yes, listen" }).click();
  await expect(page.getByRole("button", { name: "Camera on" })).toBeVisible({ timeout: 90_000 });
}

test("layers a looping chord progression over congas in 6/8, and undoes it", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  const say = await fakeSpeech(page);
  await start(page);

  const caption = page.locator(".caption");
  await say("Kazoo, bring in the congas");
  await expect(caption).toContainText("Congas now playing in 4/4", { timeout: 10_000 });
  await say("Kazoo, okay can you make them 6/8");
  await expect(caption).toContainText("Congas now playing in 6/8", { timeout: 10_000 });
  await say("Kazoo, put a chord progression over that");
  await expect(caption).toContainText("Congas and chords I V vi IV now playing in 6/8", { timeout: 10_000 });

  // D major: every chord of the loop comes around, then the first one again.
  // Each chord shows for one 6/8 bar (2 s), so record every change rather than poll for it.
  await page.evaluate(() => {
    const seen: string[] = ((window as unknown as { chordsSeen: string[] }).chordsSeen = []);
    const el = document.querySelector(".chord")!;
    const note = () => seen[seen.length - 1] !== el.textContent && seen.push(el.textContent ?? "");
    note();
    new MutationObserver(note).observe(el, { childList: true, characterData: true, subtree: true });
  });
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { chordsSeen: string[] }).chordsSeen.join(" ")), { timeout: 20_000 })
    .toMatch(/D A Bm G D/);

  await say("Kazoo, undo");
  await expect(caption).toContainText("✓ Congas now playing in 6/8", { timeout: 10_000 });
  expect(problems).toEqual([]);
});

test("waits for the rest of a sentence, plays 5/8, and asks when nothing follows", async ({ page }) => {
  const say = await fakeSpeech(page);
  await start(page);
  const caption = page.locator(".caption");
  await say("okay kazoo");
  await say("can you play");
  await expect(page.getByText("can you play…").first()).toBeVisible();
  await say("a rhythm in five eight");
  await expect(caption).toContainText("Congas now playing in 5/8", { timeout: 10_000 });
  await say("Kazoo, can you make it");
  await expect(caption).toContainText('I only heard "can you make it"', { timeout: 8000 });
});

test("builds a piece: a drum beat, chords, a new time signature, then kills only the drums", async ({ page }) => {
  const say = await fakeSpeech(page);
  await start(page);
  const caption = page.locator(".caption");
  const piece = page.locator(".piece");
  await say("Kazoo, tempo 200");
  await say("Kazoo, give me a drum beat with kick, snare and hi-hats");
  await expect(caption).toContainText("Drums (kick, snare, hi-hats) now playing in 4/4", { timeout: 10_000 });
  await expect(page.locator("#log")).toContainText("snare", { timeout: 5000 });
  await expect(piece).toContainText("stack(");
  // The log is a chat; the code is there, folded away.
  const asked = page.locator(".kazoo-log .exchange").filter({ hasText: "give me a drum beat" });
  await expect(asked.locator("pre")).toBeHidden();
  await asked.getByText("Code", { exact: true }).click();
  await expect(asked.locator("pre")).toContainText("stack(");
  await say("Kazoo, play a two five one");
  await expect(caption).toContainText("chords ii V I now playing", { timeout: 10_000 });
  await say("Kazoo, change the time signature to seven eight");
  await expect(caption).toContainText("now playing in 7/8", { timeout: 10_000 });
  await say("Kazoo, add a cowbell");
  await expect(caption).toContainText("hi-hats, cowbell) and chords", { timeout: 10_000 });
  await say("Kazoo, kill the drums");
  await expect(caption).toContainText("✓ Chords ii V I now playing in 7/8", { timeout: 10_000 });
  await expect(piece).toHaveCount(0);
});

test("renames a sign, puts what Kazoo added on it, and undoes both", async ({ page }) => {
  const say = await fakeSpeech(page);
  await start(page);
  await page.getByRole("button", { name: "+ New sign" }).click();
  const row = page.locator("#signList tr").nth(2); // after the built-in "Just playing" and "Stop"
  await expect(row).toContainText("Sign 1");

  await say("Kazoo, sign one is called position one");
  await expect(row).toContainText("Position one");
  await say("Kazoo, play a two five one");
  await say("Kazoo, put that on position one");
  await expect(row).toContainText("chord loop on/off: II V I");
  await say("Kazoo, sign one should turn the congas on and off"); // the old name still works
  await expect(row).toContainText("rhythm on/off: congas");
  await say("Kazoo, undo");
  await expect(row).toContainText("chord loop on/off: II V I");
});

test("chord signs join the loop, the band drops out and comes back, and settings show old and new", async ({ page }) => {
  const say = await fakeSpeech(page);
  await start(page);
  const caption = page.locator(".caption");
  const sub = page.locator(".now .sub, .hud .sub, .sub").first();

  await say("Kazoo, tempo 200");
  await say("Kazoo, play a two five one and bring in the congas");
  await expect(caption).toContainText("now playing in 4/4", { timeout: 10_000 });
  await say("Kazoo, add my chords");
  await page.keyboard.press("4"); // the same path as a chord sign
  await expect(caption).toContainText("Loop: ii V I IV");
  await say("Kazoo, drop out for two bars");
  await expect(sub).toContainText("silent", { timeout: 5_000 });
  await expect(sub).toContainText("loop ii V I IV", { timeout: 8_000 });
  await expect(sub).toContainText("congas");
  await say("Kazoo, seventh chords on");
  await expect(caption).toContainText("7th chords on");
  await say("Kazoo, blah congas blah");
  await expect(caption).toContainText('Did you mean "bring in the congas"?');
});

test("the microphone is only used after a yes; typing and holding K work without the name", async ({ page }) => {
  // Starts the camera model and sound for real; the whole test takes about 40 s on a laptop.
  test.setTimeout(90_000);
  const say = await fakeSpeech(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Start camera + sound" }).click();
  await expect(page.getByRole("button", { name: "Camera on" })).toBeVisible({ timeout: 90_000 });
  expect(await page.evaluate(() => "say" in window)).toBe(false);
  await page.getByRole("button", { name: "Not now" }).click();
  expect(await page.evaluate(() => "say" in window)).toBe(false);

  await page.getByLabel("Ask Kazoo").fill("drone on");
  await page.getByLabel("Ask Kazoo").press("Enter");
  await expect(page.locator(".sub").first()).toContainText("drone");

  await page.locator("h1").click();
  await page.keyboard.down("k");
  await say("go to the");
  await say("five chord"); // a pause doesn't cut the command off
  await page.keyboard.up("k");
  await expect(page.locator(".chord")).toHaveText("A");
  await expect(page.getByRole("button", { name: /Kazoo listening: Kazoo: off/ })).toBeVisible({ timeout: 6000 }); // and the mic is off again
});

test("writes a part with the AI, keeps it, and plays it again without the AI", async ({ page }) => {
  let requests = 0;
  await page.route("https://openrouter.ai/**", async (route) => {
    requests++;
    const code = 'n("0 _ ~ ~ ~ ~ 7 ~ ~ ~ 4 ~ ~ ~ <6 5> ~")';
    const message = { role: "assistant", content: null, tool_calls: [{ id: "1", type: "function", function: { name: "play_part", arguments: JSON.stringify({ kind: "bass", name: "sparse funk bass", code }) } }] };
    await route.fulfill({ json: { choices: [{ message }] } });
  });
  await page.addInitScript(() => localStorage.setItem("bandmate.openrouterKey", "test-key"));
  const say = await fakeSpeech(page);
  await start(page);
  const sub = page.locator(".sub").first();
  const caption = page.locator(".caption");

  await say("Kazoo, tempo 200");
  await say("Kazoo, give me a funky bass line");
  await expect(caption).toContainText("Sparse funk bass now playing", { timeout: 10_000 });
  await expect(page.locator("#log")).toContainText("ch5");
  expect(requests).toBe(1);
  await say("Kazoo, keep this");
  await expect(caption).toContainText('kept "sparse funk bass"');
  await say("Kazoo, stop the bass");
  await expect(sub).toContainText("silent", { timeout: 5000 });

  const before = requests;
  await say("Kazoo, give me a funky bass line");
  await expect(sub).toContainText("sparse funk bass", { timeout: 5000 });
  expect(requests).toBe(before);
});

test("answers a question without acting, does a polite request, and refuses over the video", async ({ page }) => {
  const say = await fakeSpeech(page);
  await start(page);
  const caption = page.locator(".caption");
  await page.getByRole("button", { name: /Settings/ }).click();
  const metronome = page.getByRole("checkbox", { name: "Metronome", exact: true });
  await expect(metronome).not.toBeChecked();

  await say("Kazoo, is the metronome on?");
  await expect(caption).toContainText("No. Metronome is off.");
  await expect(metronome).not.toBeChecked();

  await say("Kazoo, can you turn on the metronome?");
  await expect(caption).toContainText("Metronome on");
  await expect(metronome).toBeChecked();

  await say("Kazoo, turn the metronome down");
  await expect(caption).toContainText("I can't do that. Metronome: on or off.");
  await expect(metronome).toBeChecked();
  await expect(page.locator(".kazoo-log")).toContainText("I can't do that. Metronome: on or off.");
});

test("goes to Play and back to Train by voice, opens Settings, and undoes it", async ({ page }) => {
  const say = await fakeSpeech(page);
  await start(page);
  const caption = page.locator(".caption");
  const train = page.getByRole("button", { name: "① Train" });
  const play = page.getByRole("button", { name: "② Play" });

  await say("Kazoo, go to play");
  await expect(caption).toContainText("now in Play");
  await expect(play).toHaveClass(/\bon\b/);
  await say("Kazoo, can you go back to train mode?");
  await expect(caption).toContainText("now in Train");
  await expect(train).toHaveClass(/\bon\b/);
  await say("Kazoo, open the settings");
  await expect(page.locator("#settings")).toBeVisible();
  await say("Kazoo, undo");
  await expect(page.locator("#settings")).toBeHidden();
});

test("pauses and carries on like the Stop sign, while stop is for good", async ({ page }) => {
  const say = await fakeSpeech(page);
  await start(page);
  const caption = page.locator(".caption");
  const sub = page.locator(".sub").first();
  await say("Kazoo, turn on the drone");
  await expect(sub).toContainText("drone");
  await say("Kazoo, pause");
  await expect(sub).toContainText("silent");
  await say("Kazoo, carry on");
  await expect(sub).toContainText("drone", { timeout: 8000 });
  await say("Kazoo, stop");
  await expect(sub).toContainText("silent");
  await say("Kazoo, carry on");
  await expect(caption).toContainText("nothing is paused");
  await expect(sub).toContainText("silent");
});

test("refuses in Play what is only done in Train, and never reassigns the Stop sign", async ({ page }) => {
  const say = await fakeSpeech(page);
  await start(page);
  const caption = page.locator(".caption");
  await page.getByRole("button", { name: "+ New sign" }).click();
  const row = page.locator("#signList tr").nth(2);
  await expect(row).toContainText("Sign 1");
  await say("Kazoo, stop sign should play the congas");
  await expect(caption).toContainText("always pauses and carries on");

  await say("Kazoo, go to play");
  await expect(caption).toContainText("now in Play");
  await say("Kazoo, sign one is called verse");
  await expect(caption).toContainText("I can't do that while you play. Go to Train first");
  await say("Kazoo, go to train");
  await expect(row).toContainText("Sign 1");
});

test("does nothing at all when one of two commands is impossible", async ({ page }) => {
  const say = await fakeSpeech(page);
  await start(page);
  const caption = page.locator(".caption");
  await say("Kazoo, turn on the drone and scene three");
  await expect(caption).toContainText("I can't do that: scenes are in Logic, and it isn't connected.");
  await expect(page.locator(".sub").first()).toContainText("silent");
});

test("asks which of two settings is meant, and takes the answer without its name", async ({ page }) => {
  const say = await fakeSpeech(page);
  await start(page);
  const caption = page.locator(".caption");
  await say("Kazoo, sensitivity up");
  await expect(caption).toContainText("Signs fire, or knob sensitivity?");
  await say("we should play that again");
  await expect(caption).toContainText("Signs fire, or knob sensitivity?");
  await say("the knob one");
  await expect(caption).toContainText("Knob sensitivity 1 → 1.2");
});

test("saves a section, goes back to it, renames it and mutes a layer in it", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  const say = await fakeSpeech(page);
  await start(page);
  const caption = page.locator(".caption");
  const playing = page.locator(".now .sub");

  await say("Kazoo, give me a drum beat with kick and snare");
  await expect(playing).toContainText("drums (kick, snare)");
  await say("Kazoo, save this as the verse");
  await expect(caption).toContainText("saved Verse");
  await say("Kazoo, mute the drums");
  await expect(playing).toHaveText("silent");
  await say("Kazoo, bring in the congas");
  await expect(playing).toContainText("congas");
  await say("Kazoo, go to the verse");
  await expect(playing).toHaveText("drums (kick, snare)");

  await page.getByRole("button", { name: "Rename Verse" }).click();
  await page.getByLabel("Name of the section").fill("Opening");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Rename Opening" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Rename Opening" })).toBeVisible();
  expect(problems).toEqual([]);
});

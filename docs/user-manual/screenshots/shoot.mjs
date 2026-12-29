// Retakes the user manual's screenshots (docs/user-manual/images) from the running app.
// Uses Chrome's fake camera (a green test picture, no hands) and a demo sign set.
//   1. In app/: npm run dev   (serves http://127.0.0.1:5174)
//   2. Here: npm install, then npm run shots
// Set CHROME to your Chrome path if it isn't the Windows default.
import { chromium } from "playwright-core";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeDemoSigns } from "./make-demo-signs.mjs";

const outDir = fileURLToPath(new URL("../images", import.meta.url));
const signsFile = join(tmpdir(), "bandmate-demo-signs.json");
writeDemoSigns(signsFile);
const URL_ = process.env.APP_URL ?? "http://127.0.0.1:5174/";
const CHROME = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const vp = { width: 1440, height: 900 };

async function launch(fakeCam = true) {
  const args = fakeCam ? ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"] : ["--autoplay-policy=no-user-gesture-required"];
  const browser = await chromium.launch({ executablePath: CHROME, headless: true, args });
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, permissions: fakeCam ? ["camera", "midi", "midi-sysex"] : [] });
  const page = await ctx.newPage();
  // A stand-in for the browser's speech recognition, so the Kazoo pictures need no voice:
  // window.__say(text, final) "hears" text.
  await page.addInitScript(() => {
    localStorage.setItem("bandmate.firstRun.v1", "true"); // the pictures are of the whole app, past the first run
    const recs = [];
    class FakeSpeech {
      constructor() { recs.push(this); this.results = []; }
      start() { this.live = true; }
      stop() { this.abort(); }
      abort() { if (this.live) { this.live = false; setTimeout(() => this.onend?.(), 0); } }
    }
    window.SpeechRecognition = window.webkitSpeechRecognition = FakeSpeech;
    window.__say = (text, final = true) => {
      const r = recs.filter((x) => x.live).pop();
      if (!r) return;
      r.results.push({ isFinal: final, 0: { transcript: text }, length: 1 });
      r.onresult({ resultIndex: r.results.length - 1, results: r.results });
    };
  });
  page.on("dialog", (d) => d.accept());
  page.on("pageerror", (e) => console.log("pageerror", e.message));
  return { browser, page };
}
// target: the page (whole viewport) or a locator (just that element, scrolled into view)
const shot = (target, name) => target.screenshot({ path: `${outDir}/${name}.png` }).then(() => console.log("shot", name));
const startApp = async (page) => {
  await page.click("header button.primary");
  await page.waitForFunction(() => document.querySelector("header button.primary")?.textContent === "Camera on", null, { timeout: 90000 });
  await wait(1500);
};

// 1. First run
{
  const { browser, page } = await launch();
  await page.goto(URL_);
  await wait(1500);
  await shot(page, "01-first-open");
  await startApp(page);
  await shot(page, "02-first-start-train");
  // Recording "Just playing": the guide on the video
  await page.click("#signList tr.rest");
  await page.click(".editor button.rec");
  await wait(1200);
  await shot(page, "03-recording-guide");
  await page.keyboard.press("Escape");
  await wait(300);

  // Load the demo vocabulary
  // (Load file adds it as a new vocabulary; make it the Main one, as a player would.)
  await page.setInputFiles("input[type=file]", signsFile);
  await wait(800);
  await page.click("button:has-text('⚙ Settings')");
  await page.click(".vocab.active button:has-text('Make Main')");
  await wait(300);
  await page.click("#settings button:has-text('Close')");
  await page.click("button:has-text('+ New sign')");
  await page.fill(".editor input[type=text]", "Thumbs up");
  await page.selectOption(".editor select", { label: "Rhythm on/off: Shaker" });
  await wait(400);
  await shot(page, "04-new-sign-editor");
  await page.click("#signList tr:has-text('Peace')");
  await wait(300);
  await shot(page, "05-sign-with-synonym");

  // Play
  await page.click("button:has-text('② Play')");
  await page.keyboard.press("4");
  await wait(800);
  await page.evaluate(() => (document.querySelector("details.cheat").open = true));
  await wait(400);
  await shot(page, "06-play");
  await shot(page.locator(".stage"), "07-play-video-closeup");
  await shot(page.locator("details.cheat"), "08-cheat-sheet");

  // Kazoo
  await page.evaluate(() => window.__say("Kazoo"));
  await wait(400);
  await shot(page.locator(".stage"), "09-kazoo-listening");
  await page.evaluate(() => window.__say("bring in the congas"));
  await wait(900);
  await shot(page.locator(".stage"), "09-kazoo-heard");
  await shot(page.locator("#log").locator("xpath=.."), "10-midi-log");

  // Settings
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.click("button:has-text('⚙ Settings')");
  await wait(500);
  await shot(page, "11-settings");
  await page.evaluate(() => (document.querySelector("#settings").scrollTop = 10000));
  await wait(300);
  await shot(page, "12-settings-bottom");
  await browser.close();
}

// 2. Camera blocked
{
  const { browser, page } = await launch(false);
  await page.goto(URL_);
  await wait(1000);
  await page.click("header button.primary");
  await page.waitForSelector(".alert.show", { timeout: 90000 });
  await wait(800);
  await shot(page.locator(".stage"), "13-alert-camera-blocked");
  await browser.close();
}

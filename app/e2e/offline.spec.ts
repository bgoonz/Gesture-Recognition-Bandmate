import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

// The real build, on a small web host that can go away and can publish a new version.
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png" };
const PAGE_V2 = "Bandmate, the new one";

class Host {
  version = 1;
  asked: string[] = [];
  private server: Server | null = null;
  private port = 0;
  readonly dir: string;
  constructor(dir: string) {
    this.dir = dir;
  }

  /** `name`.localhost is this computer too, but the app treats it like a real site. */
  url = (name = "gig") => `http://${name ? `${name}.localhost` : "127.0.0.1"}:${this.port}/`;

  async up() {
    this.server = createServer((req, res) => void this.answer(req.url!.split("?")[0]).then(({ type, body }) => res.writeHead(200, { "content-type": type }).end(body)));
    await new Promise<void>((done) => this.server!.listen(this.port, "127.0.0.1", done));
    this.port = (this.server.address() as AddressInfo).port;
  }
  async down() {
    this.server?.closeAllConnections();
    await new Promise((done) => (this.server ? this.server.close(done) : done(null)));
    this.server = null;
  }

  private async answer(path: string) {
    this.asked.push(path);
    const file = path === "/" ? "index.html" : path.slice(1);
    let body: Buffer | string = await readFile(join(this.dir, file)).catch(() => readFile(join(this.dir, "index.html")));
    if (this.version === 2 && file === "index.html") body = body.toString().replace(/<title>.*<\/title>/, `<title>${PAGE_V2}</title>`);
    if (this.version === 2 && file === "sw.js") body = body.toString().replace(/version:\s*"\w+"/, 'version:"v2"').replace(/\[\s*"",\s*"\w+"\s*\]/, '["","page-v2"]');
    return { type: TYPES[extname(file)] ?? "application/octet-stream", body };
  }
}

let host: Host;
test.beforeAll(async () => {
  const dir = await mkdtemp(join(tmpdir(), "bandmate-site-"));
  execFileSync(process.execPath, ["node_modules/vite/bin/vite.js", "build", "--outDir", dir, "--emptyOutDir", "--logLevel", "error"], { stdio: "inherit" });
  host = new Host(dir);
});
test.beforeEach(async ({ context }) => {
  // This web host is another site than the one playwright.config.ts sets up.
  await context.addInitScript(() => localStorage.setItem("bandmate.firstRun.v1", "true"));
  host.version = 1;
  await host.up();
});
test.afterEach(() => host.down());
test.afterAll(() => rm(host.dir, { recursive: true, force: true }));

const saved = async (page: Page) => {
  await page.getByRole("button", { name: "Soundcheck" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "No internet needed" })).toHaveClass("ok", { timeout: 60_000 });
};

test("opens, finds hands and plays with no internet", async ({ page, context }) => {
  await context.grantPermissions(["camera"], { origin: new URL(host.url()).origin });
  await page.goto(host.url());
  await saved(page);
  await host.down();
  await page.reload();
  await page.getByRole("button", { name: "Start camera + sound" }).click();
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(page.getByRole("button", { name: "Camera on" })).toBeVisible({ timeout: 90_000 });
  await page.keyboard.press("1");
  await expect(page.locator(".now .chord")).toHaveText("D");
});

test("a new version waits for a press, through reloads and closed windows", async ({ page, context }) => {
  await page.goto(host.url());
  await saved(page);
  host.version = 2;
  host.asked = [];
  await page.reload();
  const update = page.getByRole("button", { name: "New version: update" });
  await expect(update).toBeVisible({ timeout: 60_000 });
  expect(host.asked.filter((p) => p !== "/sw.js")).toEqual(["/"]); // only what changed was downloaded
  await expect(page).toHaveTitle("Bandmate");

  await page.close();
  const again = await context.newPage();
  await again.goto(host.url());
  await expect(again).toHaveTitle("Bandmate"); // still the old one
  const other = await context.newPage();
  await other.goto(host.url());
  await again.getByRole("button", { name: "New version: update" }).click();
  await expect(again.locator("main > section:first-child p.status")).toContainText("Close the other Bandmate windows first");
  await other.close();
  await again.getByRole("button", { name: "New version: update" }).click();
  await expect(again).toHaveTitle(PAGE_V2);
  await expect(again.getByRole("button", { name: "New version: update" })).toHaveCount(0);

  await host.down();
  await again.reload();
  await expect(again).toHaveTitle(PAGE_V2);
});

test("on 127.0.0.1, what the server has now goes first", async ({ page }) => {
  await page.goto(host.url(""));
  await saved(page);
  host.version = 2;
  await page.reload();
  await expect(page).toHaveTitle(PAGE_V2);
  await host.down();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Bandmate", exact: true })).toBeVisible();
});

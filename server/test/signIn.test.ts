import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { APP, errorOf, startServer } from "./server";

let s: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => void (s = await startServer()));
afterAll(() => s.close());

const other = () => randomBytes(32).toString("base64url");

describe("signing in", () => {
  it("works for someone on the list", async () => {
    const me = await s.signIn();
    expect(me).toMatchObject({ id: "1001", name: "demo-drummer", ai: true });
    expect((await me.as("/items")).status).toBe(200);
  });

  it("turns away someone who isn't on it", async () => {
    const { result } = await s.toGitHubAndBack("demo-stranger");
    expect(Object.fromEntries(result)).toEqual({ signin_error: "not-allowed" });
  });

  it("can be cancelled on GitHub's page", async () => {
    const { result } = await s.toGitHubAndBack("Cancel");
    expect(Object.fromEntries(result)).toEqual({ signin_error: "cancelled" });
  });

  it("only finishes on the page that started it, and once", async () => {
    const { result, verifier } = await s.toGitHubAndBack("demo-drummer");
    const code = result.get("signin");
    expect((await s.swap(code, other())).status).toBe(401);
    expect((await s.swap(code, verifier)).status).toBe(401); // a wrong try uses it up
    const again = await s.toGitHubAndBack("demo-drummer");
    expect((await s.swap(again.result.get("signin"), again.verifier)).status).toBe(200);
    expect((await s.swap(again.result.get("signin"), again.verifier)).status).toBe(401);
  });

  it("doesn't accept a code made for someone else", async () => {
    const { result, verifier } = await s.toGitHubAndBack("demo-drummer");
    expect((await s.swap(result.get("signin")!.replace("1001.", "1002."), verifier)).status).toBe(401);
  });

  it("goes back only to the app's own addresses", async () => {
    for (const to of ["https://evil.example/", "http://127.0.0.1:5174.evil.example/", "javascript:alert(1)", ""]) {
      expect((await s.send(`/auth/start?${new URLSearchParams({ return_to: to, challenge: other() })}`)).status).toBe(400);
    }
  });

  it("refuses a return from GitHub that it didn't send, or that was changed", async () => {
    const { link } = await s.toGitHubAndBack("demo-drummer");
    const url = new URL(link);
    const [body, signature] = url.searchParams.get("state")!.split(".");
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, "base64url").toString()), returnTo: "https://evil.example/" })).toString("base64url");
    for (const state of [`${forged}.${signature}`, "nonsense", ""]) {
      url.searchParams.set("state", state);
      const r = await fetch(url, { redirect: "manual" });
      expect(r.status).toBe(400);
      expect(await r.text()).toMatch(/Go back to Bandmate/);
    }
  });

  it("ends when signing out, only there", async () => {
    const [here, there] = [await s.signIn(), await s.signIn()];
    expect((await here.as("/auth/signout", { method: "POST" })).status).toBe(204);
    expect(await errorOf(await here.as("/items"))).toEqual({ status: 401, error: "signed-out" });
    expect((await there.as("/items")).status).toBe(200);
  });

  it("keeps no token or code that could be used if the database leaked", async () => {
    const { token } = await s.signIn();
    const store = await s.harness.getWorker().getDurableObjectStorage("ACCOUNTS", { name: "1001" });
    const rows = JSON.stringify([await store.exec("SELECT * FROM sessions"), await store.exec("SELECT * FROM logins")]);
    expect(rows).not.toContain(token.split(".")[1]);
  });
});

describe("who can use it", () => {
  it("nobody without a session, or with one that is made up or belongs to someone else", async () => {
    const me = await s.signIn();
    for (const token of ["", "1001", `1001.${other()}`, me.token.replace("1001.", "1002."), me.token.replace("1001.", "1003.")]) {
      expect((await s.send("/items", { headers: { Authorization: `Bearer ${token}` } })).status).toBe(401);
      expect((await s.send("/ai", { method: "POST", body: "{}", headers: { Authorization: `Bearer ${token}` } })).status).not.toBe(200);
    }
  });

  it("no other website", async () => {
    const me = await s.signIn();
    const r = await me.as("/items", { headers: { Origin: "https://evil.example" } });
    expect(r.status).toBe(403);
    expect(r.headers.get("Access-Control-Allow-Origin")).toBeNull();
    const asked = await s.send("/items", { method: "OPTIONS" });
    expect(asked.status).toBe(204);
    expect(asked.headers.get("Access-Control-Allow-Origin")).toBe(APP);
  });

  it("someone taken off the list is out at once, and nobody is in when there is no list", async () => {
    const me = await s.signIn();
    const listed = (ALLOWED_GITHUB_IDS: string) => s.harness.update((o) => ({ ...o, workers: o.workers!.map((w) => ("configPath" in w ? { ...w, secrets: { ...w.secrets, ALLOWED_GITHUB_IDS } } : w)) }));
    const url = async () => new URL("/items", (await s.harness.listen()).url);
    const headers = { Origin: APP, Authorization: `Bearer ${me.token}` };
    expect((await fetch(await url(), { headers })).status).toBe(200);
    await listed("1002");
    expect((await fetch(await url(), { headers })).status).toBe(401);
    await listed("");
    expect((await fetch(await url(), { headers })).status).toBe(401);
  });
});

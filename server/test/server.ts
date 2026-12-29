// The real server, running locally with its real settings file. Only GitHub and OpenRouter are stand-ins.
import { createHash, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createTestHarness } from "wrangler";
import { fakeSettings, startStandIns } from "../dev/standIns.mjs";

export const APP = "http://127.0.0.1:5174";

export async function startServer(change: { vars?: Record<string, string>; secrets?: Record<string, string> } = {}) {
  const standIns = await startStandIns();
  const { vars, secrets } = fakeSettings(standIns.url, [APP]);
  const configPath = fileURLToPath(new URL("../wrangler.jsonc", import.meta.url));
  const harness = createTestHarness({ workers: [{ configPath, vars: { ...vars, ...change.vars }, secrets: { ...secrets, ...change.secrets } }] });
  const { url } = await harness.listen();
  const send = (path: string, init: RequestInit = {}) => fetch(new URL(path, url), { redirect: "manual", ...init, headers: { Origin: APP, ...init.headers } });

  /** Go through signing in as someone, up to where the app gets its answer. */
  async function toGitHubAndBack(login: string, verifier = randomBytes(32).toString("base64url")) {
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    const start = await send(`/auth/start?${new URLSearchParams({ return_to: `${APP}/`, challenge })}`);
    const page = await (await fetch(start.headers.get("Location")!)).text();
    const link = new RegExp(`href="([^"]+)">(?:Continue as )?${login}<`).exec(page)![1];
    const back = await fetch(link, { redirect: "manual" });
    return { verifier, link, back, result: new URLSearchParams(new URL(back.headers.get("Location") ?? APP).hash.slice(1)) };
  }

  const swap = (code: string | null, verifier: string) => send("/auth/token", { method: "POST", body: JSON.stringify({ code, verifier }) });

  async function signIn(login = "demo-drummer") {
    const { result, verifier } = await toGitHubAndBack(login);
    const session = (await (await swap(result.get("signin"), verifier)).json()) as { token: string; id: string; name: string; ai: boolean };
    const as = (path: string, init: RequestInit = {}) => send(path, { ...init, headers: { Authorization: `Bearer ${session.token}`, ...init.headers } });
    return { ...session, as };
  }

  return { harness, standIns, url, send, toGitHubAndBack, swap, signIn, close: () => Promise.all([harness.close(), standIns.close()]) };
}

export const errorOf = async (r: Response) => ({ status: r.status, error: ((await r.json()) as { error: string }).error });

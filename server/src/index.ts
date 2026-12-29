// Bandmate's optional server. It signs people in, keeps what they save, and passes Kazoo's requests on
// to OpenRouter. The app plays without it, so nothing here is ever between a hand sign and the sound.
import type { Refusal } from "./account";
import { sha256 } from "./crypto";
import { accountOf, isAllowedOrigin, isAllowedPerson, type Env } from "./env";
import { json, readBody, readJson, Refused } from "./http";
import { askOpenRouter, MAX_REQUEST_BYTES, openRouterRequest } from "./kazoo";
import { finishSignIn, splitToken, startSignIn, swapCode } from "./signIn";

export { Account } from "./account";

/** One sign set, compressed. A database row holds 8 MB. */
const MAX_ITEM_BYTES = 6_000_000;
const MAX_KEY = 200;

const STATUS: Record<Refusal, number> = { "signed-out": 401, missing: 404, changed: 412, full: 413, "slow-down": 429, "daily-limit": 429 };

type Result<T> = { ok: true; value: T } | { ok: false; why: Refusal };
async function value<T>(answer: Promise<Result<T>>): Promise<T> {
  const a = await answer;
  if (!a.ok) throw new Refused(STATUS[a.why], a.why);
  return a.value;
}

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const what = `${request.method} ${url.pathname}`;
  // The two pages the browser visits itself.
  if (what === "GET /auth/start") return startSignIn(env, url);
  if (what === "GET /auth/callback") return finishSignIn(env, url);

  if (!isAllowedOrigin(env, request.headers.get("Origin"))) throw new Refused(403, "origin");
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });
  if (what === "POST /auth/token") return swapCode(env, request);

  // Checked every time, so someone taken off the list is out at once.
  const [id, secret] = splitToken(request.headers.get("Authorization")?.replace(/^Bearer /, ""));
  if (!isAllowedPerson(env, id)) throw new Refused(401, "signed-out");
  const account = accountOf(env, id);
  const token = await sha256(secret);

  if (what === "POST /auth/signout") {
    await account.signOut(token);
    return new Response(null, { status: 204 });
  }
  if (what === "POST /ai") {
    if (!env.OPENROUTER_API_KEY) throw new Refused(503, "ai-off");
    const body = openRouterRequest(await readJson(request, MAX_REQUEST_BYTES));
    await value(account.useAI(token, Number(env.AI_PER_MINUTE), Number(env.AI_PER_DAY)));
    return askOpenRouter(env, body, request.signal);
  }
  if (what === "GET /items") return json({ items: await value(account.list(token)), ai: !!env.OPENROUTER_API_KEY });
  if (url.pathname.startsWith("/items/")) return item(request, account, token, readKey(url.pathname.slice("/items/".length)));
  throw new Refused(404, "missing");
}

/** The browser is on our address here, not in the app, so this is what someone reads. */
function signInPage(status: number, code: string): Response {
  const why = code === "not-set-up" ? "Sign-in isn't set up on this server yet." : code === "sign-in-expired" ? "That sign-in took too long, or was started somewhere else." : "That sign-in didn't work.";
  return new Response(`${why} Go back to Bandmate and try again from Settings.`, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

function readKey(raw: string): string {
  try {
    const key = decodeURIComponent(raw);
    if (key && key.length <= MAX_KEY) return key;
  } catch {
    /* refused below */
  }
  throw new Refused(400, "bad-request");
}

/** One saved item. The app says which version it last saw; if that isn't the current one, nothing changes. */
async function item(request: Request, account: ReturnType<typeof accountOf>, token: string, key: string): Promise<Response> {
  const seen = request.headers.get("If-Match");
  switch (request.method) {
    case "GET": {
      const { version, body } = await value(account.read(token, key));
      return new Response(body, { headers: { "Content-Type": "application/octet-stream", ETag: version } });
    }
    case "PUT": {
      if (!seen && request.headers.get("If-None-Match") !== "*") throw new Refused(428, "bad-request");
      const body = await readBody(request, MAX_ITEM_BYTES);
      return json(await value(account.write(token, key, seen, body.buffer)));
    }
    case "DELETE":
      if (!seen) throw new Refused(428, "bad-request");
      await value(account.remove(token, key, seen));
      return new Response(null, { status: 204 });
    default:
      throw new Refused(405, "bad-request");
  }
}

function withHeaders(response: Response, request: Request, env: Env): Response {
  const r = new Response(response.body, response);
  r.headers.set("Cache-Control", "no-store");
  r.headers.set("Referrer-Policy", "no-referrer");
  r.headers.set("X-Content-Type-Options", "nosniff");
  r.headers.set("Vary", "Origin");
  const origin = request.headers.get("Origin");
  if (origin && isAllowedOrigin(env, origin)) {
    r.headers.set("Access-Control-Allow-Origin", origin);
    r.headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE");
    r.headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type, If-Match, If-None-Match");
    r.headers.set("Access-Control-Expose-Headers", "ETag");
    r.headers.set("Access-Control-Max-Age", "86400");
  }
  return r;
}

export default {
  async fetch(request, env) {
    let response: Response;
    try {
      response = await route(request, env);
    } catch (e) {
      // Nothing about the request is logged, and the reason isn't sent either.
      const { status, code } = e instanceof Refused ? e : { status: 500, code: "server" };
      response = request.method === "GET" && new URL(request.url).pathname.startsWith("/auth/") ? signInPage(status, code) : json({ error: code }, status);
    }
    return withHeaders(response, request, env);
  },
} satisfies ExportedHandler<Env>;

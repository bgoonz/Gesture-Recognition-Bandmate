// Signing in with GitHub, which is only asked who someone is: no access to their repos, and its token
// is dropped right away. The page that starts it proves it is the same page at the end (PKCE), so a
// link someone else made can't sign anyone in.
import { accountOf, isAllowedOrigin, isAllowedPerson, type Env } from "./env";
import { hmac, randomText, seal, sha256, unseal } from "./crypto";
import { json, readJson, Refused } from "./http";

/** How long someone may take on GitHub's page. */
const START_MS = 10 * 60_000;
const CHALLENGE = /^[\w-]{43}$/;

interface Started {
  nonce: string;
  returnTo: string;
  challenge: string;
  expires: number;
}

function github(env: Env) {
  const { GITHUB_CLIENT_ID: id, GITHUB_CLIENT_SECRET: secret } = env;
  if (!id || !secret) throw new Refused(503, "not-set-up");
  return { id, secret, url: env.GITHUB_URL ?? "https://github.com", api: env.GITHUB_API_URL ?? "https://api.github.com" };
}

const redirect = (to: URL) => new Response(null, { status: 302, headers: { Location: to.href } });
/** Our half of the proof to GitHub. Made from the nonce, so that nothing has to be stored for people who never come back. */
const verifierFor = (secret: string, nonce: string) => hmac(secret, `github ${nonce}`);

export async function startSignIn(env: Env, url: URL): Promise<Response> {
  const { id, secret, url: site } = github(env);
  const challenge = url.searchParams.get("challenge") ?? "";
  const returnTo = URL.parse(url.searchParams.get("return_to") ?? "");
  if (!returnTo || !isAllowedOrigin(env, returnTo.origin) || !CHALLENGE.test(challenge)) throw new Refused(400, "bad-request");
  returnTo.hash = "";
  const nonce = randomText();
  const started: Started = { nonce, returnTo: returnTo.href, challenge, expires: Date.now() + START_MS };
  const to = new URL("/login/oauth/authorize", site);
  to.search = new URLSearchParams({
    client_id: id,
    redirect_uri: `${url.origin}/auth/callback`,
    state: await seal(secret, started),
    code_challenge: await sha256(await verifierFor(secret, nonce)),
    code_challenge_method: "S256",
    allow_signup: "false",
  }).toString();
  return redirect(to);
}

export async function finishSignIn(env: Env, url: URL): Promise<Response> {
  const { secret } = github(env);
  const started = await unseal<Started>(secret, url.searchParams.get("state") ?? "");
  if (!started || started.expires < Date.now()) throw new Refused(400, "sign-in-expired");
  const back = (result: Record<string, string>) => {
    const to = new URL(started.returnTo);
    to.hash = new URLSearchParams(result).toString(); // after a #, so it is in no server's logs
    return redirect(to);
  };
  const code = url.searchParams.get("code");
  if (!code) return back({ signin_error: "cancelled" });
  const person = await whoIs(env, code, `${url.origin}/auth/callback`, await verifierFor(secret, started.nonce));
  if (!person) return back({ signin_error: "github" });
  if (!isAllowedPerson(env, person.id)) return back({ signin_error: "not-allowed" });
  return back({ signin: `${person.id}.${await accountOf(env, person.id).startLogin(person.name, started.challenge)}` });
}

async function whoIs(env: Env, code: string, redirectUri: string, verifier: string): Promise<{ id: string; name: string } | null> {
  const { id, secret, url, api } = github(env);
  const headers = { Accept: "application/json", "Content-Type": "application/json", "User-Agent": "Bandmate" };
  try {
    const signal = AbortSignal.timeout(10_000);
    const answer = await fetch(`${url}/login/oauth/access_token`, {
      method: "POST", headers, signal,
      body: JSON.stringify({ client_id: id, client_secret: secret, code, redirect_uri: redirectUri, code_verifier: verifier }),
    });
    const { access_token: token } = await answer.json<{ access_token?: string }>();
    if (!token) return null;
    const user = await fetch(`${api}/user`, { headers: { ...headers, Authorization: `Bearer ${token}` }, signal });
    const who = await user.json<{ id?: number; login?: string }>();
    return user.ok && Number.isSafeInteger(who.id) ? { id: String(who.id), name: String(who.login) } : null;
  } catch {
    return null;
  }
}

/** The page swaps the code it came back with for a session. */
export async function swapCode(env: Env, request: Request): Promise<Response> {
  const { code, verifier } = await readJson(request, 2000);
  const [id, secret] = splitToken(code);
  if (typeof verifier !== "string" || !isAllowedPerson(env, id)) throw new Refused(401, "signed-out");
  const login = await accountOf(env, id).finishLogin(secret, verifier);
  if (!login.ok) throw new Refused(401, login.why);
  const { token, name } = login.value;
  return json({ token: `${id}.${token}`, id, name, ai: !!env.OPENROUTER_API_KEY });
}

/** Codes and session tokens start with whose they are. */
export function splitToken(text: unknown): [id: string, secret: string] {
  const [, id = "", secret = ""] = /^(\d{1,20})\.([\w-]{43})$/.exec(String(text)) ?? [];
  return [id, secret];
}

// The optional server (server/): signing in, the items an account keeps, and Kazoo's AI without a key
// of your own. Its address is set when the app is built; without one, none of this is used.
import type { ChatMessage, Complete } from "../core/ai/assistant";
import { AccountError, type AccountStore } from "../core/sync/syncer";
import { loadJson, saveJson } from "./storage";

export const SERVER_URL = (import.meta.env.VITE_BANDMATE_SERVER as string | undefined)?.replace(/\/$/, "") ?? "";

const SESSION_KEY = "bandmate.account.v1";
const VERIFIER_KEY = "bandmate.signingIn";
const LIMIT_MS = 30_000;

export interface Session {
  token: string;
  id: string;
  name: string;
  /** The server can ask the AI. */
  ai: boolean;
}

const WHY: Record<string, string> = {
  offline: "Bandmate's server can't be reached",
  "signed-out": "you are signed out, so sign in again in Settings",
  "slow-down": "that's a lot of requests in a minute, so wait a moment",
  "daily-limit": "today's AI requests are used up",
  "ai-off": "the server has no OpenRouter key",
  "ai-key": "the server's OpenRouter key was rejected",
  "ai-credit": "the OpenRouter account is out of credit",
  "ai-busy": "the AI is busy, so try again",
  "ai-unreachable": "the AI can't be reached",
};
export const inWords = (e: unknown) => (e instanceof AccountError ? (WHY[e.code] ?? "the server didn't accept that") : (e as Error).message);

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
const zip = (value: unknown) => new Response(new Blob([JSON.stringify(value)]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
const unzip = (r: Response): Promise<unknown> => new Response(r.body!.pipeThrough(new DecompressionStream("gzip"))).json();
const path = (key: string) => `/items/${encodeURIComponent(key)}`;

export class AccountApi implements AccountStore {
  session = loadJson<Session>(SESSION_KEY);
  /** The server says this session is over. */
  onSignedOut = () => {};
  /** Cancels what is on its way from the account. */
  private stop = new AbortController();

  constructor(private readonly url: string) {}

  private async send(to: string, init: RequestInit = {}): Promise<Response> {
    const token = this.session?.token;
    let r: Response;
    try {
      r = await fetch(`${this.url}${to}`, { ...init, headers: { ...init.headers, ...(token && { Authorization: `Bearer ${token}` }) } });
    } catch (e) {
      throw init.signal?.aborted && (e as Error).name === "AbortError" ? e : new AccountError("offline");
    }
    if (r.ok) return r;
    const { error } = (await r.json().catch(() => ({}))) as { error?: string };
    if (error === "signed-out" && token && token === this.session?.token) {
      this.setSession(null);
      this.onSignedOut();
    }
    throw new AccountError(error ?? "server");
  }

  private setSession(session: Session | null) {
    this.session = session;
    if (session) saveJson(SESSION_KEY, session);
    else localStorage.removeItem(SESSION_KEY);
  }

  // ----- signing in -----

  /** Leaves this page for GitHub's, which leads back here. */
  async signIn() {
    const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
    const challenge = base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
    sessionStorage.setItem(VERIFIER_KEY, verifier);
    location.assign(`${this.url}/auth/start?${new URLSearchParams({ return_to: location.origin + location.pathname, challenge })}`);
  }

  /**
   * Back from GitHub: finish signing in. Null when this isn't such a visit; throws when it didn't work.
   * A link that wasn't started from this tab does nothing.
   */
  async finishSignIn(): Promise<Session | null> {
    const answer = new URLSearchParams(location.hash.slice(1));
    const [code, error] = [answer.get("signin"), answer.get("signin_error")];
    if (!code && !error) return null;
    history.replaceState(history.state, "", location.pathname + location.search);
    const verifier = sessionStorage.getItem(VERIFIER_KEY);
    sessionStorage.removeItem(VERIFIER_KEY);
    if (!verifier) return null;
    if (error) throw new AccountError(error);
    this.setSession(null);
    const r = await this.send("/auth/token", { method: "POST", body: JSON.stringify({ code, verifier }), signal: AbortSignal.timeout(LIMIT_MS) });
    this.setSession((await r.json()) as Session);
    return this.session;
  }

  async signOut() {
    this.cancel();
    const told = this.send("/auth/signout", { method: "POST", signal: AbortSignal.timeout(LIMIT_MS) }).catch(() => {}); // offline: it ends by itself
    this.setSession(null);
    await told;
  }

  // ----- what the account keeps -----

  cancel() {
    this.stop.abort();
    this.stop = new AbortController();
  }

  /** Changes are never cancelled: not knowing whether one arrived would make the next one look like a conflict. */
  private item = (to: string, init: RequestInit = {}) =>
    this.send(to, { ...init, signal: AbortSignal.any([...(init.method ? [] : [this.stop.signal]), AbortSignal.timeout(LIMIT_MS)]) });

  async list() {
    const { items, ai } = (await (await this.item("/items")).json()) as { items: { key: string; version: string }[]; ai: boolean };
    if (this.session && this.session.ai !== ai) this.setSession({ ...this.session, ai });
    return items;
  }

  async read(key: string) {
    const r = await this.item(path(key));
    return { version: r.headers.get("ETag")!, value: await unzip(r) };
  }

  async write(key: string, value: unknown, seen: string | null) {
    const r = await this.item(path(key), { method: "PUT", body: await zip(value), headers: seen ? { "If-Match": seen } : { "If-None-Match": "*" } });
    return ((await r.json()) as { version: string }).version;
  }

  async remove(key: string, seen: string) {
    await this.item(path(key), { method: "DELETE", headers: { "If-Match": seen } });
  }

  // ----- Kazoo -----

  complete: Complete = async ({ model, messages, tools, signal }) => {
    try {
      const r = await this.send("/ai", { method: "POST", signal, body: JSON.stringify({ model, messages, tools }) });
      const msg = ((await r.json()) as { choices?: { message?: ChatMessage }[] }).choices?.[0]?.message;
      if (!msg) throw new Error("empty reply");
      return msg;
    } catch (e) {
      throw e instanceof AccountError ? new Error(inWords(e)) : e;
    }
  };
}

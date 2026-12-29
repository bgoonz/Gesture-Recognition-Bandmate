// Everything kept about one person, in a small database of their own: where they are signed in, how much
// AI they used, and what they saved. Requests of one person come in one at a time, so nothing here races.
import { DurableObject } from "cloudflare:workers";
import { randomText, sha256 } from "./crypto";
import type { Env } from "./env";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const LOGIN_MS = MINUTE;
const SESSION_MS = 90 * DAY;
/** Of everything one person saved. */
export const MAX_SAVED_BYTES = 100_000_000;
export const MAX_ITEMS = 1000;

export type Refusal = "signed-out" | "changed" | "missing" | "full" | "slow-down" | "daily-limit";
export type Answer<T> = { ok: true; value: T } | { ok: false; why: Refusal };
const ok = <T>(value: T): Answer<T> => ({ ok: true, value });
const no = (why: Refusal): Answer<never> => ({ ok: false, why });

export interface ItemInfo {
  key: string;
  version: string;
}

export class Account extends DurableObject<Env> {
  private readonly sql = this.ctx.storage.sql;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS logins (code TEXT PRIMARY KEY, challenge TEXT NOT NULL, name TEXT NOT NULL, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS usage (period TEXT PRIMARY KEY, count INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS items (key TEXT PRIMARY KEY, version TEXT NOT NULL, size INTEGER NOT NULL, body BLOB NOT NULL);
    `);
  }

  /** GitHub said who this is: a code that the page that asked can swap for a session, once and within a minute. */
  async startLogin(name: string, challenge: string): Promise<string> {
    const code = randomText();
    const hash = await sha256(code);
    this.sql.exec("DELETE FROM logins WHERE expires < ?", Date.now());
    this.sql.exec("INSERT INTO logins VALUES (?, ?, ?, ?)", hash, challenge, name, Date.now() + LOGIN_MS);
    return code;
  }

  async finishLogin(code: string, verifier: string): Promise<Answer<{ token: string; name: string }>> {
    const token = randomText();
    const [codeHash, challenge, tokenHash] = await Promise.all([sha256(code), sha256(verifier), sha256(token)]);
    const [login] = this.sql.exec<{ challenge: string; name: string; expires: number }>("DELETE FROM logins WHERE code = ? RETURNING challenge, name, expires", codeHash);
    if (!login || login.challenge !== challenge || login.expires < Date.now()) return no("signed-out");
    this.sql.exec("DELETE FROM sessions WHERE expires < ?", Date.now());
    this.sql.exec("INSERT INTO sessions VALUES (?, ?)", tokenHash, Date.now() + SESSION_MS);
    return ok({ token, name: login.name });
  }

  signOut(token: string) {
    this.sql.exec("DELETE FROM sessions WHERE token = ?", token);
  }

  /** Signed in with this (hashed) token. Using it keeps it going. */
  private signedIn(token: string): boolean {
    const [session] = this.sql.exec<{ expires: number }>("SELECT expires FROM sessions WHERE token = ?", token);
    if (!session || session.expires < Date.now()) return false;
    if (session.expires < Date.now() + SESSION_MS - DAY) this.sql.exec("UPDATE sessions SET expires = ? WHERE token = ?", Date.now() + SESSION_MS, token);
    return true;
  }

  /** Count one AI request, unless that is over a limit. */
  useAI(token: string, perMinute: number, perDay: number): Answer<null> {
    if (!this.signedIn(token)) return no("signed-out");
    const limits = [
      { period: `minute ${Math.floor(Date.now() / MINUTE)}`, max: perMinute, why: "slow-down" },
      { period: `day ${Math.floor(Date.now() / DAY)}`, max: perDay, why: "daily-limit" },
    ] as const;
    const periods = limits.map((l) => l.period);
    this.sql.exec("DELETE FROM usage WHERE period NOT IN (?, ?)", ...periods);
    const used = new Map(this.sql.exec<{ period: string; count: number }>("SELECT * FROM usage").toArray().map((u) => [u.period, u.count]));
    // The longest wait first; written so that a limit that isn't a number lets nothing through.
    const over = limits.findLast((l) => !((used.get(l.period) ?? 0) < l.max));
    if (over) return no(over.why);
    for (const period of periods) this.sql.exec("INSERT INTO usage VALUES (?, 1) ON CONFLICT DO UPDATE SET count = count + 1", period);
    return ok(null);
  }

  list(token: string): Answer<ItemInfo[]> {
    if (!this.signedIn(token)) return no("signed-out");
    return ok(this.sql.exec<{ key: string; version: string }>("SELECT key, version FROM items ORDER BY rowid").toArray());
  }

  read(token: string, key: string): Answer<{ version: string; body: ArrayBuffer }> {
    if (!this.signedIn(token)) return no("signed-out");
    const [item] = this.sql.exec<{ version: string; body: ArrayBuffer }>("SELECT version, body FROM items WHERE key = ?", key);
    return item ? ok(item) : no("missing");
  }

  /** Save an item, if it is still the version the app last saw (null: it isn't there yet). */
  write(token: string, key: string, seen: string | null, body: ArrayBuffer): Answer<{ version: string }> {
    if (!this.signedIn(token)) return no("signed-out");
    if (this.version(key) !== seen) return no("changed");
    const { count, size } = this.sql.exec<{ count: number; size: number }>("SELECT count(*) AS count, coalesce(sum(size), 0) AS size FROM items WHERE key != ?", key).one();
    if (count >= MAX_ITEMS || size + body.byteLength > MAX_SAVED_BYTES) return no("full");
    const version = crypto.randomUUID();
    this.sql.exec(
      "INSERT INTO items VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET version = excluded.version, size = excluded.size, body = excluded.body",
      key, version, body.byteLength, body,
    );
    return ok({ version });
  }

  remove(token: string, key: string, seen: string): Answer<null> {
    if (!this.signedIn(token)) return no("signed-out");
    if (this.version(key) !== seen) return no("changed");
    this.sql.exec("DELETE FROM items WHERE key = ?", key);
    return ok(null);
  }

  private version(key: string): string | null {
    return this.sql.exec<{ version: string }>("SELECT version FROM items WHERE key = ?", key).toArray()[0]?.version ?? null;
  }
}

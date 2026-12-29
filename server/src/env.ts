import type { Account } from "./account";

export interface Env {
  ACCOUNTS: DurableObjectNamespace<Account>;
  /** Comma-separated addresses the app is opened at. */
  ALLOWED_ORIGINS: string;
  /** Secret, so that the list of people isn't public: comma-separated GitHub account numbers. */
  ALLOWED_GITHUB_IDS?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
  /** Without it, signing in and saving still work. */
  OPENROUTER_API_KEY?: string;
  AI_PER_MINUTE: string;
  AI_PER_DAY: string;
  /** Only for running locally, where stand-ins answer (dev/). */
  GITHUB_URL?: string;
  GITHUB_API_URL?: string;
  OPENROUTER_URL?: string;
}

const list = (text = "") => text.split(",").map((s) => s.trim()).filter(Boolean);

export const isAllowedOrigin = (env: Env, origin: string | null) => !!origin && list(env.ALLOWED_ORIGINS).includes(origin);
/** By account number: a GitHub name can be given up and taken by someone else. */
export const isAllowedPerson = (env: Env, id: string) => list(env.ALLOWED_GITHUB_IDS).includes(id);
export const accountOf = (env: Env, id: string) => env.ACCOUNTS.get(env.ACCOUNTS.idFromName(id));

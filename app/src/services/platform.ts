// Where the app runs: in a browser, or installed (desktop/), where some things work differently
// and other words are needed to say so.
import { isTauri } from "@tauri-apps/api/core";

export type Platform = "browser" | "mac app" | "windows app" | "linux app";

function detect(): Platform {
  if (!isTauri()) return "browser";
  const { userAgent } = navigator;
  return userAgent.includes("Mac") ? "mac app" : userAgent.includes("Windows") ? "windows app" : "linux app";
}

export const platform = detect();
export const installed = platform !== "browser";

/** What turns speech into text, and so who hears it. The page can't choose: each window brings its own. */
export const SPEECH_SERVICE: Record<Platform, string> = {
  browser: "Google (Chrome) or Microsoft (Edge)",
  "mac app": "Apple",
  "windows app": "Microsoft",
  "linux app": "nobody",
};

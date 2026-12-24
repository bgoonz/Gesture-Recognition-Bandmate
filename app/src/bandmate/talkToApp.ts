// For tests: talk to the real app, without a browser. Only the camera, the sound and the network
// are missing, so its replies and what it does are the ones a player gets.
import { vi } from "vitest";
import type { Settings } from "../core/settings";
import "../core/strudel/evaluate"; // before the stand-ins: with a document, Strudel expects a whole browser

const kept = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) });
vi.stubGlobal("document", { title: "", addEventListener: () => {}, removeEventListener: () => {} });
// Loaded after the stand-ins, which they need.
const { Bandmate } = await import("./Bandmate");
const { useAppStore } = await import("../state/store");
const fresh = useAppStore.getState();

export function talkToApp({ mode = "train", daw = true, key = true, settings = {} }: { mode?: "train" | "play"; daw?: boolean; key?: boolean; settings?: Partial<Settings> } = {}) {
  // The apps share one store, so a timer an earlier one left behind would change this one's reply.
  // This starts a new clock, without those timers, and time passes only when a test says so.
  vi.useFakeTimers();
  kept.clear();
  if (key) kept.set("bandmate.openrouterKey", "test-key");
  useAppStore.setState({ ...fresh, mode: "train", phase: "running", hasAiKey: key }, true);
  const app = new Bandmate();
  app.updateSettings(settings);
  if (daw) Object.defineProperty(app, "dawConnected", { get: () => true });
  let askedAI = false;
  vi.stubGlobal("fetch", (url: unknown) => {
    askedAI ||= String(url).includes("openrouter");
    return new Promise(() => {});
  });
  app.newSign();
  app.newSign();
  app.setMode(mode);
  return {
    app,
    state: () => useAppStore.getState(),
    /** Says it, and returns the reply over the video; "AI" when the AI was asked. */
    async say(text: string): Promise<string> {
      askedAI = false;
      app.assistant.minGapMs = 0;
      app.ask(text, "voice");
      await vi.advanceTimersByTimeAsync(0);
      return askedAI ? "AI" : (useAppStore.getState().caption?.text ?? "");
    },
  };
}

import { describe, expect, it } from "vitest";
import { diagnosticsText, type DiagnosticsFile } from "../health/report";
import { CHUNK, dollars, overheard, RehearsalLog, rehearsalText, summarize, type RehearsalEntry } from "./rehearsal";

const START = new Date(2026, 11, 29, 19, 30).getTime();
const entries: RehearsalEntry[] = [
  { at: START, kind: "note", text: "Rehearsal started" },
  { at: START + 1000, kind: "sign", text: "Fist", data: { distance: 0.1, limit: 0.2 } },
  { at: START + 2000, kind: "sign", text: "Fist", data: { distance: 0.18, limit: 0.2 } },
  { at: START + 3000, kind: "sign", text: "Fist", data: { distance: 0.16, limit: 0.2 } },
  { at: START + 4000, kind: "asked", text: "a funk bass" },
  { at: START + 5000, kind: "ai", text: "model", data: { cost: 0.004, seconds: 2 } },
  { at: START + 6000, kind: "ai", text: "model, cost not reported", data: { seconds: 3 } },
  { at: START + 600_000, kind: "problem", text: "The camera was disconnected." },
];

describe("the rehearsal log", () => {
  it("saves in pieces, only what is new, and loses nothing", () => {
    const saved = new Map<number, RehearsalEntry[]>();
    let saves = 0;
    const log = new RehearsalLog({ now: () => 1, save: (i, e) => (saves++, void saved.set(i, e)) });
    for (let i = 0; i < CHUNK + 5; i++) log.add("sign", String(i));
    log.flush();
    log.flush();
    expect(saves).toBe(2);
    expect([...saved.values()].flat().map((e) => e.text)).toEqual(Array.from({ length: CHUNK + 5 }, (_, i) => String(i)));
  });

  it("adds up signs, requests, problems and what the AI cost", () => {
    expect(summarize(entries)).toEqual({ minutes: 10, signs: [{ name: "Fist", times: 3, closeness: expect.closeTo(0.8) }], requests: 1, problems: 1, ai: { calls: 2, cost: 0.004, unknown: 1 } });
    expect(summarize([])).toMatchObject({ minutes: 0, signs: [], ai: { calls: 0, cost: 0 } });
  });

  it("reads as plain text", () => {
    const text = rehearsalText(entries);
    expect(text).toContain("AI: 2 calls, $0.0040, plus 1 whose cost wasn't reported");
    expect(text).toContain("Fist: 3 times, typically at 80% of its limit");
    expect(text).toContain("19:30:01  sign    Fist  (distance 0.1, limit 0.2)");
  });

  it("writes amounts the way people say them", () => expect([0, 0.002, 0.127].map(dollars)).toEqual(["$0", "under 1¢", "$0.13"]));
});

describe("what is written down of talk near the microphone", () => {
  it("is the words when they may be for Kazoo, near misses too", () => {
    expect(overheard("Kazoo, bring in the congas").kind).toBe("heard");
    expect(overheard("cazou bring in the congas")).toEqual({ kind: "heard", text: "cazou bring in the congas" });
  });
  it("is only a count otherwise", () => expect(overheard("shall we order pizza?")).toEqual({ kind: "talk", text: "4 words not for Kazoo" }));
});

it("keeps an AI key out of the diagnostics file", () => {
  const file = { kind: "bandmate-diagnostics", rehearsal: [{ at: 0, kind: "asked", text: "sk-or-v1-0123456789abcdef" }], seconds: [{ cameraFps: 29.98765 }] } as unknown as DiagnosticsFile;
  const text = diagnosticsText(file);
  expect(text).not.toContain("sk-or");
  expect(text).toContain("[key removed]");
  expect(text).toContain("29.99");
});

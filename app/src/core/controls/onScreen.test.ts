import { describe, expect, it } from "vitest";
import { BY_HAND, findAction } from "./actions";
import { CONTROLS } from "./catalogue";
import { INTENTS, METHODS, NOT_INTERACTIVE, SCREEN_STATE, TRAINING } from "./onScreen";

const files = import.meta.glob<string>(["../../*.tsx", "../../components/**/*.tsx"], { query: "?raw", import: "default", eager: true });
const code = Object.values(files).join("\n");
const found = (re: RegExp) => [...new Set([...code.matchAll(re)].map((m) => m[1]))].sort();

const known = (id: string) => !!findAction(id) || CONTROLS.some((c) => c.id === id) || BY_HAND.some((x) => x.id === id);

describe("everything on screen is in the control list, or left out for a reason", () => {
  it("reads the screen's code", () => expect(Object.keys(files).length).toBeGreaterThan(10));

  it("the app's methods", () => {
    const used = found(/\bbandmate\.(\w+)\b(?!\.)/g);
    expect(used.length).toBeGreaterThan(30);
    expect(used.filter((m) => !(m in METHODS) && !NOT_INTERACTIVE.includes(m) && m !== "runIntent")).toEqual([]);
    expect(Object.keys(METHODS).filter((m) => !used.includes(m))).toEqual([]); // nothing that is gone
  });

  it("teaching a sign", () => expect(found(/\btraining\.(\w+)\(/g).filter((m) => !NOT_INTERACTIVE.includes(m))).toEqual(Object.keys(TRAINING).sort()));

  it("controls", () => expect(found(/controls\.set\("(\w+)"/g).filter((id) => !CONTROLS.some((c) => c.id === id))).toEqual([]));

  it("what the screen sets directly", () => expect(found(/setState\(\{\s*(\w+)/g)).toEqual(Object.keys(SCREEN_STATE).sort()));

  it("the buttons in Play", () => {
    const used = found(/runIntent\([^;]*?type: "(\w+)"/g);
    expect(used.length).toBeGreaterThan(3);
    expect(used.filter((t) => !(t in INTENTS))).toEqual([]);
  });

  it("each counterpart exists", () => {
    const all = Object.entries({ ...METHODS, ...TRAINING, ...SCREEN_STATE, ...INTENTS });
    expect(all.filter(([, c]) => "does" in c && !known(c.does)).map(([name]) => name)).toEqual([]);
  });
});

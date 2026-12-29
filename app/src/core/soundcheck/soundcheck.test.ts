import { describe, expect, it } from "vitest";
import { allOk, soundcheck, type Facts, type LineId } from "./soundcheck";

/** Everything passes, sound from this computer. */
const READY: Facts = {
  phase: "running", cameraAlert: null, brightness: 120,
  signs: [{ name: "One", shown: true }, { name: "Two", shown: true }], restRecorded: true,
  chord: "heard", logic: null, switches: [], kazoo: null, backedUp: true,
  offline: { state: "ready", update: false, canInstall: false },
};
const LOGIC = { port: "Bandmate", connected: true, clockPort: "Bandmate Clock", followsClock: true, bpm: 120 };
const line = (id: LineId, facts: Partial<Facts>) => soundcheck({ ...READY, ...facts }).find((l) => l.id === id);

describe("soundcheck", () => {
  it("is all ticks when everything works, and only asks about what is in use", () => {
    expect(soundcheck(READY).map((l) => l.id)).toEqual(["camera", "signs", "sound", "backup", "offline"]);
    expect(allOk(soundcheck(READY))).toBe(true);
    const full = soundcheck({ ...READY, logic: LOGIC, switches: [{ name: "stop", pressed: true }], kazoo: { heard: true, error: null, needsInternet: false, online: true } });
    expect(full.map((l) => l.id)).toEqual(["camera", "signs", "logic", "sound", "tempo", "switches", "kazoo", "backup", "offline"]);
    expect(allOk(full)).toBe(true);
  });

  it("starts with one thing to press", () => {
    const lines = soundcheck({ ...READY, phase: "idle", brightness: null, signs: [{ name: "One", shown: false }], chord: "not played" });
    expect(lines.flatMap((l) => l.fixes)).toEqual(["start"]);
    expect(allOk(lines)).toBe(false);
  });

  it("the light", () => {
    expect(line("camera", { brightness: 20 })).toMatchObject({ state: "problem", text: expect.stringContaining("dark") });
    expect(line("camera", { brightness: 250 })).toMatchObject({ state: "problem", text: expect.stringContaining("bright") });
    expect(line("camera", { cameraAlert: "No camera found." })).toMatchObject({ state: "problem", text: "No camera found." });
  });

  it("every sign has to be shown, and “just playing” recorded", () => {
    expect(line("signs", { signs: [{ name: "One", shown: true }, { name: "Two", shown: false }] })?.state).toBe("todo");
    expect(line("signs", { restRecorded: false })).toMatchObject({ state: "problem", fixes: ["teach"] });
    expect(line("signs", { signs: [] })).toMatchObject({ state: "problem", fixes: ["teach"] });
  });

  it("a chord that wasn't heard says where to look", () => {
    expect(line("sound", { chord: "not heard" })?.text).toContain("volume");
    expect(line("sound", { chord: "not heard", logic: LOGIC })?.text).toContain("armed");
  });

  it("Logic: the port, and its tempo unless it isn't followed", () => {
    expect(line("logic", { logic: { ...LOGIC, connected: false } })?.state).toBe("problem");
    expect(line("tempo", { logic: { ...LOGIC, bpm: null } })?.state).toBe("todo");
    expect(line("tempo", { logic: { ...LOGIC, bpm: null, clockPort: "" } })?.state).toBe("problem");
    expect(line("tempo", { logic: { ...LOGIC, followsClock: false } })).toBeUndefined();
  });

  it("Kazoo that listens over the internet doesn't pass without it", () => {
    const kazoo = { heard: true, error: null, needsInternet: true, online: false };
    expect(line("kazoo", { kazoo })?.state).toBe("problem");
    expect(line("kazoo", { kazoo: { ...kazoo, online: true } })).toMatchObject({ state: "ok", text: expect.stringContaining("as long as there is internet") });
    expect(line("kazoo", { kazoo: { ...kazoo, needsInternet: false } })?.state).toBe("ok");
  });

  it("a waiting update is no reason to stop", () => {
    expect(line("offline", { offline: { state: "ready", update: true, canInstall: false } })).toMatchObject({ state: "ok", text: expect.stringContaining("newer version") });
    expect(line("offline", { offline: { state: "off", update: false, canInstall: false } })).toBeUndefined();
  });
});

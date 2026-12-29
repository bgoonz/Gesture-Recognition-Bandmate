import { existsSync, readdirSync, statSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { DRUMS } from "../core/midi/contract";
import { loadBand } from "./bandSounds";

const FOLDER = "public/sounds/band/";
const onDisk = readdirSync(FOLDER, { recursive: true }).map((f) => String(f).replaceAll("\\", "/")).filter((f) => f.endsWith(".mp3"));

/** Loads the band with a pretend network and decoder, and returns the files it asked for. */
async function load() {
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url.split("sounds/band/")[1]);
    return { ok: true, arrayBuffer: async () => new ArrayBuffer(0) };
  });
  const ctx = { decodeAudioData: async () => ({ sampleRate: 48000, getChannelData: () => new Float32Array([0.5]) }) };
  const band = await loadBand(ctx as unknown as BaseAudioContext).finally(() => vi.unstubAllGlobals());
  return { asked, band };
}

describe("the recorded band", () => {
  it("has a recording for every drum the rhythms use", async () => {
    const { band } = await load();
    expect([...band.drums.keys()].sort()).toEqual(Object.keys(DRUMS).map(Number).sort());
  });

  it("loads each file once, and every file is in the app and used", async () => {
    const { asked } = await load();
    expect(new Set(asked).size).toBe(asked.length);
    expect([...asked].sort()).toEqual([...onDisk].sort());
  });

  it("carries its licence notes, and stays small enough to host", () => {
    expect(existsSync(`${FOLDER}LICENSES.md`)).toBe(true);
    const bytes = onDisk.reduce((sum, f) => sum + statSync(FOLDER + f).size, 0);
    expect(bytes).toBeLessThan(5_000_000);
  });
});

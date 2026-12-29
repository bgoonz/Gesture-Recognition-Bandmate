import { describe, expect, it } from "vitest";
import { Ears } from "./ears";
import type { Spotted } from "./spotter";

const TENTH = 1600;

/** Plays `seconds` of sound; `spots` are recognized at their second, `words` is what the sound says from then on. */
async function listen(seconds: number, { spots = [], words = [], attentive = () => false }: { spots?: (Spotted & { heardAt: number })[]; words?: [number, string][]; attentive?: (t: number) => boolean }) {
  const heard: string[] = [];
  let now = 0;
  let passes = 0;
  const ears = new Ears({
    spot: async () => spots.filter((s) => s.heardAt > now - 0.1 && s.heardAt <= now),
    transcribe: async () => (passes++, words.filter(([t]) => t <= now).at(-1)?.[1] ?? ""),
    onHeard: (text, isFinal) => heard.push(`${now.toFixed(1)} ${text}${isFinal ? "!" : ""}`),
  });
  for (let i = 1; i <= seconds * 10; i++) {
    now = i / 10;
    await ears.accept(new Float32Array(TENTH), attentive(now));
  }
  return { heard, passes };
}
const at = (word: string, spoken: number, heardAt: number) => ({ word, at: spoken * 16_000, heardAt });

describe("Kazoo's own ears", () => {
  it("turn nothing into words until the name is said", async () => {
    expect(await listen(5, { words: [[0, "take it from the top"]] })).toEqual({ heard: [], passes: 0 });
  });

  it("report the name at once, then the words as they come, then the whole", async () => {
    const { heard } = await listen(5, { spots: [at("kazoo", 1, 1.2)], words: [[1, "zoo"], [1.5, "Zoo, bring in"], [2, "Bring in the congas."]] });
    expect(heard[0]).toBe("1.2 kazoo");
    expect(heard.slice(1).map((h) => h.slice(4))).toEqual(["kazoo bring in", "kazoo Bring in the congas.", "kazoo Bring in the congas.!"]);
    expect(parseFloat(heard.at(-1)!)).toBeLessThan(3.1);
  });

  it("report the name alone when nothing follows", async () => {
    const { heard } = await listen(4, { spots: [at("kazoo", 1, 1.2)], words: [[0, "Zoo."]] });
    expect(heard.map((h) => h.slice(4))).toEqual(["kazoo", "kazoo!"]);
  });

  it("report “stop” in the same moment the spotter finds it", async () => {
    const { heard } = await listen(4, { spots: [at("kazoo", 1, 1.2), at("stop", 1.4, 1.6)], words: [[0, "Up."]] });
    expect(heard).toContain("1.6 kazoo stop");
  });

  it("report it too when “stop” is found before the name in front of it", async () => {
    const { heard } = await listen(4, { spots: [at("stop", 1.4, 1.5), at("kazoo", 1, 1.6)], words: [[0, "Up."]] });
    expect(heard.slice(0, 2)).toEqual(["1.6 kazoo", "1.6 kazoo stop"]);
  });

  it("leave “stop the drums” as it is", async () => {
    const { heard } = await listen(4, { spots: [at("kazoo", 1, 1.2), at("stop", 1.4, 1.6)], words: [[0, "Stop the drums."]] });
    expect(heard.at(-1)).toContain("kazoo Stop the drums.!");
  });

  it("ignore “stop” without the name, and long after it", async () => {
    expect((await listen(3, { spots: [at("stop", 1, 1.2)] })).heard).toEqual([]);
    const { heard } = await listen(8, { spots: [at("kazoo", 1, 1.2), at("stop", 5, 5.2)] });
    expect(heard.join()).not.toContain("stop");
  });

  it("need no name while they are attentive, and forget half-heard silence when that ends", async () => {
    const { heard } = await listen(5, { attentive: (t) => t > 1 && t < 3, words: [[1.5, "Tempo one twenty."]] });
    expect(heard.at(-1)).toContain("Tempo one twenty.!");
    expect(heard.join()).not.toContain("kazoo");
    expect((await listen(3, { attentive: (t) => t > 1 && t < 2 })).heard).toEqual([]);
  });

  it("stop collecting after ten seconds of talk", async () => {
    let n = 0;
    const words = Array.from({ length: 200 }, (_, i): [number, string] => [i / 10, `word ${n++}`]);
    expect((await listen(12, { spots: [at("kazoo", 1, 1)], words })).heard.some((h) => h.endsWith("!"))).toBe(true);
  });
});

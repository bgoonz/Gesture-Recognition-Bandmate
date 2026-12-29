import { describe, expect, it } from "vitest";
import { Spotter, SpotterPair, type SpotterModel } from "./spotter";

// A pretend model with nine tokens. Each block of sound gives the next eight outputs of a script,
// written as one letter per 40 ms; "." is nothing.
const LETTERS = ".~?KAZOST";
const id = (letter: string) => LETTERS.indexOf(letter);
const word = (word: string, letters: string) => ({ word, tokens: [...letters].map(id) });
const KEYWORDS = [word("kazoo", "KAZO"), word("stop", "ST")];

function pretend(script: string, sureness = 8, nothing = 0): SpotterModel {
  let at = 0;
  return {
    window: 45,
    hop: 32,
    encode: async () => Array.from({ length: 8 }, () => Float32Array.of(id(script[at++] ?? "."))),
    predict: async () => new Float32Array(1),
    score: async (sound, predictions) => predictions.map(() => Float32Array.from(LETTERS, (_, i) => (i === sound[0] ? sureness : i ? 0 : nothing))),
  };
}
const second = () => new Float32Array(16_000);
async function spot(s: { accept: Spotter["accept"] }) {
  return [...(await s.accept(second())), ...(await s.accept(second())), ...(await s.accept(second()))];
}

describe("the spotter", () => {
  it("finds the chosen words, in order, and says when", async () => {
    const heard = await spot(new Spotter(pretend("....K.AZ.O....S.T......"), KEYWORDS));
    expect(heard.map((h) => h.word)).toEqual(["kazoo", "stop"]);
    expect(heard[0].at).toBe(9 * 640); // the O
  });

  it.each(["....KAZ........", "....ZOKA.......", "...............", "....S...K......"])("finds nothing in %s", async (script) => {
    expect(await spot(new Spotter(pretend(script), KEYWORDS))).toEqual([]);
  });

  it("isn't pulled into a word that the sound hardly fits", async () => {
    expect(await spot(new Spotter(pretend("....KAZO.......", 2.5, 4.9), KEYWORDS))).toEqual([]);
  });
});

describe("two spotters on one sound", () => {
  const pair = (first: string, second: string) => {
    const scripts = [first, second];
    return new SpotterPair(() => pretend(scripts.shift()!), KEYWORDS);
  };

  // The second one hears everything four outputs later.
  it("says a word once when both find it", async () => {
    expect((await spot(pair("..KAZO..ST..", "......KAZO..ST.."))).map((h) => h.word)).toEqual(["kazoo", "stop"]);
  });

  it("finds a word that one of them misses", async () => {
    expect((await spot(pair("........ST..", "......KAZO......"))).map((h) => h.word).sort()).toEqual(["kazoo", "stop"]);
  });
});

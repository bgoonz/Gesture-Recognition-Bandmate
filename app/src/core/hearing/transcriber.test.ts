import { describe, expect, it, vi } from "vitest";
import { readTokens, Transcriber } from "./transcriber";

const base64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const WORDS = ["<unk>", "<s>", "</s>", "▁bring", "▁in", "▁the", "▁con", "gas", "."];
const tokens = readTokens(WORDS.map((w, i) => `${base64(w)}\t${i}`).join("\n"));
const sound = Float32Array.from({ length: 32_000 }, (_, i) => Math.sin(i / 4) / 4);

const saying = (ids: number[]) => ({
  listen: vi.fn(async () => {}),
  next: vi.fn(async () => {
    const id = ids.shift() ?? 2;
    return Float32Array.from(WORDS, (_, i) => +(i === id));
  }),
});

describe("the transcriber", () => {
  it("puts the word pieces together", async () => {
    expect(await new Transcriber(saying([3, 4, 5, 6, 7, 8]), tokens).transcribe(sound)).toBe("bring in the congas.");
  });

  it("doesn't ask the model about silence, for which it makes words up", async () => {
    const model = saying([3]);
    expect(await new Transcriber(model, tokens).transcribe(new Float32Array(32_000))).toBe("");
    expect(model.listen).not.toHaveBeenCalled();
  });

  it("ends when the model goes round in circles", async () => {
    const model = saying(Array(500).fill(3));
    await new Transcriber(model, tokens).transcribe(sound);
    expect(model.next.mock.calls.length).toBeLessThan(20);
  });
});

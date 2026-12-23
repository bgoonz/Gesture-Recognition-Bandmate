import { describe, expect, it } from "vitest";
import { EXAMPLES } from "./repair";
import { unfinished } from "./unfinished";

describe("unfinished", () => {
  it.each(["can you play", "Okay, can you", "play a", "put a chord progression over the", "can you make it", "congas in", "switch to", "sign one is called", "bring in the congas and"])("waits after %s", (t) => expect(unfinished(t)).toBe(true));
  it.each([...EXAMPLES, "stop", "come back in", "drone on", "key of A", "bring the congas in", "what's playing", "sevenths on", "play that", "go back", "turn both hands on", "is the metronome on", "set the key to a"])("doesn't wait after %s", (t) => expect(unfinished(t)).toBe(false));
});

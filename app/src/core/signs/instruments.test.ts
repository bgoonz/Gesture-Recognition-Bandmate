import { describe, expect, it } from "vitest";
import { sanitizeSettings } from "../controls/sanitize";
import { DEFAULT_SETTINGS } from "../settings";
import { INSTRUMENT_WORDS, INSTRUMENTS, type Instrument } from "./instruments";
import { modifierSteps, movementSteps } from "./motion/recording";
import { phasesFor } from "./recording";
import { restSign, type Sign } from "./types";

const chord: Sign = { id: "s", name: "Mine", intent: { type: "SET_CHORD", degree: 0 }, variants: [{ id: "v", samples: [] }] };
const last = (i: Instrument) => phasesFor(chord, i).at(-1)!.title;

describe("the instrument in training", () => {
  it("is drums unless chosen, also for settings saved before it existed", () => {
    expect(DEFAULT_SETTINGS.instrument).toBe("drums");
    expect(sanitizeSettings({ bpm: 100 }).instrument).toBe("drums");
    expect(sanitizeSettings({ instrument: "tuba" as Instrument }).instrument).toBe("drums");
    expect(sanitizeSettings({ instrument: "none" }).instrument).toBe("none");
  });

  it("the last step of a held sign has the instrument in hand", () => {
    expect(last("drums")).toBe("Now hold it with a stick in your hand");
    expect(last("guitar")).toBe("Now hold it with your guitar in your hands");
  });

  it("signs that move and modifiers use it too", () => {
    for (const i of INSTRUMENTS.filter((x) => x !== "none")) {
      for (const steps of [movementSteps("Mine", i), modifierSteps("Mine", false, i)]) {
        const inHand = steps.filter((s) => s.kind === "instrument");
        expect(inHand).toHaveLength(3);
        expect(inHand[0].title).toContain(INSTRUMENT_WORDS[i].inHand);
      }
    }
  });

  it("no instrument: skips every step that needs one, and keeps the rest", () => {
    expect(phasesFor(chord, "none")).toEqual(phasesFor(chord, "drums").slice(0, -1));
    expect(movementSteps("Mine", "none").map((s) => s.kind)).toEqual(Array(5).fill("plain"));
    expect(modifierSteps("Mine", false, "none").map((s) => s.kind)).toEqual([...Array(5).fill("plain"), ...Array(3).fill("leave")]);
    const said = JSON.stringify([phasesFor(chord, "none"), phasesFor(restSign(), "none"), movementSteps("Mine", "none"), modifierSteps("Mine", false, "none")]);
    expect(said).not.toMatch(/stick|drum|instrument|back to playing/i);
  });
});

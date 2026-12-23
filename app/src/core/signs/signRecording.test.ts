import { describe, expect, it } from "vitest";
import { readings, STILL, SWIPE_OUT, type Path } from "./motion/testing";
import { phasesFor } from "./recording";
import { SignRecordingSession } from "./signRecording";
import { isMovement, type Sign } from "./types";

const sign: Sign = { id: "s", name: "Mine", intent: { type: "SET_CHORD", degree: 0 }, variants: [{ id: "v", samples: [] }] };

/** Do `path` for every capture, holding still before and after, until the recording is over. */
function record(path: Path, tries = 40) {
  const rec = new SignRecordingSession(sign, sign.variants[0], phasesFor(sign, "drums"), "drums", 0);
  const said = new Set<string>();
  let now = 0;
  const tick = (t: number, hands: Parameters<typeof rec.tick>[1]) => said.add(rec.tick((now = t), hands).sub);
  for (let i = 0; i < tries && !rec.done; i++) {
    while (!rec.capturing && !rec.done) tick(now + 33, []);
    const t0 = now;
    const rs = [...readings(STILL, { ms: 600, t0, seed: i + 1 }), ...readings(path, { ms: 420, t0: t0 + 600, seed: i + 1 }), ...readings(() => path(1), { ms: 1300, t0: t0 + 1020, seed: i + 9 })];
    for (const r of rs) if (r.t > now && rec.capturing && !rec.done) tick(r.t, [r.hand]);
    while (rec.capturing && !rec.done) tick(now + 33, []);
  }
  return { rec, said: [...said].join("\n") };
}

describe("recording a new sign", () => {
  it("held still: becomes a hand shape", () => {
    const { rec, said } = record(STILL);
    const v = (rec.result() as { variant: Sign["variants"][number] }).variant;
    expect(isMovement(v)).toBe(false);
    expect(v.samples.length).toBeGreaterThan(40);
    expect(said).toContain("This sign holds still.");
  });

  it("moved: becomes takes, the first try included", () => {
    const { rec, said } = record(SWIPE_OUT);
    const v = (rec.result() as { variant: Sign["variants"][number] }).variant;
    expect(isMovement(v)).toBe(true);
    expect(v.takes!.length).toBeGreaterThanOrEqual(8);
    expect(said).toContain("This sign moves.");
  });

  it("asks again when it saw no hand, and gives nothing if skipped", () => {
    const rec = new SignRecordingSession(sign, sign.variants[0], phasesFor(sign, "drums"), "drums", 0);
    let now = 0;
    let count = "";
    while (now < 6500) count = rec.tick((now += 33), []).count;
    expect(count).toContain("try again");
    rec.next(now);
    expect(rec.done).toBe(true);
    expect(rec.result()).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { healthProblem, HealthLight, judge, type Facts, type Health } from "./health";
import { PerformanceMonitor } from "./monitor";

const FINE: Facts = { running: true, cameraOk: true, trackingOk: true, hidden: false, dawWanted: false, dawConnected: false, soundOk: true, stuckNotes: 0, clockJitterMs: null };

/** Ten seconds of a session. */
function session({ fps = 30, trackedFps = fps, late = 0, stallAt = [] }: { fps?: number; trackedFps?: number; late?: number; stallAt?: number[] } = {}) {
  const m = new PerformanceMonitor();
  m.watchFrom(0);
  const each = (hz: number, fn: (t: number) => void) => {
    for (let t = 1; t <= 10_000; t += 1000 / hz) fn(t);
  };
  each(fps, (t) => m.picture(t));
  each(trackedFps, (t) => m.tracked(30, t));
  each(100, (t) => !stallAt.some((s) => t > s && t < s + 200) && m.tick(t));
  each(8, (t) => m.sent([0x99, 70, 90], t + 100, t));
  for (let i = 0; i < late; i++) m.sent([0x99, 70, 90], 9000, 9030);
  return m.stats(10_000);
}
const verdict = (facts: Partial<Facts>, how = {}) => judge({ ...FINE, ...facts }, session(how));

describe("the numbers", () => {
  it("are rates, percentiles and counts over the last ten seconds", () => {
    const s = session({ trackedFps: 20, late: 2, stallAt: [4000] });
    expect(s.cameraFps).toBeCloseTo(30, 0);
    expect(s.trackedFps).toBeCloseTo(20, 0);
    expect(s.trackingMs).toEqual({ p50: 30, p95: 30 });
    expect(s).toMatchObject({ notes: 82, lateNotes: 2, latestMs: 30, stalls: 1 });
  });

  it("are unknown until the camera has been watched for a while", () => {
    const m = new PerformanceMonitor();
    m.watchFrom(0);
    m.picture(500);
    expect(m.stats(1000).cameraFps).toBeNull();
    expect(m.stats(5000).cameraFps).toBeCloseTo(0.2);
    m.watchFrom(5000); // back in view
    expect(m.stats(6000).cameraFps).toBeNull();
  });

  it("leave out untimed notes and note-offs", () => {
    const m = new PerformanceMonitor();
    m.sent([0x90, 60, 90], undefined, 100);
    m.sent([0x80, 60, 0], 50, 100);
    expect(m.stats(200).notes).toBe(0);
  });
});

describe("the light", () => {
  it("is green, without words, when all is well", () => expect(verdict({})).toEqual({ level: "green", why: "" }));
  it("is off before the start", () => expect(verdict({ running: false }).level).toBe("off"));
  it("is red for what the audience hears, or when signs can't be seen", () => {
    expect(verdict({ stuckNotes: 1, cameraOk: false }).why).toBe("Stuck note: press Esc");
    expect(verdict({ cameraOk: false })).toEqual({ level: "red", why: "Camera lost" });
    expect(verdict({ dawWanted: true })).toEqual({ level: "red", why: "Logic not connected" });
    expect(verdict({}, { stallAt: [1000, 3000, 6000] }).level).toBe("red");
    expect(verdict({}, { late: 6 }).level).toBe("red");
  });
  it("is amber for what can wait until after the song", () => {
    expect(verdict({ hidden: true }, { fps: 1 })).toEqual({ level: "amber", why: "Window covered: signs paused" });
    expect(verdict({}, { fps: 8 }).why).toBe("Camera is slow");
    expect(verdict({}, { trackedFps: 5 }).why).toBe("Hand tracking is slow");
    expect(verdict({}, { stallAt: [5000] })).toEqual({ level: "amber", why: "Computer is busy" });
    expect(verdict({ clockJitterMs: 12 }).level).toBe("amber");
  });

  it("doesn't flicker: one bad second changes nothing, and it clears slowly", () => {
    const light = new HealthLight();
    const green: Health = { level: "green", why: "" };
    const bad: Health = { level: "amber", why: "Camera is slow" };
    const seen = [green, bad, green, bad, bad, green, green, green, green].map((h) => light.update(h).level);
    expect(seen).toEqual(["green", "green", "green", "green", "amber", "amber", "amber", "amber", "green"]);
  });
});

describe("what the light tells the performance view", () => {
  it("interrupts only for a stuck note or no sound, and leaves what has its own message alone", () => {
    expect(healthProblem(verdict({ stuckNotes: 1 }))).toMatchObject({ level: "serious", text: "Stuck note: press Esc" });
    expect(healthProblem(verdict({ soundOk: false }))).toMatchObject({ level: "serious" });
    expect(healthProblem(verdict({}, { fps: 8 }))).toMatchObject({ level: "later" });
    for (const said of [{}, { cameraOk: false }, { trackingOk: false }, { hidden: true }, { dawWanted: true }]) expect(healthProblem(verdict(said))).toBeNull();
  });
});

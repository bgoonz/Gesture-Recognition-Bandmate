import { describe, expect, it } from "vitest";
import { cameraStalled, FRAME_STALL_MS, PAGE_STALL_MS } from "./stall";

const base = { cameraOk: true, hidden: false, now: 10_000, lastFrameAt: 10_000 - FRAME_STALL_MS - 1, lastDrawAt: 9_990 };

describe("cameraStalled", () => {
  it("is true when a visible window gets no frames for too long", () => {
    expect(cameraStalled(base)).toBe(true);
    expect(cameraStalled({ ...base, lastFrameAt: base.now - FRAME_STALL_MS })).toBe(false);
  });

  it("is never true for a hidden window, which gets no frames by design", () => {
    expect(cameraStalled({ ...base, hidden: true })).toBe(false);
  });

  it("is false while the browser isn't drawing the page, so nobody is looking for pictures", () => {
    expect(cameraStalled({ ...base, lastDrawAt: base.now - PAGE_STALL_MS })).toBe(false);
  });

  it("is false when the camera is already known to be lost", () => {
    expect(cameraStalled({ ...base, cameraOk: false })).toBe(false);
  });
});

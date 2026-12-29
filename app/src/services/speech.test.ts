import { afterEach, describe, expect, it, vi } from "vitest";

const track = { readyState: "live", stop: vi.fn() };
const stream = { getAudioTracks: () => [track], getTracks: () => [track] };

/** A browser whose recognizer takes a chosen microphone, or doesn't. */
async function browser({ takesTrack = true, unplugged = false } = {}) {
  vi.resetModules();
  track.stop.mockClear();
  const started: unknown[][] = [];
  const asked: unknown[] = [];
  class SpeechRecognition {
    start(...args: unknown[]) {
      if (takesTrack && args.length && args[0] !== track) throw new TypeError("not a track");
      started.push(args);
    }
    abort() {}
  }
  vi.stubGlobal("window", { SpeechRecognition });
  vi.stubGlobal("navigator", {
    mediaDevices: {
      getUserMedia: async ({ audio }: { audio: { deviceId?: { exact: string } } }) => {
        asked.push(audio.deviceId?.exact);
        if (unplugged && audio.deviceId) throw Object.assign(new Error("gone"), { name: "OverconstrainedError" });
        return stream;
      },
    },
  });
  const { listenContinuously } = await import("./speech");
  const errors: string[] = [];
  const listen = (mic: string) => listenContinuously({ onResult: () => {}, onError: (m) => errors.push(m) }, { mic });
  return { listen, started, asked, errors };
}
const settle = () => new Promise((r) => setTimeout(r, 5));
afterEach(() => vi.unstubAllGlobals());

describe("the microphone that the browser's speech recognition uses", () => {
  it("is the usual one, at once and without opening anything, unless another is chosen", async () => {
    const b = await browser();
    b.listen("");
    expect(b.started).toEqual([[]]);
    expect(b.asked).toEqual([]);
  });

  it("is the chosen one, which is let go again afterwards", async () => {
    const b = await browser();
    const stop = b.listen("mic-2");
    await settle();
    expect(b.started).toEqual([[track]]);
    expect(b.asked).toEqual(["mic-2"]);
    stop();
    expect(track.stop).toHaveBeenCalled();
  });

  it("is the usual one again, and says so, when the chosen one is gone", async () => {
    const b = await browser({ unplugged: true });
    b.listen("mic-2");
    await settle();
    expect(b.started).toEqual([[track]]);
    expect(b.errors.join()).toMatch(/isn't connected/);
  });

  it("is the usual one in a browser that can't take another, which says what to do", async () => {
    const b = await browser({ takesTrack: false });
    b.listen("mic-2");
    await settle();
    expect(b.started.at(-1)).toEqual([]);
    expect(b.asked).toEqual([]);
    expect(b.errors.join()).toMatch(/Kazoo's own hearing/);
  });
});

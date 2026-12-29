// Stand-ins for the hardware: MIDI ports that can be unplugged, and hands in front of the camera.
import type { Page } from "@playwright/test";
import type { HandReading } from "../../src/core/signs/features";

export interface FakeMidi {
  /** What was sent to each output, with when it should play and when it was sent. */
  sent: { port: string; bytes: number[]; at?: number; now: number }[];
  plug(name: string, there: boolean): void;
  /** A message arriving at an input. */
  hear(name: string, bytes: number[]): void;
  /** Logic's clock at a tempo, in real time; `null` silences it. Without `start` it just runs on. */
  clock(name: string, bpm: number | null, start?: boolean): void;
}
declare global {
  interface Window {
    midi: FakeMidi;
    hands: HandReading[];
  }
}

export const fakeMidi = (page: Page, outputs: string[], inputs: string[]) =>
  page.addInitScript(
    ({ outputs, inputs }) => {
      const sent: FakeMidi["sent"] = [];
      class Port extends EventTarget {
        state = "connected";
        readonly name: string;
        readonly id: string;
        constructor(name: string, type: string) {
          super();
          this.name = name;
          this.id = `${type}:${name}`;
        }
        send(bytes: number[], at?: number) {
          if (this.state !== "connected") throw new DOMException("port is gone", "InvalidStateError");
          sent.push({ port: this.name, bytes: [...bytes], at, now: performance.now() });
        }
      }
      const make = (names: string[], type: string) => new Map(names.map((n) => [`${type}:${n}`, new Port(n, type)]));
      const access = { outputs: make(outputs, "output"), inputs: make(inputs, "input"), onstatechange: null as (() => void) | null };
      Object.defineProperty(navigator, "requestMIDIAccess", { value: async () => access });
      const hear = (name: string, bytes: number[], timeStamp = performance.now()) => {
        const port = access.inputs.get(`input:${name}`);
        if (port?.state !== "connected") return;
        const e = new Event("midimessage");
        Object.defineProperties(e, { data: { value: new Uint8Array(bytes) }, timeStamp: { value: timeStamp } });
        port.dispatchEvent(e);
      };
      let timer: ReturnType<typeof setInterval> | undefined;
      window.midi = {
        sent,
        hear,
        plug(name, there) {
          for (const p of [...access.outputs.values(), ...access.inputs.values()]) if (p.name === name) p.state = there ? "connected" : "disconnected";
          access.onstatechange?.();
        },
        clock(name, bpm, start = false) {
          clearInterval(timer);
          if (!bpm) return;
          if (start) hear(name, [0xfa]);
          let next = performance.now();
          timer = setInterval(() => {
            for (; next <= performance.now(); next += 60000 / bpm / 24) hear(name, [0xf8], next);
          }, 5);
        },
      };
    },
    { outputs, inputs },
  );

/** Hand tracking that sees whatever `window.hands` says. Also saves loading the model. */
export const fakeHands = (page: Page) =>
  page.addInitScript(() => {
    window.hands = [];
    const Real = window.Worker;
    class SeesHands {
      onmessage: ((e: { data: unknown }) => void) | null = null;
      onerror = null;
      postMessage() {
        setTimeout(() => this.onmessage?.({ data: { ok: true, hands: window.hands } }), 5);
      }
      terminate() {}
    }
    window.Worker = function (url: string | URL, options?: WorkerOptions) {
      return String(url).includes("visionWorker") ? new SeesHands() : new Real(url, options);
    } as unknown as typeof Worker;
  });

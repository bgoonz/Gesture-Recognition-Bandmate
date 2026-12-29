// The microphone, listening for drum hits. The browser's own clean-up is off: it is made for
// speech and swallows drums. The app's own sound is told apart in core/drummer instead.
import { AudioTime } from "../core/drummer/audioTime";
import type { Echo, Levels } from "../core/drummer/echo";
import type { Hit } from "../core/drummer/hitDetector";
import type { FromListener, ToListener } from "./drumListener.worklet";
import workletUrl from "./drumListener.worklet?worker&url";

export interface DrumListenerHandlers {
  /** `at`: performance.now() time. */
  onHit: (hit: Hit, at: number) => void;
  /** How loud the microphone is now, in dB: about 50 times a second. */
  onLevel: (level: number) => void;
  /** The microphone went away. */
  onLost: () => void;
}

export function describeMicError(e: unknown): string {
  const name = (e as Error)?.name;
  if (name === "NotAllowedError") return "The microphone is blocked: allow it in the address bar, then turn this on again.";
  if (name === "NotFoundError") return "No microphone found. Plug one in, then turn this on again.";
  if (name === "NotReadableError") return "Another app is keeping the microphone to itself.";
  return `Can't listen for hits: ${(e as Error)?.message ?? e}`;
}

export class DrumListener {
  private ctx: AudioContext | null = null;
  private mic: MediaStream | null = null;
  private node: AudioWorkletNode | null = null;
  private time = new AudioTime();
  private captured: Levels[] | null = null;
  /** Counts starts and stops, so that a stop during a start wins. */
  private turn = 0;

  constructor(private readonly h: DrumListenerHandlers) {}

  get on() {
    return !!this.node;
  }

  /** How late the microphone is, as far as the browser knows (ms). */
  get latencyMs(): number {
    const latency = (this.mic?.getAudioTracks()[0]?.getSettings() as { latency?: number } | undefined)?.latency;
    return (latency || 0.015) * 1000;
  }

  /** `own`: the app's own sound, to leave out. False if it was stopped meanwhile. */
  async start(own: MediaStream | null): Promise<boolean> {
    this.stop();
    const turn = this.turn;
    const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const ctx = new AudioContext({ latencyHint: "interactive" });
    const give = () => {
      mic.getTracks().forEach((t) => t.stop());
      void ctx.close();
    };
    try {
      await ctx.audioWorklet.addModule(workletUrl);
      await ctx.resume();
    } catch (e) {
      give();
      throw e;
    }
    if (turn !== this.turn) {
      give();
      return false;
    }
    const node = new AudioWorkletNode(ctx, "drum-listener", { numberOfInputs: 2, numberOfOutputs: 1, channelCount: 1, channelCountMode: "explicit" });
    ctx.createMediaStreamSource(mic).connect(node, 0, 0);
    if (own) ctx.createMediaStreamSource(own).connect(node, 0, 1);
    node.connect(ctx.destination); // silent, but without it nothing runs
    this.time = new AudioTime();
    node.port.onmessage = ({ data }: MessageEvent<FromListener>) => this.receive(data);
    mic.getAudioTracks()[0].addEventListener("ended", () => this.mic === mic && this.h.onLost());
    Object.assign(this, { ctx, mic, node });
    return true;
  }

  stop() {
    this.turn++;
    this.mic?.getTracks().forEach((t) => t.stop());
    if (this.node) this.node.port.onmessage = null;
    void this.ctx?.close();
    this.ctx = this.mic = this.node = null;
  }

  private receive(m: FromListener) {
    if (m.type === "alive") {
      this.time.arrived(m.time, performance.now());
      this.h.onLevel(m.level);
    } else if (m.type === "hit") this.h.onHit(m.hit, this.time.toPage(m.hit.time));
    else this.captured?.push({ at: m.time, mic: m.mic, own: m.own });
  }

  private send(m: ToListener) {
    this.node?.port.postMessage(m);
  }

  setEcho(echo: Echo) {
    this.send({ type: "echo", echo });
  }

  setMinLevel(level: number) {
    this.send({ type: "min level", level });
  }

  /** The loudness of the microphone and of the app's own sound, block by block, for the next `ms`. */
  async capture(ms: number): Promise<Levels[]> {
    const captured: Levels[] = (this.captured = []);
    this.send({ type: "capture", on: true });
    await new Promise((r) => setTimeout(r, ms));
    this.send({ type: "capture", on: false });
    this.captured = null;
    return captured.map((l) => ({ ...l, at: this.time.toPage(l.at) }));
  }
}

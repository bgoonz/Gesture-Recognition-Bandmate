// Kazoo's own hearing: nothing leaves this computer, it needs no internet once it is downloaded,
// and it works in browsers that have no speech recognition.
import { resampler } from "../../core/hearing/resample";
import { closeMic, MIC_GONE, openMic, type OpenMic } from "../microphone";
import type { ListenHandlers } from "../speech";
import micWorklet from "./micWorklet?worker&url";
import type { FromWorker, ToWorker } from "./worker";

export const ownEarsSupported = () => typeof AudioWorkletNode !== "undefined" && typeof WebAssembly !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

let worker: Worker | null = null;
let ready: Promise<Worker> | null = null;
let onHeard: ((m: FromWorker) => void) | null = null;

/** Load the speech models; the first time they are downloaded. They stay loaded, so listening again starts at once. */
export function prepareOwnEars(): Promise<void> {
  ready ??= new Promise<Worker>((resolve, reject) => {
    const w = (worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }));
    const failed = (message: string) => {
      w.terminate();
      if (worker === w) worker = ready = null; // so that it can be tried again
      reject(new Error(message));
      onHeard?.({ type: "failed", message });
    };
    w.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      if (data.type === "ready") resolve(w);
      else if (data.type === "failed") failed(data.message);
      else onHeard?.(data);
    };
    w.onerror = (e) => failed(e.message || "its worker didn't start");
  });
  return ready.then(() => {});
}

export interface OwnEarsOptions {
  /** The microphone's id; "" is the computer's usual one. */
  mic: string;
  /** Whether words count without the name right now. */
  attentive: () => boolean;
}

const RETRY_MS = 3000;

/** Listen until the returned function is called. Reopens the microphone when it goes away. */
export function listenWithOwnEars(h: ListenHandlers, { mic, attentive }: OwnEarsOptions): () => void {
  let stopped = false;
  let open: OpenMic | null = null;
  let audio: AudioContext | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;

  const close = () => {
    clearTimeout(retry);
    closeMic(open);
    open = null;
    void audio?.close();
    audio = null;
  };
  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (onHeard === hear) onHeard = null;
    close();
  };
  const fail = (message: string) => {
    if (stopped) return;
    stop();
    h.onError(message, true);
  };
  const hear = (m: FromWorker) => {
    if (m.type === "heard") h.onResult(m.text, m.isFinal);
    else if (m.type === "failed") fail(`Kazoo's own hearing stopped working: ${m.message}. Choose another one in Settings, under “Kazoo hears with”.`);
  };

  const begin = async () => {
    try {
      const mine = await openMic(mic);
      if (stopped) return closeMic(mine);
      open = mine;
      if (mine.substitute) h.onError(MIC_GONE, false);
      const context = (audio = new AudioContext());
      await context.audioWorklet.addModule(micWorklet);
      const w = await ready;
      if (stopped || !w || audio !== context) return;
      const convert = resampler(context.sampleRate);
      const send = (message: ToWorker, move: Transferable[] = []) => w.postMessage(message, move);
      send({ type: "listen" });
      const tap = new AudioWorkletNode(context, "mic-tap", { numberOfOutputs: 0 });
      tap.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
        const samples = convert(data);
        send({ type: "sound", samples, attentive: attentive() }, [samples.buffer]);
      };
      context.createMediaStreamSource(mine.stream).connect(tap);
      void context.resume();
      mine.stream.getAudioTracks()[0]?.addEventListener("ended", () => again("The microphone was unplugged. Looking for another one…"));
    } catch (e) {
      const { name, message } = e as Error;
      if (name === "NotAllowedError") fail("The microphone is blocked: allow it in the address bar, then turn Kazoo listening back on.");
      else if (name === "NotFoundError") again("No microphone found. Plug one in; Kazoo keeps trying.");
      else again(`Kazoo can't use the microphone (${message}). Retrying…`);
    }
  };
  const again = (message: string) => {
    if (stopped) return;
    close();
    h.onError(message, false);
    retry = setTimeout(() => void begin(), RETRY_MS);
  };

  onHeard = hear;
  prepareOwnEars().then(begin, (e: Error) => fail(`Kazoo's own hearing couldn't start: ${e.message}.`));
  return stop;
}

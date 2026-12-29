// Always-on listening with the browser's speech recognition (Chrome and Edge). It runs
// continuously and restarts itself; the app looks for "Kazoo" in what it hears (core/ai/wake.ts).
//
// Trade-off: Chrome and Edge transcribe in the cloud, so while listening is on the audio is
// streamed to Google (Chrome) or Microsoft (Edge), and it needs the internet. Newer Chrome can do
// it on this computer instead (`local`), after a one-time language download. For browsers with
// neither, there is Kazoo's own hearing (hearing/ownEars.ts).
// The installed app has what its window has: Apple's service on a Mac, Microsoft's on Windows, where
// it doesn't always answer (docs/architecture/desktop-app.md).
import { closeMic, MIC_GONE, openMic, type OpenMic } from "./microphone";
import { installed } from "./platform";

interface Alternative {
  transcript: string;
}
interface Result {
  isFinal: boolean;
  0: Alternative;
}
interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { resultIndex: number; results: ArrayLike<Result> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  processLocally?: boolean;
  phrases?: unknown[];
  start(audio?: MediaStreamTrack): void;
  stop(): void;
  abort(): void;
}
interface Ctor {
  new (): RecognitionLike;
  available?(o: { langs: string[]; processLocally: boolean }): Promise<string>;
  install?(o: { langs: string[]; processLocally: boolean }): Promise<boolean>;
}
const LOCAL = { langs: ["en-US"], processLocally: true };

function recognizer(): Ctor | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export const speechSupported = () => !!recognizer();

/** Can this browser recognize speech on this computer at all? */
export const localSpeechSupported = () => !!recognizer()?.available;

let takesTrack: boolean | null = null;
/**
 * Can speech recognition listen to a microphone of our choice? Chrome and Edge can since version 135.
 * One that can refuses something that isn't a track; one that can't ignores it and starts, so it is stopped at once.
 */
function canChooseMic(SR: Ctor): boolean {
  if (takesTrack !== null) return takesTrack;
  const probe = new SR();
  try {
    probe.start({} as MediaStreamTrack);
    probe.abort();
    takesTrack = false;
  } catch (e) {
    takesTrack = e instanceof TypeError;
  }
  return takesTrack;
}

/** Get on-device recognition ready, downloading the language if needed (once, about 60 MB). Throws if it can't. */
export async function prepareLocalSpeech(): Promise<void> {
  const SR = recognizer();
  const state = (await SR?.available?.(LOCAL)) ?? "unavailable";
  if (state === "available") return;
  if (state === "unavailable" || !(await SR!.install?.(LOCAL))) throw new Error("this browser can't recognize speech on this computer");
}

export interface ListenOptions {
  /** Never send audio away: recognize on this computer (call prepareLocalSpeech first). */
  local?: boolean;
  /** Words to expect, so they are heard right. Only used with `local`. */
  phrases?: string[];
  /** The microphone's id; "" is the computer's usual one. */
  mic?: string;
}

/** Expected words, in browsers that take them. */
function biased(phrases: string[]): unknown[] | undefined {
  const Phrase = (window as unknown as { SpeechRecognitionPhrase?: new (p: string, boost: number) => unknown }).SpeechRecognitionPhrase;
  return Phrase && phrases.map((p) => new Phrase(p, 4));
}

export interface ListenHandlers {
  /** A transcript of one utterance so far (isFinal once the recognizer has settled it). */
  onResult: (text: string, isFinal: boolean) => void;
  /** fatal: listening has stopped and won't restart (e.g. the microphone is blocked). */
  onError: (message: string, fatal: boolean) => void;
}

/** Listen until the returned function is called. Restarts after silences and network blips. */
export function listenContinuously(h: ListenHandlers, { local = false, phrases = [], mic = "" }: ListenOptions = {}): () => void {
  const SR = recognizer();
  if (!SR) {
    h.onError("This browser has no speech recognition. Use Chrome or Edge.", true);
    return () => {};
  }
  let stopped = false;
  let delay = 250;
  let usePhrases = local && phrases.length > 0;
  let rec: RecognitionLike | null = null;
  let restart: ReturnType<typeof setTimeout> | undefined;
  let chosen: OpenMic | null = null;

  const begin = () => {
    if (stopped) return;
    rec = new SR();
    rec.lang = "en-US";
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    if (local) {
      rec.processLocally = true;
      const expected = usePhrases ? biased(phrases) : undefined;
      if (expected) rec.phrases = expected;
    }
    rec.onresult = (e) => {
      delay = 250;
      for (let i = e.resultIndex; i < e.results.length; i++) h.onResult(e.results[i][0].transcript, e.results[i].isFinal);
    };
    rec.onerror = (e) => {
      if (e.error === "phrases-not-supported") usePhrases = false; // go on without them
      else if (local && ["service-not-allowed", "language-not-supported"].includes(e.error)) {
        // Not quietly falling back: that would send audio to the cloud.
        stopped = true;
        h.onError("Speech recognition on this computer stopped working. Turn it off in Settings to use the browser's online one.", true);
      } else if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        stopped = true;
        h.onError(installed ? "Kazoo can't listen: allow Bandmate to use the microphone and speech recognition in this computer's privacy settings, then turn Kazoo listening back on." : "The microphone is blocked: allow it in the address bar, then turn Kazoo listening back on.", true);
      } else if (e.error === "network") {
        delay = Math.min(10000, delay * 4);
        h.onError(`Kazoo can't reach the speech service (no internet?). ${installed ? "You can type to Kazoo on the Train screen. " : ""}Retrying…`, false);
      } else if (e.error === "audio-capture") {
        delay = 3000;
        h.onError("No microphone found. Plug one in; Kazoo keeps trying.", false);
      } // "no-speech" and "aborted" are normal: just restart
    };
    rec.onend = () => {
      rec = null;
      if (!stopped) restart = setTimeout(begin, delay);
    };
    try {
      const track = chosen?.stream.getAudioTracks()[0];
      if (track?.readyState === "live") rec.start(track);
      else rec.start();
    } catch {
      restart = setTimeout(begin, 1000);
    }
  };

  /** Only for a chosen microphone: the usual one starts without waiting for anything. */
  const beginWithMic = async () => {
    try {
      if (canChooseMic(SR)) {
        const opened = await openMic(mic);
        if (stopped) return closeMic(opened);
        chosen = opened;
        if (opened.substitute) h.onError(MIC_GONE, false);
      } else h.onError("This browser always uses the computer's usual microphone. To use the one you chose, set “Kazoo hears with” to Kazoo's own hearing.", false);
    } catch {
      // Blocked or busy: the recognizer runs into the same thing and says what to do.
    }
    begin();
  };
  if (mic) void beginWithMic();
  else begin();

  return () => {
    stopped = true;
    closeMic(chosen);
    clearTimeout(restart);
    rec?.abort();
  };
}

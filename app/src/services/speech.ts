// Always-on listening with the browser's speech recognition (Chrome and Edge). It runs
// continuously and restarts itself; the app looks for "Kazoo" in what it hears (core/ai/wake.ts).
//
// Trade-off: Chrome and Edge transcribe in the cloud, so while listening is on the audio is
// streamed to Google (Chrome) or Microsoft (Edge), and it needs the internet. A fully local
// wake word (openWakeWord, docs/kazoo-voice-plan.md) can replace this behind the same function.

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
  start(): void;
  stop(): void;
  abort(): void;
}
type Ctor = new () => RecognitionLike;

function recognizer(): Ctor | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export const speechSupported = () => !!recognizer();

export interface ListenHandlers {
  /** A transcript of one utterance so far (isFinal once the recognizer has settled it). */
  onResult: (text: string, isFinal: boolean) => void;
  /** fatal: listening has stopped and won't restart (e.g. the microphone is blocked). */
  onError: (message: string, fatal: boolean) => void;
}

/** Listen until the returned function is called. Restarts after silences and network blips. */
export function listenContinuously(h: ListenHandlers): () => void {
  const SR = recognizer();
  if (!SR) {
    h.onError("This browser has no speech recognition. Use Chrome or Edge.", true);
    return () => {};
  }
  let stopped = false;
  let delay = 250;
  let rec: RecognitionLike | null = null;
  let restart: ReturnType<typeof setTimeout> | undefined;

  const begin = () => {
    if (stopped) return;
    rec = new SR();
    rec.lang = "en-US";
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      delay = 250;
      for (let i = e.resultIndex; i < e.results.length; i++) h.onResult(e.results[i][0].transcript, e.results[i].isFinal);
    };
    rec.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") {
        stopped = true;
        h.onError("The microphone is blocked: allow it in the address bar, then turn Kazoo listening back on.", true);
      } else if (e.error === "network") {
        delay = Math.min(10000, delay * 4);
        h.onError("Kazoo can't reach the speech service (no internet?). Retrying…", false);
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
      rec.start();
    } catch {
      restart = setTimeout(begin, 1000);
    }
  };
  begin();

  return () => {
    stopped = true;
    clearTimeout(restart);
    rec?.abort();
  };
}

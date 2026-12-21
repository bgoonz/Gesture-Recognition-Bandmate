// Push-to-talk with the browser's speech recognition (Chrome/Edge send the audio to their
// cloud service to transcribe). The fully local "Kazoo" wake word is planned separately.

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

type Ctor = new () => SpeechRecognitionLike;

const SR: Ctor | undefined =
  typeof window !== "undefined"
    ? ((window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor }).SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: Ctor }).webkitSpeechRecognition)
    : undefined;

export const speechSupported = !!SR;

export interface ListenHandlers {
  onInterim: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}

/** Starts listening; returns a stop function. */
export function listen(h: ListenHandlers): () => void {
  if (!SR) {
    h.onError("Speech recognition isn't available in this browser (use Chrome or Edge).");
    h.onEnd();
    return () => {};
  }
  const rec = new SR();
  rec.lang = "en-US";
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  let finalText = "";
  rec.onresult = (e) => {
    const results = Array.from(e.results);
    const text = results.map((r) => r[0].transcript).join(" ");
    if (results[results.length - 1]?.isFinal) finalText = text;
    h.onInterim(text);
  };
  rec.onerror = (e) => h.onError(e.error === "not-allowed" ? "Microphone is blocked: allow it in the address bar." : `Didn't catch that (${e.error}).`);
  rec.onend = () => {
    if (finalText.trim()) h.onFinal(finalText.trim());
    h.onEnd();
  };
  rec.start();
  return () => rec.stop();
}

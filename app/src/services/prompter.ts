// Beeps and spoken prompts for recording. They have their own sound output, so they are heard
// even when the music plays in Logic and the app's own instruments are off.
import type { Cue, Tone } from "../core/signs/recordingCues";
import type { RecordingPrompts } from "../core/settings";

/** Pitches (Hz) of each beep, one after the other. */
const TONES: Record<Tone, number[]> = { count: [660], start: [990], end: [880, 660], lost: [330, 330] };
const BEEP_S = 0.09;
const LOUDNESS = 0.16;

/** A voice on this computer: the browser's online voices would send the words (and sign names) away. */
function localVoice(): SpeechSynthesisVoice | undefined {
  const voices = globalThis.speechSynthesis?.getVoices().filter((v) => v.localService && v.lang.startsWith("en")) ?? [];
  return voices.find((v) => v.default) ?? voices[0];
}

export class Prompter {
  private ctx: AudioContext | null = null;

  constructor() {
    localVoice(); // the browser only loads its voices once asked
  }

  play(cues: Cue[], how: RecordingPrompts) {
    if (how === "off") return;
    for (const cue of cues) {
      if ("tone" in cue) this.beep(TONES[cue.tone]);
      else if (how === "voice") this.say(cue.say);
    }
  }

  hush() {
    globalThis.speechSynthesis?.cancel();
  }

  dispose() {
    this.hush();
    void this.ctx?.close();
    this.ctx = null;
  }

  private beep(pitches: number[]) {
    const ctx = (this.ctx ??= new AudioContext());
    pitches.forEach((frequency, i) => {
      const at = ctx.currentTime + 0.01 + i * BEEP_S * 1.6;
      const gain = new GainNode(ctx, { gain: 0 });
      gain.gain.setValueAtTime(LOUDNESS, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + BEEP_S);
      const o = new OscillatorNode(ctx, { frequency });
      o.connect(gain).connect(ctx.destination);
      o.start(at);
      o.stop(at + BEEP_S);
      o.onended = () => gain.disconnect();
    });
  }

  private say(text: string) {
    const voice = localVoice();
    if (!voice) return; // the beeps and the big text still guide the recording
    this.hush();
    const words = new SpeechSynthesisUtterance(text);
    words.voice = voice;
    words.lang = voice.lang;
    speechSynthesis.speak(words);
  }
}

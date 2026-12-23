// "Sound comes from": one choice in place of three settings (MIDI output, clock, muting) that
// had to agree. Port names are the ones docs/integrations/logic-integration.md sets up.
import type { Settings } from "../settings";

type SoundSettings = Pick<Settings, "midiOut" | "clockIn" | "mute">;
export type SoundSource = "computer" | "logic" | "custom";

/** Which choice the settings amount to; "custom" when they were set one by one to something else. */
export function soundSource(s: SoundSettings): SoundSource {
  if (!s.midiOut) return s.mute ? "custom" : "computer";
  return s.mute && s.clockIn === "auto" ? "logic" : "custom";
}

export const fromComputer = (): Partial<Settings> => ({ midiOut: "", mute: false });
/** Muting the browser belongs to it: otherwise every note plays twice. */
export const fromLogic = (port: string): Partial<Settings> => ({ midiOut: port, clockIn: "auto", mute: true });

/** In words, what a custom combination does. */
export function describeCustom(s: SoundSettings): string {
  if (!s.midiOut) return "Custom: this computer is muted and no MIDI is sent, so nothing is heard.";
  if (!s.mute) return `Custom: notes go to “${s.midiOut}” and also play on this computer. If you hear everything twice, choose Logic.`;
  return `Custom: notes go to “${s.midiOut}”, with the clock set by hand under Exact numbers.`;
}

export type LogicPort = { kind: "found"; name: string } | { kind: "choose"; names: string[] } | { kind: "none" };

const CLOCK = /bandmate clock/i; // carries Logic's clock to the app, never notes
const NOT_A_DAW = /wavetable|midi through/i; // built into Windows and Linux

/** The connected port that leads to Logic, a choice when it isn't clear, or none. */
export function logicPort(connected: readonly string[], saved: string): LogicPort {
  const names = connected.filter((n) => !CLOCK.test(n) && !NOT_A_DAW.test(n));
  if (names.includes(saved)) return { kind: "found", name: saved };
  const ours = names.filter((n) => /bandmate/i.test(n));
  if (ours.length === 1) return { kind: "found", name: ours[0] };
  const choices = ours.length ? ours : names;
  return choices.length ? { kind: "choose", names: choices } : { kind: "none" };
}

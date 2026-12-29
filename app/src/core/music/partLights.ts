// The parts of the band, each in a place that never moves: a place can be learned, a line of
// text has to be read.
import type { PatternId } from "../intents/intents";
import type { PartKind } from "../rhythm/part";

/** "coming" and "leaving" are waiting for the bar. */
export type LightState = "off" | "coming" | "on" | "leaving";

export interface PartLight {
  id: PlaceId;
  label: string;
  state: LightState;
}

/** A rhythm or written part as the player has it. */
export interface PlayingLayer {
  kind: PartKind;
  /** The built-in rhythm, or null for a written part. */
  pattern: PatternId | null;
  state: Exclude<LightState, "off">;
}

const PLACES = [
  { id: "drone", label: "Drone" },
  { id: "drums", label: "Drums" },
  { id: "shaker", label: "Shaker" },
  { id: "congas", label: "Congas" },
  { id: "bass", label: "Bass" },
  { id: "arp", label: "Arpeggio" },
  { id: "loop", label: "Loop" },
] as const;
export type PlaceId = (typeof PLACES)[number]["id"];

/** Written percussion lights Drums: muting and loudness treat the two as one as well. */
const PLACE_OF_PART: Record<PartKind, PlaceId> = { drums: "drums", percussion: "drums", bass: "bass", riff: "arp" };
const PLACE_OF_PATTERN: Record<PatternId, PlaceId> = { shaker: "shaker", congas: "congas", bassGroove: "bass", arp: "arp" };
/** When a place holds two things: a change that is coming matters most, one that leaves the other playing least. */
const WEIGHT: Record<LightState, number> = { coming: 3, on: 2, leaving: 1, off: 0 };
export const heaviest = (a: LightState, b: LightState): LightState => (WEIGHT[a] >= WEIGHT[b] ? a : b);

/** The light of a loop, from what it waits for. */
export function waitingLight(pending: "starts" | "changes" | "stops" | null, playing: boolean): LightState {
  if (pending === "stops") return "leaving";
  return pending ? "coming" : playing ? "on" : "off";
}

export function partLights(o: { drone: LightState; loop: LightState; layers: readonly PlayingLayer[] }): PartLight[] {
  const here = (id: PlaceId) => o.layers.filter((l) => (l.pattern ? PLACE_OF_PATTERN[l.pattern] : PLACE_OF_PART[l.kind]) === id).sort((a, b) => WEIGHT[b.state] - WEIGHT[a.state]);
  return PLACES.map(({ id, label }) => {
    if (id === "drone" || id === "loop") return { id, label, state: o[id] };
    const [top] = here(id);
    return { id, label: id === "arp" && top && !top.pattern ? "Riff" : label, state: top?.state ?? "off" };
  });
}

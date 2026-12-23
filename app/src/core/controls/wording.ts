// Everything the app says about a control: changes, facts and refusals. Never "Done".
import type { Control, Value } from "./types";

/** "a, b or c" */
export const orList = (items: readonly string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} or ${items.at(-1)}`);

/** A value as it is shown: "on", "85%", "Space". */
export function valueText(c: Control, v: Value): string {
  if (c.kind === "on/off") return v ? "on" : "off";
  if (c.kind === "number") return `${v}${c.unit}`;
  return c.options.find((o) => o.value === v)?.label ?? (v === "custom" ? "a setup made by hand" : String(v));
}

/** Which end of its range a number was stopped at. */
export type End = "highest" | "lowest";

const isAre = (c: Control) => (c.plural ? "are" : "is");
const theEnd = (end?: End) => (end ? `, the ${end}` : "");

/** "Tempo 90 → 120", "Metronome on", "Key E minor". */
export function changed(c: Control, old: Value, now: Value, end?: End): string {
  if (c.kind === "number") return `${c.label} ${valueText(c, old)} → ${valueText(c, now)}${theEnd(end)}`;
  const note = c.note?.(now);
  return `${c.label} ${valueText(c, now)}${note ? `, ${note}` : ""}`;
}

/** "Metronome is already on". */
export function already(c: Control, v: Value, end?: End): string {
  if (c.kind === "choice") return `Already so: ${c.label} ${valueText(c, v)}`;
  return `${c.label} ${isAre(c)} already ${valueText(c, v)}${theEnd(end)}`;
}

/** "Metronome is on", "Key E minor". */
export const fact = (c: Control, v: Value) => (c.kind === "choice" ? `${c.label} ${valueText(c, v)}` : `${c.label} ${isAre(c)} ${valueText(c, v)}`);

/** What it can be: "Tempo: 40 to 220". */
export function choices(c: Control): string {
  if (c.kind === "on/off") return `${c.label}: on or off`;
  if (c.kind === "number") return `${c.label}: ${valueText(c, c.min)} to ${valueText(c, c.max)}`;
  return `${c.label}: ${c.summary ?? orList(c.options.map((o) => o.label))}`;
}

export const cannot = (why: string) => `I can't do that: ${why}.`;
export const notByVoice = (c: Control) => cannot(c.where);
export const onlyInTrain = (c: { where: string }) => `I can't do that while you play. Go to Train first, or do it by hand: ${c.where}.`;
export const notAValue = (c: Control) => `I can't do that. ${choices(c)}.`;
export const unknownControl = (id: string) => cannot(`there is no setting called ${id}`);

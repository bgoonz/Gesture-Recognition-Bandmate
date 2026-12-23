// What undo needs to know about a command's changes to controls: only those are put back, so
// anything changed by hand since is kept.
import type { Settings } from "../settings";
import { control } from "./catalogue";
import type { Change } from "./types";
import { fact, valueText } from "./wording";

export interface Undoable extends Change {
  /** The saved settings behind it, as they were. */
  saved: Partial<Settings>;
}

/** Add changes to a record. A control changed twice goes back to where it was at first. */
export function record(undoables: Undoable[], changes: readonly Change[], before: Readonly<Settings>) {
  for (const change of changes) {
    const earlier = undoables.find((u) => u.control === change.control);
    if (earlier) earlier.new = change.new;
    else undoables.push({ ...change, saved: Object.fromEntries(control(change.control).keys.map((k) => [k, before[k]])) });
  }
}

/** The settings to put back, and what to say about it. */
export function putBack(undoables: readonly Undoable[], settings: Readonly<Settings>): { patch: Partial<Settings>; reply: string } {
  const patch: Partial<Settings> = {};
  const said = undoables.map((u) => {
    const c = control(u.control);
    const now = c.get({ settings });
    if (now !== u.new) return `${fact(c, now)}, changed since, so left alone`;
    Object.assign(patch, u.saved);
    return `${c.label} back to ${valueText(c, u.old)}`;
  });
  return { patch, reply: said.join("; ") };
}

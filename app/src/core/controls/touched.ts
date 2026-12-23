// The control that was changed last, by voice or by hand: what "a bit more" and "put it back" are about.
import type { Outcome } from "./gate";
import type { Command, Source, Value } from "./types";

export interface Touched {
  command: Command;
  source: Source;
  at: number;
  /** Its value before. */
  old: Value;
}

/** Changes by hand closer together than this are one drag of a slider. */
const DRAG_MS = 1500;

export function touch(last: Touched | null, commands: readonly Command[], source: Source, { ok, changes }: Outcome, at: number, value: (id: string) => Value): Touched | null {
  const command = commands.filter((c) => c.do !== "get").at(-1);
  if (!ok || !command) return last;
  const drag = source === "screen" && last?.source === "screen" && last.command.control === command.control && at - last.at < DRAG_MS;
  return { command, source, at, old: drag ? last.old : (changes.find((c) => c.control === command.control)?.old ?? value(command.control)) };
}

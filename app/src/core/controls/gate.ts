// The one way in for every change to a control, whoever asks: checks all of the commands first,
// then carries out all of them, or none.
import { DEFAULT_SETTINGS } from "../settings";
import { findControl } from "./catalogue";
import type { Change, Command, Control, ControlContext, NumberControl, Source, Value } from "./types";
import { already, cannot, changed, fact, notAValue, notByVoice, onlyInTrain, unknownControl, type End } from "./wording";

export interface Outcome {
  ok: boolean;
  /** What changed, in order. Empty when refused. */
  changes: Change[];
  reply: string;
}

interface Step {
  control: Control;
  old: Value;
  value: Value;
}

export interface Plan {
  ok: boolean;
  steps: Step[];
  reply: string;
}

/** A command that can't be carried out; the message is the reply. */
class Refusal extends Error {}

const plain = (v: unknown) => String(v).toLowerCase().replace(/[^a-z0-9#]+/g, " ").trim();
const ON = ["on", "true", "yes"];
const OFF = ["off", "false", "no"];
const UNITS = /\s*(?:%|percent|ms|milliseconds|bpm|palms\/s)\s*$/i;

/** The number a value means; "highest" and "lowest" are the ends of the range. NaN when it isn't one. */
function toNumber(c: NumberControl, v: unknown): number {
  if (typeof v === "number") return v;
  if (typeof v !== "string") return NaN;
  if (v === "highest") return c.max;
  if (v === "lowest") return c.min;
  const text = v.replace(UNITS, "").trim();
  return text ? Number(text) : NaN;
}

const rounded = (n: number, step: number) => Number(n.toFixed(step < 1 ? 2 : 0));

/** What a command asks a control to be. Refuses rather than guess. */
function wanted(c: Control, cmd: Command, old: Value): { value: Value; end?: End } {
  if (cmd.do === "reset") return { value: c.get({ settings: DEFAULT_SETTINGS }) };
  const no = new Refusal(notAValue(c));
  switch (c.kind) {
    case "on/off": {
      if (cmd.do === "toggle") return { value: !old };
      const word = plain(cmd.value);
      if (cmd.do !== "set" || !(ON.includes(word) || OFF.includes(word))) throw no;
      return { value: ON.includes(word) };
    }
    case "number": {
      const n = cmd.do === "set" ? toNumber(c, cmd.value) : cmd.do === "nudge" ? (old as number) * (cmd.times ?? 1) + (cmd.by ?? 0) : NaN;
      if (Number.isNaN(n)) throw no;
      const end = n > c.max || cmd.value === "highest" ? "highest" : n < c.min || cmd.value === "lowest" ? "lowest" : undefined;
      return { value: rounded(Math.max(c.min, Math.min(c.max, n)), c.step), end };
    }
    case "choice": {
      if (cmd.do === "nudge" && c.shift && Number.isFinite(cmd.by)) return { value: c.shift(old as string, cmd.by!) };
      if (cmd.do !== "set" || typeof cmd.value !== "string") throw no;
      const words = plain(cmd.value);
      const option = c.options.find((o) => o.value === cmd.value) ?? c.options.find((o) => words && (plain(o.value) === words || plain(o.label) === words || o.says.includes(words)));
      const value = option?.value ?? c.complete?.(words, old as string) ?? (c.open ? cmd.value : undefined);
      if (value === undefined) throw no;
      return { value };
    }
  }
}

function checkAllowed(c: Control, source: Source, ctx: ControlContext) {
  if (source === "screen" || c.voice === "always") return;
  if (c.voice === "never") throw new Refusal(notByVoice(c));
  if (ctx.mode === "play") throw new Refusal(onlyInTrain(c));
}

/** Check commands and word the reply, without changing anything. */
export function plan(commands: readonly Command[], source: Source, ctx: ControlContext): Plan {
  const now = new Map<string, Value>(); // later commands build on earlier ones
  const steps: Step[] = [];
  const said: string[] = [];
  try {
    for (const cmd of commands) {
      const c = findControl(cmd.control);
      if (!c) throw new Refusal(unknownControl(cmd.control));
      const old = now.get(c.id) ?? c.get(ctx);
      if (cmd.do === "get") {
        said.push(fact(c, old));
        continue;
      }
      checkAllowed(c, source, ctx);
      const { value, end } = wanted(c, cmd, old);
      const reason = source === "screen" ? null : c.ready?.(ctx, value); // the screen shows for itself what can't be used now
      if (reason) throw new Refusal(cannot(reason));
      now.set(c.id, value);
      if (value !== old || c.repeats) steps.push({ control: c, old, value });
      said.push(value === old ? already(c, value, end) : changed(c, old, value, end));
    }
  } catch (e) {
    if (e instanceof Refusal) return { ok: false, steps: [], reply: e.message };
    throw e;
  }
  return { ok: true, steps, reply: said.join("; ") };
}

/** Check the commands, and carry them out if every one of them is fine. */
export function run(commands: readonly Command[], source: Source, ctx: ControlContext): Outcome {
  const { ok, steps, reply } = plan(commands, source, ctx);
  steps.forEach((s) => s.control.set(ctx, s.value));
  return { ok, reply, changes: steps.filter((s) => s.value !== s.old).map((s) => ({ control: s.control.id, old: s.old, new: s.value })) };
}

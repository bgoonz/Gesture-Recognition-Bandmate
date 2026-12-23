// The gate for a whole request, music and controls together: every call is checked before the
// first one runs, so a request happens completely or not at all.
import { findAction, toCommands, type Action, type Given } from "./actions";
import { plan } from "./gate";
import { missing, wrongArgs } from "./schema";
import type { ControlContext, Source } from "./types";
import { cannot, onlyInTrain } from "./wording";

export interface Call {
  name: string;
  args: Given;
}

/** Why an action can't be done now whatever its arguments, or null. `asked`: it was a question, not a request. */
export function actionBlocked(a: Action, ctx: ControlContext, asked = false): string | null {
  if (a.voice === "train" && ctx.mode === "play") return onlyInTrain(a);
  const reason = a.ready?.(ctx);
  if (!reason) return null;
  return asked ? `Not right now: ${reason}.` : cannot(reason);
}

/** `later`: something before it in the request may change what it depends on. */
function refusal({ name, args }: Call, source: Source, ctx: ControlContext, later: boolean): string | null {
  if (name === "control" && source !== "ai") return null; // the gate for controls checks these
  const a = findAction(name);
  if (!a) return cannot(`there is no action called ${name}`);
  // The local rules leave out what has a usual value. The AI has to say it: its empty calls are
  // more often mistakes, and one of them could silence the band.
  const lacking = source === "ai" ? missing(a.args, args) : null;
  // A control pulls numbers into range and names its choices by itself.
  const wrong = lacking ?? (a.commands ? null : wrongArgs(a.args, args));
  if (wrong) return cannot(wrong);
  const reason = actionBlocked(a, ctx);
  if (reason) return reason;
  const now = ctx.check(name, args, later);
  return now && cannot(now);
}

/** `reply` says why not, and `refused` which call it is about. */
export interface Checked {
  ok: boolean;
  reply: string;
  refused?: Call;
}

/** Check all the calls of a request without doing anything. */
export function checkCalls(calls: readonly Call[], source: Source, ctx: ControlContext): Checked {
  for (const [i, call] of calls.entries()) {
    const reply = refusal(call, source, ctx, i > 0);
    if (reply) return { ok: false, reply, refused: call };
  }
  return plan(calls.flatMap((c) => toCommands(c.name, c.args) ?? []), source, ctx);
}

// Plain-language answers after teaching a modifier: is it recognized, does it start on its
// sign, would leaving the sign set it off, does it end on another sign or look like another one.
import type { SignClassifier } from "../classifier";
import { describeChange, sameChange } from "../modifiers";
import { isMovement, type Feature, type Sign } from "../types";
import { dtw } from "./dtw";
import type { ModifierClassifier } from "./modifierClassifier";

export interface ModifierCheck {
  /** What to tell the drummer, most important first. */
  advice: string[];
  ok: boolean;
}

/** The held sign that at least half of these hand shapes are read as, if any. */
function mostly(shapes: { one?: Feature; both?: Feature }[], held: SignClassifier): Sign | null {
  const counts = new Map<Sign, number>();
  for (const { one, both } of shapes) {
    const s = one && held.classify(one, both).sign;
    if (s) counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  const [best] = [...counts].sort((a, b) => b[1] - a[1]);
  return best && best[1] * 2 >= shapes.length ? best[0] : null;
}

export function checkModifier(sign: Sign, modifierId: string, motion: ModifierClassifier, held: SignClassifier): ModifierCheck {
  const me = motion.model(modifierId);
  if (!me) return { ok: false, advice: ["Not recorded yet, so it does nothing."] };
  const { takes, leaving, change } = me.modifier;
  const n = takes.length;

  // Leave each take out: is its nearest other take inside the limit, and clearly closer than any other modifier?
  const rivals = motion.modelsFor(sign).filter((m) => m !== me && !sameChange(m.modifier.change, change));
  let recognized = n === 1 ? 1 : 0;
  let lookalike: string | null = null;
  me.templates.forEach((t, i) => {
    let rival = Infinity;
    for (const m of rivals) {
      const ratio = Math.min(...m.templates.map((o) => dtw(t.shape.points, o.shape.points))) / m.limit;
      if (ratio <= 1) lookalike ??= describeChange(m.modifier.change);
      rival = Math.min(rival, ratio);
    }
    if (n === 1) return;
    const own = Math.min(...me.templates.filter((_, j) => j !== i).map((o) => dtw(t.shape.points, o.shape.points))) / me.limit;
    if (own <= 1 && own <= rival * motion.margin) recognized++;
  });

  const startsOn = mostly(takes.map((t) => ({ one: t.start, both: t.startBoth })), held);
  const canStartHere = sign.variants.some(isMovement) || startsOn?.id === sign.id;
  const endsLike = mostly(takes.map((t) => ({ one: t.end, both: t.endBoth })), held);
  const endsElsewhere = endsLike && endsLike.id !== sign.id ? endsLike : null;

  const advice: string[] = [];
  if (!canStartHere) advice.push(`Most takes don't start on "${sign.name}". Hold it for a moment before you make the move.`);
  if (me.leavingHits) advice.push(`Leaving "${sign.name}" would have set this off ${me.leavingHits} time${me.leavingHits === 1 ? "" : "s"}. It is now stricter, so it may be missed. Try a move unlike dropping your hand.`);
  if (lookalike) advice.push(`Looks like "${lookalike}". Make one of them more different.`);
  if (endsElsewhere) advice.push(`Ends like "${endsElsewhere.name}", which is already a sign. Going from "${sign.name}" to "${endsElsewhere.name}" could be read as this modifier. Add a turn or a lift.`);
  if (n < 2) advice.push("Record a few more takes so it's recognized more reliably.");
  else if (recognized < n) advice.push(`Recognized ${recognized} of ${n} takes. Record a few more, done the way you'll do it while playing.`);
  if (!leaving.length) advice.push(`Record more, and do the last step too: leaving "${sign.name}" the way you normally would.`);
  const ok = !advice.length;
  if (ok) advice.push(`Recognized ${recognized} of ${n}. Leaving "${sign.name}" doesn't set it off.`);
  return { ok, advice };
}

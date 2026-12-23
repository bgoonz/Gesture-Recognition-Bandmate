// Plain-language answers after teaching a sign that moves: is it recognized, would drumming set it
// off, does it start on a shape that is already a sign, does it look like another movement.
import type { SignClassifier } from "../classifier";
import type { Sign } from "../types";
import type { MotionClassifier } from "./classifier";
import { dtw } from "./dtw";

export interface MovementCheck {
  takes: number;
  /** Takes recognized when left out in turn. */
  recognized: number;
  drummingHits: number;
  /** Seconds of drumming it was tested against. */
  drummingSeconds: number;
  /** A held sign that most takes start on. */
  startsLike: Sign | null;
  /** Another movement it can be mistaken for. */
  lookalike: Sign | null;
  /** What to tell the drummer, most important first. */
  advice: string[];
  ok: boolean;
}

/** Less drumming than this, and the drumming test is weak. */
const ENOUGH_DRUMMING_S = 120;

export function checkMovement(sign: Sign, variant: number, motion: MotionClassifier, held: SignClassifier): MovementCheck {
  const models = motion.models();
  const me = models.find((m) => m.sign.id === sign.id && m.variant === variant);
  const takes = sign.variants[variant]?.takes ?? [];
  const drummingSeconds = motion.drumming().reduce((s, t) => s + (t.frames.length > 1 ? t.frames[t.frames.length - 1].t - t.frames[0].t : 0), 0) / 1000;
  const empty: MovementCheck = { takes: takes.length, recognized: 0, drummingHits: 0, drummingSeconds, startsLike: null, lookalike: null, advice: [], ok: false };
  if (!me) return { ...empty, advice: ["Record this sign first."] };

  // Leave each take out: is its nearest other take inside the limit, and clearly closer than any other movement?
  let recognized = 0;
  let lookalike: Sign | null = null;
  me.templates.forEach((t, i) => {
    const own = Math.min(...me.templates.filter((_, j) => j !== i).map((o) => dtw(t.shape.points, o.shape.points)));
    let rival = Infinity;
    for (const m of models) {
      if (m.sign.id === sign.id) continue;
      const d = Math.min(...m.templates.map((o) => dtw(t.shape.points, o.shape.points)));
      if (d / m.limit < rival) rival = d / m.limit;
      if (d <= m.limit && !lookalike) lookalike = m.sign;
    }
    const ratio = own / me.limit;
    if (me.templates.length > 1 && ratio <= 1 && ratio <= rival * motion.margin) recognized++;
  });
  if (me.templates.length === 1) recognized = 1;

  // Start shape: the held sign (if any) that most takes begin on.
  const counts = new Map<Sign, number>();
  for (const t of takes) {
    if (!t.start) continue;
    const s = held.classify(t.start, t.startBoth).sign;
    if (s && s.id !== sign.id) counts.set(s, (counts.get(s) ?? 0) + 1);
  }
  let startsLike: Sign | null = null;
  for (const [s, n] of counts) if (n * 2 >= takes.length && (!startsLike || n > counts.get(startsLike)!)) startsLike = s;

  const advice: string[] = [];
  if (startsLike) advice.push(`Starts like "${startsLike.name}", which is already a sign. Begin with another hand shape, don't pause on it, or make this a modifier of "${startsLike.name}".`);
  if (me.drummingHits) advice.push(`Your drumming would have set this off ${me.drummingHits} time${me.drummingHits === 1 ? "" : "s"}. It is now stricter, so it may be missed. Try a bigger move or an open hand.`);
  const lk = lookalike as Sign | null;
  if (lk) advice.push(`Looks like "${lk.name}". Make one of them more different.`);
  if (takes.length < 2) advice.push("Record a few more takes so it's recognized more reliably.");
  else if (recognized < takes.length) advice.push(`Recognized ${recognized} of ${takes.length} takes. Record a few more, done the way you'll do it while playing.`);
  if (!drummingSeconds) advice.push(`Record "${motion.restName}" so your drumming can be checked against this sign.`);
  else if (drummingSeconds < ENOUGH_DRUMMING_S) advice.push(`Checked against ${Math.round(drummingSeconds)} seconds of your drumming. Record more "${motion.restName}" (about 2 minutes in all) for a stronger check.`);
  const ok = !startsLike && !me.drummingHits && !lk && recognized === takes.length && takes.length >= 2;
  if (ok) advice.unshift(`Recognized ${recognized} of ${takes.length}. Never set off by your drumming.`);
  return { takes: takes.length, recognized, drummingHits: me.drummingHits, drummingSeconds, startsLike, lookalike: lk, advice, ok };
}

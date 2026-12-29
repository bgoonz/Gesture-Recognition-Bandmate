// Plays a recording of hands through the recognizer and counts: signs caught, signs missed, and
// signs that fired when nobody made one.
import { SignClassifier } from "../signs/classifier";
import { frameHands } from "../signs/features";
import { GestureGate, MotionMeter } from "../signs/gate";
import { HandReader } from "../signs/handReader";
import { ClosestHand } from "../signs/hands";
import { describeChange } from "../signs/modifiers";
import { MotionSigns } from "../signs/motionSigns";
import { busiest, Captures, trimTake, type Capture } from "../signs/motion/takes";
import { REST_ID, sampleCount, type Sign } from "../signs/types";
import { restOf, unpackHands, type Cue, type HandsFile, type Span } from "./handsFile";

export interface Fired {
  t: number;
  /** The sign's name; for a modifier, with what it does. */
  name: string;
}

/** What fires, and when, with these signs. */
export function replay(rec: HandsFile, signs: Sign[] = rec.signs): Fired[] {
  const { dwell, strict, motion, bothHands } = rec.settings;
  const classifier = new SignClassifier({ strictness: strict });
  const moves = new MotionSigns(strict);
  classifier.setSigns(signs);
  moves.setSigns(signs);
  const reader = new HandReader({ closestHand: new ClosestHand(), motion: new MotionMeter(), classifier, moves, gate: new GestureGate({ dwellMs: dwell }) });
  const aspect = rec.camera.width / rec.camera.height;
  const out: Fired[] = [];
  for (const f of rec.frames) {
    const { held, moved } = reader.read(unpackHands(f), aspect, f.t, { bothHands, motion, listen: true });
    if (held.fired) out.push({ t: f.t, name: signs.find((s) => s.id === held.fired)!.name });
    if (moved) out.push({ t: f.t, name: moved.kind === "sign" ? moved.sign.name : `${moved.sign.name}, ${describeChange(moved.modifier.change)}` });
  }
  return out;
}

export interface SignResult {
  name: string;
  /** Times it was asked for, and caught. */
  asked: number;
  hits: number;
  /** Other signs that fired instead, and how often. */
  mistakenFor: Record<string, number>;
  /** Pictures without a hand while it was asked for, as a share. */
  handLost: number;
  /** Learned from this many of its own times, which aren't counted; 0 when the player's taught sign was used. */
  learnedFrom: number;
}

export interface Report {
  signs: SignResult[];
  /** Fired without being asked for: while playing, or between two signs. */
  falseTriggers: (Fired & { during: "playing" | "between signs" })[];
  playingSeconds: number;
  /** Camera pictures per second. */
  fps: number;
}

/** A sign may be recognized this long after its cue has ended. */
const GRACE_MS = 700;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const within = (t: number, s: Span, grace = 0) => t >= s.from && t <= s.to + grace;

export interface CheckOptions {
  /** Signs to use instead of the recording's own. */
  signs?: Sign[];
  /** Teach every sign from this many of its own times in the recording, whatever has been taught. */
  learn?: number;
}

/** Signs that weren't taught are learned from this many of their times at most. */
const LEARN_FROM = 8;

export function checkHands(rec: HandsFile, { signs = rec.signs, learn }: CheckOptions = {}): Report {
  const names = [...new Set(rec.cues.map((c) => c.name))];
  const taught = (name: string) => (learn ? undefined : signs.find((s) => s.id !== REST_ID && sampleCount(s) > 0 && same(s.name, name)));
  const cuesOf = (name: string) => rec.cues.filter((c) => c.name === name);

  // Signs nobody taught are learned from their first few times, and tested on the ones made while playing.
  const unseen: Span[] = [];
  const learned: { sign: Sign; from: number }[] = [];
  for (const name of names) {
    if (taught(name)) continue;
    const cues = cuesOf(name);
    const plain = cues.filter((c) => c.plain).length;
    const from = Math.min(learn ?? LEARN_FROM, plain || Math.floor(cues.length / 2));
    unseen.push(...cues.slice(0, from));
    learned.push({ sign: learnSign(rec, name, cues.slice(0, from)), from });
  }
  // The same goes for playing: learned from its first half, tested on its second.
  const learnPlaying = learned.length > 0;
  const halves = rec.playing.map((p) => (p.from + p.to) / 2);
  const base = learn ? [restOf(signs)] : signs;
  const used = [...base.map((s) => (s.id === REST_ID && learnPlaying ? withPlaying(rec, s, rec.playing.map((p, i) => ({ from: p.from, to: halves[i] }))) : s)), ...learned.map((l) => l.sign)];
  const playing = learnPlaying ? rec.playing.map((p, i) => ({ from: halves[i], to: p.to })) : rec.playing;
  if (learnPlaying) unseen.push(...rec.playing.map((p, i) => ({ from: p.from, to: halves[i] })));

  const fired = replay(rec, used);
  const spent = new Set<Fired>(fired.filter((f) => unseen.some((u) => within(f.t, u, GRACE_MS)) && !playing.some((p) => within(f.t, p))));
  const results = names.map((name): SignResult => {
    const from = learned.find((l) => l.sign.name === name)?.from ?? 0;
    const cues = cuesOf(name).filter((c, i) => i >= from && (!from || !c.plain || learn));
    const mistakenFor: Record<string, number> = {};
    let hits = 0;
    for (const cue of cues) {
      const here = fired.filter((f) => !spent.has(f) && within(f.t, cue, GRACE_MS));
      const hit = here.find((f) => same(f.name, name));
      if (hit) hits++;
      for (const f of here) {
        spent.add(f);
        // Once is what was asked for; anything more is as wrong as another sign.
        if (f !== hit) mistakenFor[f.name] = (mistakenFor[f.name] ?? 0) + 1;
      }
    }
    const seen = rec.frames.filter((f) => cues.some((c) => within(f.t, c)));
    return { name, asked: cues.length, hits, mistakenFor, handLost: seen.filter((f) => !f.hands.length).length / Math.max(1, seen.length), learnedFrom: from };
  });
  const span = rec.frames[rec.frames.length - 1].t - rec.frames[0].t;
  return {
    signs: results,
    falseTriggers: fired.filter((f) => !spent.has(f)).map((f) => ({ ...f, during: playing.some((p) => within(f.t, p)) ? "playing" : "between signs" })),
    playingSeconds: playing.reduce((s, p) => s + p.to - p.from, 0) / 1000,
    fps: span ? ((rec.frames.length - 1) * 1000) / span : 0,
  };
}

/** Each hand's frames during a stretch. */
function capture(rec: HandsFile, span: Span): Capture[] {
  const c = new Captures();
  const aspect = rec.camera.width / rec.camera.height;
  for (const f of rec.frames) if (within(f.t, span)) c.add(frameHands(unpackHands(f), aspect), f.t);
  return c.list();
}

/** Teach a sign from its cues, moving or held still, whichever most of them were. */
function learnSign(rec: HandsFile, name: string, cues: Cue[]): Sign {
  const captures = cues.flatMap((c) => busiest(capture(rec, c)) ?? []);
  const takes = captures.flatMap((c) => trimTake(c) ?? []);
  const sign = (v: Partial<Sign["variants"][number]>): Sign => ({ id: `learned:${name}`, name, intent: { type: "NONE" }, variants: [{ id: "v1", samples: [], ...v }] });
  if (takes.length * 2 > captures.length) return sign({ takes });
  // Held still: the middle of each cue, when the hand has arrived and not left yet.
  return sign({ samples: captures.flatMap((c) => c.features.slice(Math.floor(c.features.length * 0.45), Math.ceil(c.features.length * 0.9)).filter((_, i) => i % 3 === 0)) });
}

/** The "just playing" sign, with these stretches of the recording added. */
function withPlaying(rec: HandsFile, rest: Sign, spans: Span[]): Sign {
  const captures = spans.flatMap((s) => capture(rec, s)).filter((c) => c.frames.length > 15);
  const [first, ...others] = rest.variants;
  const samples = captures.flatMap((c) => c.features.filter((_, i) => i % 3 === 0));
  return { ...rest, variants: [{ ...first, samples: [...first.samples, ...samples], takes: [...(first.takes ?? []), ...captures.map(({ hand, frames }) => ({ hand, frames }))] }, ...others] };
}

export const totalHits = (r: Report) => r.signs.reduce((n, s) => n + s.hits, 0);
/** Signs that fired unasked, or fired instead of or on top of the one asked for. */
export const totalFalse = (r: Report) => r.falseTriggers.length + r.signs.reduce((n, s) => n + Object.values(s.mistakenFor).reduce((a, b) => a + b, 0), 0);

/** Caught this often, and never set off by playing, a sign is ready for a gig (motion-signs-plan.md, phase 1). */
export const GOOD_SHARE = 0.9;
export const isGood = (s: SignResult) => s.asked > 0 && s.hits / s.asked >= GOOD_SHARE;

/** The report in plain words, one line each. */
export function describeReport(r: Report): string[] {
  const list = (o: Record<string, number>) => Object.entries(o).map(([name, n]) => `${name} ×${n}`).join(", ");
  const inPlaying = r.falseTriggers.filter((f) => f.during === "playing");
  const between = r.falseTriggers.length - inPlaying.length;
  const names = inPlaying.reduce<Record<string, number>>((o, f) => ({ ...o, [f.name]: (o[f.name] ?? 0) + 1 }), {});
  return [
    ...r.signs.map((s) => {
      const extra = [
        Object.keys(s.mistakenFor).length && `also fired: ${list(s.mistakenFor)}`,
        s.handLost > 0.05 && `hand out of view ${Math.round(s.handLost * 100)}% of the time`,
        s.learnedFrom && `learned from ${s.learnedFrom} others`,
      ].filter(Boolean);
      return `${s.name}: caught ${s.hits} of ${s.asked}, missed ${s.asked - s.hits}${extra.length ? ` (${extra.join("; ")})` : ""}`;
    }),
    r.playingSeconds ? `While playing for ${Math.round(r.playingSeconds)} seconds: ${inPlaying.length ? `${inPlaying.length} false triggers (${list(names)})` : "no false triggers"}` : "No playing was recorded, so false triggers while playing are unknown.",
    ...(between ? [`Between signs: ${between} false trigger${between === 1 ? "" : "s"}`] : []),
    `Camera: ${Math.round(r.fps)} pictures a second`,
  ];
}

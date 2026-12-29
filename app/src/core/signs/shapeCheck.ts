// The plain answer for a sign that holds still: Strong, Weak, or Clashes with another one.
// Each recorded sample is taken out in turn and matched the way the app will match it live.
import { dist, type SignClassifier } from "./classifier";
import { REST_ID, type Feature, type Sign } from "./types";
import type { MovementCheck } from "./motion/checks";

export interface Verdict {
  word: "Strong" | "Weak" | "Clashes";
  /** What it clashes with. */
  other: { id: string; name: string } | null;
  /** What to tell the player, most important first. */
  advice: string[];
}

export const verdictTitle = ({ word, other }: Verdict) => (other ? `Clashes with ${other.name}` : word);

/** Samples tried, at most. */
const TRIED = 60;
/** Frames recorded this close together are nearly copies, so they don't vouch for each other. */
const NEIGHBOURS = 5;
/** Fewer samples than the whole guided recording gives: only the first step was done. */
const FEW = 40;
/** A sign shown again is never as close to its recording as the recording is to itself: expect at least this distance. */
const LIVE_DISTANCE = 0.09;
const CLASH_SHARE = 0.2;
const RECOGNIZED_SHARE = 0.8;

/** Mean distance to the three nearest samples, as the classifier scores a sign. */
function score(x: Feature, samples: Feature[], skip: (i: number) => boolean = () => false): number {
  const near = [Infinity, Infinity, Infinity];
  samples.forEach((s, i) => {
    if (s.length !== x.length || skip(i)) return;
    const d = dist(x, s);
    if (d >= near[2]) return;
    near[2] = d;
    near.sort((a, b) => a - b);
  });
  const found = near.filter(Number.isFinite);
  return found.length ? found.reduce((a, b) => a + b, 0) / found.length : Infinity;
}

const samplesOf = (s: Sign) => s.variants.flatMap((v) => v.samples);
const some = (samples: Feature[]) => samples.filter((_, i) => i % Math.ceil(samples.length / TRIED) === 0);
const share = <T>(list: T[], test: (x: T) => boolean) => (list.length ? list.filter(test).length / list.length : 0);

export const clashAdvice = (other: Pick<Sign, "id" | "name">) =>
  other.id === REST_ID
    ? "It looks like your hands when you're just playing, so it could go off by itself or be missed. Try a more open shape."
    : `It looks a lot like “${other.name}”. Fold or spread different fingers, so the two look nothing alike.`;

/** Null when this variant has no held shape recorded. */
export function checkShape(sign: Sign, variantId: string, signs: Sign[], classifier: SignClassifier): Verdict | null {
  const variant = sign.variants.find((v) => v.id === variantId);
  if (!variant?.samples.length) return null;
  const mine = samplesOf(sign);
  const from = mine.indexOf(variant.samples[0]);
  const step = Math.ceil(variant.samples.length / TRIED);
  const tried = variant.samples
    .map((x, i) => ({ x, i }))
    .filter(({ i }) => i % step === 0)
    .map(({ x, i }) => ({ x, own: score(x, mine, (j) => j >= from && Math.abs(j - from - i) <= NEIGHBOURS && j < from + variant.samples.length) }));

  // Would this sign be taken for the other one, or the other one for this?
  let worst: { sign: Sign; share: number } | null = null;
  for (const other of signs) {
    const theirs = samplesOf(other);
    if (other.id === sign.id || !theirs.length) continue;
    const lost = share(tried, ({ x, own }) => Math.max(own, LIVE_DISTANCE) > score(x, theirs) * classifier.margin);
    // Ordinary playing has all sorts of shapes: only what it does to the sign matters.
    const taken = other.id === REST_ID ? 0 : share(some(theirs), (x) => score(x, variant.samples) < Math.max(score(x, theirs), LIVE_DISTANCE));
    const s = Math.max(lost, taken);
    if (s >= CLASH_SHARE && (!worst || s > worst.share)) worst = { sign: other, share: s };
  }
  if (worst) {
    const { id, name } = worst.sign;
    return { word: "Clashes", other: { id, name }, advice: [clashAdvice({ id, name })] };
  }

  const limit = (classifier.limits().get(sign) ?? 0.35) / classifier.strictness;
  if (variant.samples.length < FEW) return { word: "Weak", other: null, advice: ["Only a few seconds were recorded. Record more, tilting and moving it a little."] };
  if (share(tried, ({ own }) => own <= limit) < RECOGNIZED_SHARE) return { word: "Weak", other: null, advice: ["It came out different each time. Record more, holding the same shape."] };
  return { word: "Strong", other: null, advice: ["Easy to recognize, and nothing else looks like it."] };
}

/** The same three words for a sign that moves. */
export function movementVerdict(check: MovementCheck, rest: Pick<Sign, "id" | "name">): Verdict {
  const other = check.startsLike ?? check.lookalike ?? (check.drummingHits ? rest : null);
  return { word: other ? "Clashes" : check.ok ? "Strong" : "Weak", other: other && { id: other.id, name: other.name }, advice: check.advice };
}

// How easily signs fire, in the numbers shown on screen, and the two "Fix a problem" buttons.
import type { Settings } from "../settings";

/** "Signs fire", in %: low = strict (close to the recording), high = relaxed. */
export const SENSITIVITY = { min: 50, max: 160, step: 5 } as const;
const between = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** The recognizer's strictness (higher = harder) as the % on screen (higher = easier), and back. */
export const toSensitivity = (strict: number) => between(Math.round(100 / strict), SENSITIVITY.min, SENSITIVITY.max);
export const toStrict = (sensitivity: number) => 100 / between(sensitivity, SENSITIVITY.min, SENSITIVITY.max);

export type SignTuning = Pick<Settings, "strict" | "dwell">;
export type SignProblem = "fires while drumming" | "gets missed";

/** What a "Fix a problem" button did: shown under the buttons, with Undo. */
export interface SignFix {
  text: string;
  /** The values it left behind; once they change some other way, this no longer applies. */
  now: SignTuning;
  /** Values to go back to, newest last. */
  undo: SignTuning[];
}

const STEP = { sensitivity: 10, hold: 50 };
/** How far the buttons go: a hold outside this is possible, but only by typing it. */
const HOLD = { min: 100, max: 500 };

const pick = ({ strict, dwell }: SignTuning): SignTuning => ({ strict, dwell });

/** The fix to show: none once the values were changed some other way. */
export const shownFix = (fix: SignFix | null, s: SignTuning) => (fix && fix.now.strict === s.strict && fix.now.dwell === s.dwell ? fix : null);

/** One modest step against a problem. */
export function fixSigns(problem: SignProblem, s: SignTuning, last: SignFix | null, restName = "Just playing"): SignFix {
  const stricter = problem === "fires while drumming";
  const before = toSensitivity(s.strict);
  const sensitivity = toSensitivity(toStrict(before + (stricter ? -STEP.sensitivity : STEP.sensitivity)));
  // Never move the hold the wrong way when it was already typed past the buttons' range.
  const dwell = stricter ? Math.max(s.dwell, Math.min(HOLD.max, s.dwell + STEP.hold)) : Math.min(s.dwell, Math.max(HOLD.min, s.dwell - STEP.hold));
  const changes = [
    sensitivity !== before && `a ${stricter ? "closer" : "looser"} match (${before}% → ${sensitivity}%)`,
    dwell !== s.dwell && `a ${stricter ? "longer" : "shorter"} hold (${s.dwell} → ${dwell} ms)`,
  ].filter(Boolean);
  const undo = shownFix(last, s)?.undo ?? [];
  if (!changes.length) {
    const text = stricter
      ? `This is as strict as it goes. Record “${restName}” again in Train, with your normal drumming, so those hand shapes are known.`
      : "This is as relaxed as it goes. Open the sign in Train and record it again, the way you make it while playing.";
    return { text, now: pick(s), undo };
  }
  const now = { strict: sensitivity === before ? s.strict : toStrict(sensitivity), dwell };
  return { text: `Signs now ${stricter ? "need" : "accept"} ${changes.join(" and ")}.`, now, undo: [...undo, pick(s)] };
}

/** Back one step. */
export function undoFix(fix: SignFix): SignFix {
  const now = fix.undo.at(-1) ?? fix.now;
  return { text: `Put back: ${toSensitivity(now.strict)}%, hold ${now.dwell} ms.`, now, undo: fix.undo.slice(0, -1) };
}

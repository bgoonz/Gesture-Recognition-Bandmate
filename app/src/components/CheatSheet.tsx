import { describeIntent } from "../core/intents/intents";
import { ONE_HAND, REST_ID, sampleCount, type Feature } from "../core/signs/types";
import { useActiveVocabulary, useAppStore } from "../state/store";
import { HandSkeleton } from "./HandSkeleton";

/** Each hand of a sample. The picture is mirrored, so the second one is on the left. */
const handsIn = (f: Feature) => (f.length > ONE_HAND ? [f.slice(ONE_HAND, 2 * ONE_HAND), f.slice(0, ONE_HAND)] : [f]);

/** Every taught shape as a hand drawing, so the performer can glance at the vocabulary. */
export function CheatSheet() {
  const vocab = useActiveVocabulary();
  const fired = useAppStore((s) => s.hud.fired);
  const signs = vocab.signs.filter((s) => s.id !== REST_ID && sampleCount(s) > 0);
  if (!signs.length) return null;
  return (
    <details className="cheat">
      <summary>Cheat sheet: {vocab.name}</summary>
      <div className="items">
        {signs.flatMap((s) =>
          s.variants
            .filter((v) => v.samples.length)
            .map((v) => (
              <div key={v.id} className={`item${fired === s.id ? " hot" : ""}`}>
                {handsIn(v.samples[Math.floor(v.samples.length / 6)]).map((f, i) => <HandSkeleton key={i} feature={f} />)}
                <b>{s.name}</b>
                <span>{describeIntent(s.intent)}</span>
              </div>
            )),
        )}
      </div>
    </details>
  );
}

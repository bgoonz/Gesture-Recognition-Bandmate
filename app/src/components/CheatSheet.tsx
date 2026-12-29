import { useBandmate } from "../bandmate/context";
import { shortAction, signsByKind } from "../core/signs/kinds";
import { describeChange, modifiersFor } from "../core/signs/modifiers";
import { ONE_HAND, type Feature, type Sign, type Variant } from "../core/signs/types";
import { useActiveVocabulary, useAppStore } from "../state/store";
import { HandSkeleton } from "./HandSkeleton";

/** Each hand of a sample. The picture is mirrored, so the second one is on the left. */
const handsIn = (f: Feature) => (f.length > ONE_HAND ? [f.slice(ONE_HAND, 2 * ONE_HAND), f.slice(0, ONE_HAND)] : [f]);

/** Every taught sign once, under what it does, so the performer can glance at it or tape it to a stand. */
export function CheatSheet() {
  const bandmate = useBandmate();
  const vocab = useActiveVocabulary();
  const inTrain = useAppStore((s) => s.mode === "train");
  const { tonic, mode } = useAppStore((s) => s.settings);
  const groups = signsByKind(vocab.signs);
  if (!groups.length) return null;
  return (
    <details className="cheat">
      <summary>Cheat sheet: {vocab.name}</summary>
      <div className="sheet">
        <div className="row">
          <span className="hint">Chords shown in {tonic} {mode}</span>
          {inTrain && <button className="small" title="Stops the music, then opens the print window" onClick={() => bandmate.printCheatSheet()}>Print large</button>}
        </div>
        {groups.map((g) => (
          <section key={g.heading} aria-label={g.heading}>
            <h3>{g.heading}</h3>
            <div className="items">{g.signs.map((s) => <Card key={s.id} sign={s} />)}</div>
          </section>
        ))}
      </div>
    </details>
  );
}

function Card({ sign }: { sign: Sign }) {
  const signs = useActiveVocabulary().signs;
  const settings = useAppStore((s) => s.settings);
  const fired = useAppStore((s) => s.hud.fired === sign.id);
  const ways = sign.variants.filter((v) => v.samples.length || v.takes?.length);
  const modifiers = modifiersFor(signs, sign).filter((m) => m.takes.length);
  return (
    <div className={`item${fired ? " hot" : ""}`}>
      <div className="ways">{ways.map((v, i) => <Way key={v.id} variant={v} or={i > 0} />)}</div>
      <b>{sign.name}</b>
      <span>{shortAction(sign.intent, settings)}</span>
      {modifiers.map((m) => <span key={m.id} className="hint">+ move: {describeChange(m.change)}</span>)}
    </div>
  );
}

function Way({ variant: { samples }, or }: { variant: Variant; or: boolean }) {
  return (
    <>
      {or && <i>or</i>}
      {samples.length ? handsIn(samples[Math.floor(samples.length / 6)]).map((f, i) => <HandSkeleton key={i} feature={f} />) : <span className="moves">a move</span>}
    </>
  );
}

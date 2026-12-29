// One sign: its name, what it plays, its recordings, and what can be added to it.
import { useMemo, useState } from "react";
import { useBandmate } from "../bandmate/context";
import { kindOf } from "../core/signs/modifiers";
import { isBuiltIn, isMovement, REST_ID, usesBothHands, type Sign, type Variant } from "../core/signs/types";
import { useActiveVocabulary, useAppStore } from "../state/store";
import { ActionPicker } from "./ActionPicker";
import { Modifiers } from "./Modifiers";
import { VerdictWord } from "./SignCheckCard";
import { SignNameField } from "./SignName";

const isRecorded = (v: Variant) => v.samples.length > 0 || !!v.takes?.length;

export function SignEditor({ sign }: { sign: Sign }) {
  const bandmate = useBandmate();
  const isRest = sign.id === REST_ID;
  const builtIn = isBuiltIn(sign.id);
  const [main, ...extra] = sign.variants;
  return (
    <div className="editor">
      <div className="row">
        <label>Name</label>
        <SignNameField key={sign.id} sign={sign} />
      </div>
      {!builtIn && <ActionPicker intent={sign.intent} onPick={(intent) => bandmate.updateSign(sign.id, { intent })} />}
      <div className="variants">
        <Way sign={sign} variant={main} name={isRest ? "Normal playing" : "Recording"} />
        {isRest && extra.map((v) => <Way key={v.id} sign={sign} variant={v} name="Normal playing" extra />)}
      </div>
      {!isRest && <MoreWays sign={sign} extra={extra} />}
      {!isRest && <Modifiers sign={sign} />}
      {!isRest && (
        <div className="row">
          <button
            onClick={() => bandmate.addModifier(sign.id)}
            disabled={!kindOf(sign.intent)}
            title={kindOf(sign.intent) ? "A move that starts from this sign and changes what it does" : sign.intent.type === "NONE" ? "Choose what the sign plays first" : "What this sign does can't be changed by a move"}
          >
            + Add modifier
          </button>
          <span className="spacer" />
          {!builtIn && <button className="danger" onClick={() => bandmate.deleteSign(sign.id)}>Delete sign</button>}
        </div>
      )}
    </div>
  );
}

/** Synonyms: other shapes or moves that do the same. Folded away, because most signs need only one. */
function MoreWays({ sign, extra }: { sign: Sign; extra: Variant[] }) {
  const bandmate = useBandmate();
  const recording = useAppStore((s) => !!s.recording);
  const [open, setOpen] = useState(false);
  return (
    <details className="more-ways" open={open || extra.some((v) => !isRecorded(v))} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>More ways to make this sign{extra.length ? ` (${extra.length})` : ""}</summary>
      <div className="variants">
        {extra.map((v, i) => <Way key={v.id} sign={sign} variant={v} name={`Way ${i + 2}`} extra />)}
        <div>
          <button className="small" disabled={recording} onClick={() => bandmate.addSynonym(sign.id)}>+ Record another way</button>{" "}
          <span className="hint">Another shape or move that does the same.</span>
        </div>
      </div>
    </details>
  );
}

/** One recorded way to make the sign. */
function Way({ sign, variant: v, name, extra = false }: { sign: Sign; variant: Variant; name: string; extra?: boolean }) {
  const bandmate = useBandmate();
  const recording = useAppStore((s) => !!s.recording);
  const bothHands = useAppStore((s) => s.settings.bothHands);
  const isRest = sign.id === REST_ID;
  return (
    <div className="variant">
      <span className="vname">{name}</span>
      <span className="kbd">{summary(v, isRest)}</span>
      {!isRest && !bothHands && usesBothHands(v) && <span className="hint">Turn on “Use both hands for signs” in Settings to use this.</span>}
      <span className="spacer" />
      <button className="rec small" disabled={recording} onClick={() => bandmate.startRecording(sign.id, v.id)}>{isRecorded(v) ? "● Record more" : "● Record"}</button>
      {extra
        ? <button className="small" disabled={recording} onClick={() => bandmate.removeVariant(sign.id, v.id)}>Remove</button>
        : isRecorded(v) && <button className="small" disabled={recording} onClick={() => bandmate.clearVariant(sign.id, v.id)}>Clear</button>}
      {!isRest && isRecorded(v) && <VariantCheck sign={sign} variant={v} />}
    </div>
  );
}

function summary(v: Variant, isRest: boolean): string {
  if (!isRecorded(v)) return "not recorded yet";
  const takes = v.takes?.length ?? 0;
  if (isRest) return `recorded${takes ? ` · ${Math.round(playingSeconds(v))} s of playing` : ""}`;
  return `${isMovement(v) ? `moves · done ${takes} time${takes === 1 ? "" : "s"}` : "holds still"}${usesBothHands(v) ? " · both hands" : ""}`;
}

const playingSeconds = (v: Variant) => (v.takes ?? []).reduce((s, t) => s + (t.frames.length > 1 ? t.frames[t.frames.length - 1].t - t.frames[0].t : 0), 0) / 1000;

/** The plain answer for one way of making a sign: Strong, Weak or Clashes, and what to change. */
function VariantCheck({ sign, variant }: { sign: Sign; variant: Variant }) {
  const bandmate = useBandmate();
  const vocab = useActiveVocabulary(); // re-check when anything in the vocabulary changes
  const verdict = useMemo(() => (vocab.signs.length ? bandmate.training.verdict(sign, variant.id) : null), [bandmate, sign, variant.id, vocab]);
  if (!verdict) return null;
  return (
    <ul className={`check ${verdict.word === "Strong" ? "ok" : "warn"}`}>
      <li><VerdictWord verdict={verdict} /></li>
      {verdict.advice.map((a) => <li key={a}>{a}</li>)}
    </ul>
  );
}

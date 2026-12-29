import { useMemo, useRef } from "react";
import { useBandmate } from "../bandmate/context";
import { describeIntent } from "../core/intents/intents";
import { canShare, kindOf } from "../core/signs/modifiers";
import { isBuiltIn, isMovement, REST_ID, sampleCount, STOP_ID, usesBothHands, type Sign, type Variant } from "../core/signs/types";
import { useActiveVocabulary, useAppStore } from "../state/store";
import { ActionMenus } from "./ActionMenus";
import { SignNameCell, SignNameField } from "./SignName";
import { Modifiers } from "./Modifiers";
import { SignSets } from "./SignSets";
import { VerdictWord } from "./SignCheckCard";

export function TrainPanel() {
  const bandmate = useBandmate();
  const vocab = useActiveVocabulary();
  const selectedId = useAppStore((s) => s.selectedSignId);
  const candidate = useAppStore((s) => s.hud.candidate);
  const hasInstrument = useAppStore((s) => s.settings.instrument !== "none");
  const fileRef = useRef<HTMLInputElement>(null);
  const selected = vocab.signs.find((s) => s.id === selectedId) ?? null;
  const userSigns = vocab.signs.filter((s) => !isBuiltIn(s.id));

  const remove = (s: Sign) => {
    if (isBuiltIn(s.id)) {
      if (sampleCount(s) && confirm(`Clear the ${sampleCount(s)} "${s.name}" samples?`)) bandmate.deleteSign(s.id);
    } else if (confirm(deleteQuestion(s))) bandmate.deleteSign(s.id);
  };

  return (
    <div className="card">
      <div className="row">
        <h2 style={{ margin: 0 }}>Train: teach hand signs</h2>
      </div>
      <SignSets />
      <ol className="steps">
        <li><b>{vocab.signs[0].name}</b> (first row): record 30 seconds of {hasInstrument ? "normal playing and resting" : "moving your hands normally"}, so those hand shapes never trigger anything.</li>
        <li><b>{vocab.signs[1].name}</b> (second row): pick a hand shape for "stop". It pauses everything that's playing; make it again to carry on.</li>
        <li><b>+ New sign</b>: name it, choose what it plays, press <b>Record</b> and follow the prompts on the video. Click a name in the list to change it. A sign can hold still or move (a flick, a circle, opening your hand): just do it, and the app works out which.</li>
        <li><b>+ Add synonym</b>: another way to make the same sign.</li>
        <li><b>+ Add modifier</b>: a move that starts from a sign and changes what it does, such as making a chord minor, or bringing the band back in four bars after a stop.</li>
      </ol>
      <div className="row">
        <button className="primary" onClick={() => bandmate.newSign()}>+ New sign</button>
        <span>
          <button onClick={() => bandmate.exportVocabulary()} title="Save this sign set to a file">Save to file</button>{" "}
          <button onClick={() => fileRef.current?.click()} title="Load a sign set file (added as a new set)">Load file</button>{" "}
          <button
            className="danger"
            disabled={!userSigns.length && !sampleCount(vocab.signs[0])}
            onClick={() => confirm(`Delete every sign in "${vocab.name}"? This can't be undone (Save to file first to keep a copy).`) && bandmate.clearAllSigns()}
          >
            Clear all
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void bandmate.importVocabulary(f);
              e.target.value = "";
            }}
          />
        </span>
      </div>
      <table>
        <thead><tr><th>Sign</th><th>Plays</th><th>Recorded</th><th /></tr></thead>
        <tbody id="signList">
          {vocab.signs.map((s) => {
            const isRest = s.id === REST_ID;
            const builtIn = isBuiltIn(s.id);
            const n = sampleCount(s);
            const shapes = s.variants.filter((v) => v.samples.length || v.takes?.length).length;
            const modifiers = s.modifiers?.length ?? 0;
            const cls = [s.id === selectedId && "sel", isRest && "rest", s.id === candidate && s.id !== selectedId && "cand"].filter(Boolean).join(" ");
            return (
              <tr key={s.id} data-id={s.id} className={cls} onClick={() => bandmate.selectSign(s.id)}>
                <td><SignNameCell sign={s} /></td>
                <td>{isRest ? "never triggers" : s.id === STOP_ID ? "pauses everything" : describeIntent(s.intent)}</td>
                <td className="kbd">
                  {n ? (isRest ? "✓" : [`${shapes} way${shapes === 1 ? "" : "s"}`, modifiers && `${modifiers} modifier${modifiers === 1 ? "" : "s"}`].filter(Boolean).join(" · ")) : <span style={{ color: `var(--${builtIn ? "warn" : "bad"})` }}>{isRest ? "record first!" : "record!"}</span>}
                </td>
                <td className="actions" onClick={(e) => e.stopPropagation()}>
                  {!isRest && <button className="small" title="Teach another way to make this sign" onClick={() => bandmate.addSynonym(s.id)}>+ synonym</button>}
                  <button
                    className="small icon"
                    title={builtIn ? `Clear the "${s.name}" samples` : `Delete "${s.name}"`}
                    aria-label={builtIn ? `Clear ${s.name}` : `Delete ${s.name}`}
                    disabled={builtIn && !n}
                    onClick={() => remove(s)}
                  >
                    🗑
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {selected && <SignEditor sign={selected} />}
      <p className="status">Signs save in this browser automatically. While training, the label on the video shows what it recognizes, so you can test a sign before playing.</p>
    </div>
  );
}

function deleteQuestion(s: Sign): string {
  const shared = s.modifiers?.some((m) => m.shared && canShare(m.change));
  return `Delete the sign "${s.name}"${sampleCount(s) ? " and its recordings" : ""}?${shared ? " Its modifiers also work on your other signs, and will stop working there." : ""}`;
}

function SignEditor({ sign }: { sign: Sign }) {
  const bandmate = useBandmate();
  const recording = useAppStore((s) => !!s.recording);
  const bothHands = useAppStore((s) => s.settings.bothHands);
  const isRest = sign.id === REST_ID;
  const builtIn = isBuiltIn(sign.id);
  const shapeName = (i: number) => (isRest ? "Normal playing" : (i === 0 ? "Main" : `Synonym ${i}`));
  return (
    <div className="editor">
      <div className="row">
        <label>Name</label>
        <SignNameField key={sign.id} sign={sign} />
      </div>
      {!builtIn && (
        <ActionMenus intent={sign.intent} onPick={(intent) => bandmate.updateSign(sign.id, { intent })} />
      )}
      <div className="variants">
        {sign.variants.map((v, i) => (
          <div className="variant" key={v.id}>
            <span className="vname">{shapeName(i)}</span>
            <span className="kbd">{isMovement(v) ? `moves · done ${v.takes!.length} time${v.takes!.length === 1 ? "" : "s"}` : v.samples.length ? isRest ? "recorded" : "holds still" : "not recorded yet"}{isRest && v.takes?.length ? ` · ${Math.round(playingSeconds(v))} s of playing` : ""}{!isRest && usesBothHands(v) ? " · both hands" : ""}</span>
            {!isRest && !bothHands && usesBothHands(v) && <span className="hint">Turn on “Use both hands for signs” in Settings to use this.</span>}
            <span className="spacer" />
            <button className="rec small" disabled={recording} onClick={() => bandmate.startRecording(sign.id, v.id)}>
              {v.samples.length || v.takes?.length ? "● Record more" : "● Record"}
            </button>
            {(v.samples.length > 0 || !!v.takes?.length) && (
              <button className="small" onClick={() => confirm(`Clear what was recorded for ${shapeName(i)}?`) && bandmate.clearVariant(sign.id, v.id)}>Clear</button>
            )}
            {sign.variants.length > 1 && (
              <button className="small" title="Remove this way of making the sign" onClick={() => (!(v.samples.length || v.takes?.length) || confirm(`Remove ${shapeName(i)} of "${sign.name}"?`)) && bandmate.removeVariant(sign.id, v.id)}>✕</button>
            )}
            {!isRest && !!(v.samples.length || v.takes?.length) && <VariantCheck sign={sign} variant={v} />}
          </div>
        ))}
      </div>
      {!isRest && <Modifiers sign={sign} />}
      {!isRest && (
        <div className="row">
          <button onClick={() => bandmate.addSynonym(sign.id)} title="Another way to make this sign">+ Add synonym</button>
          <button onClick={() => bandmate.addModifier(sign.id)} disabled={!kindOf(sign.intent)} title={kindOf(sign.intent) ? "A move that starts from this sign and changes what it does" : "Choose what the sign plays first"}>+ Add modifier</button>
          {!builtIn && <button className="danger" onClick={() => confirm(deleteQuestion(sign)) && bandmate.deleteSign(sign.id)}>Delete sign</button>}
        </div>
      )}
    </div>
  );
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

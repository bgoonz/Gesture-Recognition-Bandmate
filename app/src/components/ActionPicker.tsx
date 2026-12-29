// What a sign plays, in two steps: the kind of thing first, then only that kind's choices.
import { useState } from "react";
import { CHOICE_MENUS, describeIntent, isChord, sameIntent, type ChoiceGroup, type ChoiceMenu, type Intent } from "../core/intents/intents";
import { diatonicChord, ROMAN, TONICS, type Mode } from "../core/music/theory";
import { ACTION_KINDS, actionKind } from "../core/signs/kinds";
import { useAppStore } from "../state/store";
import { ChordEditor } from "./ChordEditor";

/** Looking at another kind changes nothing: the sign keeps what it plays until a choice is picked. */
export function ActionPicker({ intent, onPick }: { intent: Intent; onPick: (intent: Intent) => void }) {
  // The kind being looked at, until what the sign plays changes (here, or by Kazoo).
  const [looking, setLooking] = useState<{ kind: ChoiceMenu; at: Intent } | null>(null);
  const current = actionKind(intent);
  const kind = looking?.at === intent ? looking.kind : current;
  return (
    <div className="action-picker">
      <div className="step-label"><b>1</b> What kind of thing does it do?</div>
      <div className="choices" role="group" aria-label="Kind of action">
        {ACTION_KINDS.map(({ id, label }) => (
          <button key={id} aria-pressed={kind === id} onClick={() => setLooking({ kind: id, at: intent })}>{label}</button>
        ))}
      </div>
      {kind && (
        <>
          <div className="step-label"><b>2</b> Which one?</div>
          {kind === "chord" ? <ChordPicker intent={intent} onPick={onPick} /> : <Choices kind={kind} intent={intent} onPick={onPick} />}
        </>
      )}
      {kind === "chord" && <ChordEditor intent={intent} onPick={onPick} />}
      <div className="hint" role="status">
        {intent.type === "NONE" ? "Plays nothing yet." : `${kind === current ? "Plays" : "Still plays"}: ${describeIntent(intent)}${kind === current ? "" : ". Pick one above to change it."}`}
      </div>
    </div>
  );
}

function Choices({ kind, intent, onPick }: { kind: Exclude<ChoiceMenu, "chord">; intent: Intent; onPick: (intent: Intent) => void }) {
  const sections = useAppStore((s) => s.sections);
  const saved: ChoiceGroup[] = kind === "scene" && sections.length ? [{ label: "Sections you saved with Kazoo", choices: sections.map(({ name }) => ({ label: name, intent: { type: "PLAY_SECTION", name } })) }] : [];
  return (
    <>
      {[...saved, ...CHOICE_MENUS[kind]].map((g) => (
        <div key={g.label}>
          <div className="hint">{g.label}</div>
          <div className="choices" role="group" aria-label={g.label}>
            {g.choices.map((c) => <button key={c.label} aria-pressed={sameIntent(c.intent, intent)} onClick={() => onPick(c.intent)}>{c.label}</button>)}
          </div>
        </div>
      ))}
      {kind === "scene" && !sections.length && <div className="hint">To jump to a section you played here, say “Kazoo, save this as the verse” while it plays. It then shows up in this list.</div>}
    </>
  );
}

/**
 * Chord. With "Diatonic chords" ticked: one menu of the key's own chords (I to VII), each with the
 * quality the key gives it. Unticked: the note, with its quality (major / minor) beside it.
 */
function ChordPicker({ intent, onPick }: { intent: Intent; onPick: (intent: Intent) => void }) {
  const { tonic, mode, sevenths } = useAppStore((s) => s.settings);
  const [quality, setQuality] = useState<Mode>("major");
  const [diatonicPref, setDiatonic] = useState<boolean | null>(null);
  // A sign that already has a chord opens with the box matching it.
  const diatonic = diatonicPref ?? (intent.type === "SET_CHORD" ? true : intent.type === "PLAY_CHORD" ? false : true);
  const q = intent.type === "PLAY_CHORD" ? intent.quality : quality;
  const value = diatonic ? (intent.type === "SET_CHORD" ? String(intent.degree) : "") : intent.type === "PLAY_CHORD" ? String(intent.root) : "";
  const chosen = isChord(intent);
  const pick = (v: string) => {
    if (v === "") return;
    if (diatonic) onPick({ type: "SET_CHORD", degree: Number(v) });
    else onPick({ type: "PLAY_CHORD", root: Number(v), quality: q });
  };
  const pickQuality = (m: Mode) => {
    setQuality(m);
    if (intent.type === "PLAY_CHORD") onPick({ ...intent, quality: m });
  };
  return (
    <div className={`chord-pair${chosen ? " chosen" : ""}${diatonic ? " diatonic" : ""}`}>
      <label className="diatonic-box">
        <input type="checkbox" checked={diatonic} onChange={(e) => setDiatonic(e.target.checked)} /> Diatonic chords
        <span className="hint">{diatonic ? `chords of ${tonic} ${mode}, quality set by the key` : "pick the note and its quality"}</span>
      </label>
      <label>
        <span>Chord</span>
        <select aria-label="Chord" value={value} onChange={(e) => pick(e.target.value)}>
          <option value="">{chosen && value === "" ? `— (now ${describeIntent(intent).replace(/^chord /, "")})` : "—"}</option>
          {diatonic
            ? ROMAN.map((r, i) => <option key={r} value={i}>{`${diatonicChord(tonic, mode, i, { sevenths }).numeral} (${diatonicChord(tonic, mode, i, { sevenths }).name})`}</option>)
            : TONICS.map((t, pc) => <option key={t} value={pc}>{t}</option>)}
        </select>
      </label>
      {!diatonic && (
        <label>
          <span>Quality</span>
          <select aria-label="Quality" value={q} onChange={(e) => pickQuality(e.target.value as Mode)}>
            <option value="major">Major</option>
            <option value="minor">Minor</option>
          </select>
        </label>
      )}
    </div>
  );
}

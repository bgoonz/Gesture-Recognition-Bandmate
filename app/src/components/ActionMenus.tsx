// What a sign (or a modifier) plays, picked from menus.
import { useState } from "react";
import { CHOICE_MENUS, describeIntent, INTENT_CHOICES, intentIndex, isChord, menuOf, type ChoiceMenu, type Intent } from "../core/intents/intents";
import { diatonicChord, ROMAN, TONICS, type Mode } from "../core/music/theory";
import { useAppStore } from "../state/store";
import { ChordEditor } from "./ChordEditor";

const MENU_LABELS: Record<ChoiceMenu, string> = { chord: "Chord", tone: "Tone", loop: "Chord loop", rhythm: "Rhythm", stop: "Stop", scene: "Scene" };

/** What a sign plays, picked from one of six menus (Chord, Tone, Chord loop, Rhythm, Stop, Scene); one at a time. */
export function ActionMenus({ intent, onPick }: { intent: Intent; onPick: (intent: Intent) => void }) {
  const current = menuOf(intent);
  const index = intentIndex(intent);
  return (
    <div className="action-menus">
      <label className="plays">Plays <span className="hint">pick one: choosing in one menu clears the others</span></label>
      <div className="menu-grid">
        <ChordPicker intent={intent} onPick={onPick} />
        {(Object.keys(CHOICE_MENUS) as ChoiceMenu[]).filter((m) => m !== "chord").map((menu) => (
          <label key={menu} className={current === menu ? "chosen" : ""}>
            <span>{MENU_LABELS[menu]}</span>
            <select
              aria-label={MENU_LABELS[menu]}
              value={current === menu ? index : -1}
              onChange={(e) => Number(e.target.value) >= 0 && onPick(INTENT_CHOICES[Number(e.target.value)].intent)}
            >
              <option value={-1}>—</option>
              {CHOICE_MENUS[menu].map((g) => (
                <optgroup key={g.label} label={g.label}>
                  {g.choices.map((c) => <option key={c.label} value={INTENT_CHOICES.indexOf(c)}>{c.label}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
        ))}
      </div>
      <ChordEditor intent={intent} onPick={onPick} />
      {current === null && intent.type !== "PLAY_NOTES" && intent.type !== "NONE" && <div className="hint">Now plays: {describeIntent(intent)}</div>}
    </div>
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

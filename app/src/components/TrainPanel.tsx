import { useMemo, useRef, useState } from "react";
import { useBandmate } from "../bandmate/context";
import { CHOICE_MENUS, describeIntent, INTENT_CHOICES, intentIndex, menuOf, type ChoiceMenu, type Intent } from "../core/intents/intents";
import { isBuiltIn, isMovement, REST_ID, sampleCount, STOP_ID, type Sign, type Variant } from "../core/signs/types";
import { diatonicChord, ROMAN, TONICS, type Mode } from "../core/music/theory";
import { useActiveVocabulary, useAppStore } from "../state/store";

export function TrainPanel() {
  const bandmate = useBandmate();
  const vocab = useActiveVocabulary();
  const library = useAppStore((s) => s.library);
  const selectedId = useAppStore((s) => s.selectedSignId);
  const candidate = useAppStore((s) => s.hud.candidate);
  const fileRef = useRef<HTMLInputElement>(null);
  const selected = vocab.signs.find((s) => s.id === selectedId) ?? null;
  const userSigns = vocab.signs.filter((s) => !isBuiltIn(s.id));

  const remove = (s: Sign) => {
    if (isBuiltIn(s.id)) {
      if (sampleCount(s) && confirm(`Clear the ${sampleCount(s)} "${s.name}" samples?`)) bandmate.deleteSign(s.id);
    } else if (confirm(`Delete the sign "${s.name}"${sampleCount(s) ? " and its recordings" : ""}?`)) bandmate.deleteSign(s.id);
  };

  return (
    <div className="card">
      <div className="row">
        <h2 style={{ margin: 0 }}>Train: teach hand signs</h2>
        <label title="Manage vocabularies in Settings">
          Vocabulary
          <select value={vocab.id} onChange={(e) => bandmate.useVocabulary(e.target.value)}>
            {library.vocabularies.map((v) => (
              <option key={v.id} value={v.id}>{v.name}{v.id === library.mainId ? " ★ Main" : ""}</option>
            ))}
          </select>
        </label>
      </div>
      <ol className="steps">
        <li><b>Just playing</b> (first row): record 30 seconds of normal drumming and resting, so those hand shapes never trigger anything.</li>
        <li><b>Stop</b> (second row): pick a hand shape for "stop". It pauses everything that's playing; make it again to carry on.</li>
        <li><b>+ New sign</b>: name it, choose what it plays, press <b>Record</b> and follow the prompts on the video.</li>
        <li><b>+ New movement</b>: the same, for a sign you make by moving your hand (a flick, a circle, opening your hand). You do it a few times, then a few times while drumming.</li>
        <li><b>+ synonym</b> teaches another hand shape that means the same thing.</li>
      </ol>
      <div className="row">
        <span>
          <button className="primary" onClick={() => bandmate.newSign()}>+ New sign</button>{" "}
          <button onClick={() => bandmate.newSign(true)} title="A sign you make by moving your hand">+ New movement</button>
        </span>
        <span>
          <button onClick={() => bandmate.exportVocabulary()} title="Save this vocabulary to a file">Save to file</button>{" "}
          <button onClick={() => fileRef.current?.click()} title="Load a vocabulary file (added as a new vocabulary)">Load file</button>{" "}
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
        <thead><tr><th>Sign</th><th>Plays</th><th>Shapes</th><th /></tr></thead>
        <tbody id="signList">
          {vocab.signs.map((s) => {
            const isRest = s.id === REST_ID;
            const builtIn = isBuiltIn(s.id);
            const n = sampleCount(s);
            const shapes = s.variants.filter((v) => v.samples.length || v.takes?.length).length;
            const takes = s.variants.reduce((k, v) => k + (isMovement(v) ? v.takes!.length : 0), 0);
            const held = s.variants.reduce((k, v) => k + v.samples.length, 0);
            const cls = [s.id === selectedId && "sel", isRest && "rest", s.id === candidate && s.id !== selectedId && "cand"].filter(Boolean).join(" ");
            return (
              <tr key={s.id} data-id={s.id} className={cls} onClick={() => bandmate.selectSign(s.id)}>
                <td>{s.name}</td>
                <td>{isRest ? "never triggers" : s.id === STOP_ID ? "pauses everything" : describeIntent(s.intent)}</td>
                <td className="kbd">
                  {n ? (isRest ? `${held} samples` : [`${shapes} way${shapes === 1 ? "" : "s"}`, held && `${held} samples`, takes && `${takes} takes`].filter(Boolean).join(" · ")) : <span style={{ color: `var(--${builtIn ? "warn" : "bad"})` }}>{isRest ? "record first!" : "record!"}</span>}
                </td>
                <td className="actions" onClick={(e) => e.stopPropagation()}>
                  {!isRest && <button className="small" title="Teach another hand shape that means the same thing" onClick={() => bandmate.addSynonym(s.id)}>+ synonym</button>}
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

function SignEditor({ sign }: { sign: Sign }) {
  const bandmate = useBandmate();
  const recording = useAppStore((s) => !!s.recording);
  const isRest = sign.id === REST_ID;
  const builtIn = isBuiltIn(sign.id);
  const shapeName = (i: number) => (isRest ? "Normal playing" : (i === 0 ? "Main" : `Synonym ${i}`) + (isMovement(sign.variants[i]) ? " (movement)" : " (shape)"));
  return (
    <div className="editor">
      <div className="row">
        <label>Name</label>
        <input type="text" value={sign.name} disabled={builtIn} onChange={(e) => bandmate.updateSign(sign.id, { name: e.target.value || "Unnamed" })} />
      </div>
      {!builtIn && (
        <ActionMenus intent={sign.intent} onPick={(intent) => bandmate.updateSign(sign.id, { intent })} />
      )}
      <div className="variants">
        {sign.variants.map((v, i) => (
          <div className="variant" key={v.id}>
            <span className="vname">{shapeName(i)}</span>
            <span className="kbd">{isMovement(v) ? `${v.takes!.length} takes` : `${v.samples.length} samples`}{isRest && v.takes?.length ? ` · ${Math.round(playingSeconds(v))} s of movement` : ""}</span>
            <span className="spacer" />
            <button className="rec small" disabled={recording} onClick={() => bandmate.startRecording(sign.id, v.id)}>
              {v.samples.length || v.takes?.length ? "● Record more" : "● Record"}
            </button>
            {(v.samples.length > 0 || !!v.takes?.length) && (
              <button className="small" onClick={() => confirm(`Clear what was recorded for ${shapeName(i)}?`) && bandmate.clearVariant(sign.id, v.id)}>Clear</button>
            )}
            {sign.variants.length > 1 && (
              <button className="small" title="Remove this shape" onClick={() => (!v.samples.length || confirm(`Remove ${shapeName(i)} of "${sign.name}"?`)) && bandmate.removeVariant(sign.id, v.id)}>✕</button>
            )}
            {isMovement(v) && !!v.takes!.length && <MovementCheck sign={sign} variant={v} />}
          </div>
        ))}
      </div>
      {!isRest && (
        <div className="row">
          <button onClick={() => bandmate.addSynonym(sign.id)}>+ Add synonym</button>
          <button onClick={() => bandmate.addSynonym(sign.id, true)} title="Another way to make this sign, by moving your hand">+ Add movement</button>
          <button className="danger" onClick={() => confirm(`Delete the sign "${sign.name}"?`) && bandmate.deleteSign(sign.id)}>Delete sign</button>
        </div>
      )}
    </div>
  );
}

const playingSeconds = (v: Variant) => (v.takes ?? []).reduce((s, t) => s + (t.frames.length > 1 ? t.frames[t.frames.length - 1].t - t.frames[0].t : 0), 0) / 1000;

/** The plain answer for a movement: recognized, safe from drumming, or what to change. */
function MovementCheck({ sign, variant }: { sign: Sign; variant: Variant }) {
  const bandmate = useBandmate();
  const vocab = useActiveVocabulary(); // re-check when anything in the vocabulary changes
  const check = useMemo(() => (vocab.signs.length ? bandmate.checkMovement(sign.id, variant.id) : null), [bandmate, sign.id, variant.id, vocab]);
  if (!check) return null;
  return (
    <ul className={`check ${check.ok ? "ok" : "warn"}`}>
      {check.advice.map((a) => <li key={a}>{a}</li>)}
    </ul>
  );
}

const MENU_LABELS: Record<ChoiceMenu, string> = { chord: "Chord", tone: "Tone", loop: "Chord loop", rhythm: "Rhythm", stop: "Stop", scene: "Scene" };

/** What a sign plays, picked from one of six menus (Chord, Tone, Chord loop, Rhythm, Stop, Scene); one at a time. */
function ActionMenus({ intent, onPick }: { intent: Intent; onPick: (intent: Intent) => void }) {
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
      {current === null && intent.type !== "NONE" && <div className="hint">Now plays: {describeIntent(intent)}</div>}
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
  const chosen = intent.type === "SET_CHORD" || intent.type === "PLAY_CHORD";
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

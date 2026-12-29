import { useBandmate } from "../bandmate/context";
import { describeIntent, PATTERN_IDS, PATTERN_LABELS, type Intent } from "../core/intents/intents";
import { CONTRACT } from "../core/midi/contract";
import { diatonicChord } from "../core/music/theory";
import { PATTERNS } from "../core/rhythm/player";
import { REST_ID, sampleCount } from "../core/signs/types";
import { describeChange, modifiersFor } from "../core/signs/modifiers";
import { useActiveVocabulary, useAppStore } from "../state/store";
import { LoopButtons } from "./LoopControls";

export function PlayPanel() {
  const bandmate = useBandmate();
  const vocab = useActiveVocabulary();
  const hud = useAppStore((s) => s.hud);
  const { tonic, mode, sevenths } = useAppStore((s) => s.settings);
  const signs = vocab.signs.filter((s) => s.id !== REST_ID && sampleCount(s) > 0);
  const restMissing = !sampleCount(vocab.signs.find((s) => s.id === REST_ID)!);
  const chord = (d: number) => diatonicChord(tonic, mode, d, { sevenths });

  const midiSummary = (i: Intent) => {
    switch (i.type) {
      case "SET_CHORD": return `${chord(i.degree).name}: ch1+2+3`;
      case "PLAY_CHORD": return `${describeIntent(i).slice(6)}: ch1+2+3`;
      case "PLAY_NOTES": return i.bass === null ? "your notes: ch1+2" : "your notes: ch1+2+3";
      case "LOOP_THAT": return "ch1+2+3 again, next bar";
      case "LOOP_LESS": return "one layer less, next bar";
      case "DRONE_NOTE": return "ch4 note + 8ve";
      case "PAUSE": return "note offs, rhythms stop; again: back next bar";
      case "CHORD_OFF": return "note offs ch1–3";
      case "DRONE_TOGGLE": return "ch4 root+5th+8ve";
      case "SET_SCENE": return `ch16 note ${CONTRACT.sceneNoteBase + i.scene - 1}`;
      case "STOP_ALL": return "ch16 note 48 + CC123";
      case "RHYTHM_TOGGLE": return `ch${CONTRACT.channels[PATTERNS[i.pattern].role]} pattern, next bar`;
      case "PART_TOGGLE": return "ch5/6/10 part, next bar";
      case "LAYER_TOGGLE": return "stops or starts it, next bar";
      case "PLAY_SECTION":
      case "NEXT_SECTION": return "swaps all parts, next bar";
      case "PROGRESSION_TOGGLE": return "ch1+2+3 loop, next bar";
      case "PLAY_ONLY": return "one rhythm, next bar";
      case "STOP_FOR": return "stops, then back by itself";
      case "LOUDNESS": return "ch16 CC 20 (Intensity)";
      case "RHYTHM_STOP": return "stops ch5/6/10 next bar";
      default: return "";
    }
  };

  return (
    <div className="card">
      <h2>{signs.length ? `Play: ${vocab.name}, ${signs.length} sign${signs.length === 1 ? "" : "s"}` : "Play: no signs yet"}</h2>
      <table>
        <thead><tr><th>Sign</th><th>Plays</th><th>MIDI out</th></tr></thead>
        <tbody>
          {signs.map((s) => (
            <tr key={s.id} className={hud.fired === s.id ? "hot" : hud.candidate === s.id ? "cand" : ""}>
              <td>{s.name}</td>
              <td>
                {describeIntent(s.intent)}
                {modifiersFor(vocab.signs, s).filter((m) => m.takes.length).map((m) => <div key={m.id} className="hint">+ {describeChange(m.change)}</div>)}
              </td>
              <td className="kbd">{midiSummary(s.intent)}</td>
            </tr>
          ))}
          {!signs.length && <tr><td colSpan={3}>Nothing to play yet. Go to <b>① Train</b> and teach a sign first.</td></tr>}
          {signs.length > 0 && restMissing && (
            <tr><td colSpan={3} className="kbd" style={{ color: "var(--warn)" }}>Tip: record "{vocab.signs[0].name}" in Train so playing never triggers a sign.</td></tr>
          )}
        </tbody>
      </table>
      <div className="pads" style={{ marginTop: 10 }}>
        {[0, 1, 2, 3, 4, 5, 6].map((d) => (
          <button key={d} onClick={() => bandmate.perform({ type: "SET_CHORD", degree: d }, `button ${chord(d).numeral}`)}>
            {chord(d).numeral}<br /><span className="kbd">{chord(d).name}</span>
          </button>
        ))}
        <button onClick={() => bandmate.perform({ type: "CHORD_OFF" }, "button")}>chord off</button>
        <button onClick={() => bandmate.perform({ type: "DRONE_TOGGLE" }, "button")}>drone</button>
        <button onClick={() => bandmate.perform({ type: "STOP_ALL" }, "button")}>stop all</button>
      </div>
      <div className="pads" style={{ marginTop: 6 }}>
        {PATTERN_IDS.map((id) => (
          <button key={id} onClick={() => bandmate.perform({ type: "RHYTHM_TOGGLE", pattern: id }, "button")}>{PATTERN_LABELS[id]}</button>
        ))}
      </div>
      <LoopButtons />
      <p className="kbd" style={{ margin: "8px 0 0" }}>No camera? Keys 1–7 chords · 0 chord off · D drone · L loop that · T tap tempo · V talk · Esc panic</p>
      <p className="status">
        While you hold a chord sign, <b>raising</b> it and <b>tilting</b> it turn two knobs (choose which in Settings). Drop your hand and they stay put; show the sign again to move them from there.
      </p>
    </div>
  );
}

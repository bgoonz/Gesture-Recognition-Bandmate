// The exact notes of a sign's chord, on a small keyboard. Every click is saved with the sign.
import { useState } from "react";
import { useBandmate } from "../bandmate/context";
import { chordOf, isChord, type Intent } from "../core/intents/intents";
import { exactChord, MAX_NOTES } from "../core/music/exactChord";
import { noteName, TONICS } from "../core/music/theory";

const LOWEST = 48; // C3
const KEYS = Array.from({ length: 36 }, (_, i) => LOWEST + i);
const isBlack = (n: number) => [1, 3, 6, 8, 10].includes(n % 12);
const WHITE = KEYS.filter((n) => !isBlack(n));
/** Where a black key sits, in white keys from the left. */
const blackAt = (n: number) => WHITE.filter((w) => w < n).length;

export function ChordEditor({ intent, onPick }: { intent: Intent; onPick: (intent: Intent) => void }) {
  const bandmate = useBandmate();
  const [opened, setOpened] = useState(false);
  if (!isChord(intent)) return null;
  const exact = intent.type === "PLAY_NOTES" ? intent : null;
  if (!exact && !opened) {
    return <button className="small" onClick={() => setOpened(true)}>Choose the exact notes</button>;
  }

  const asked = chordOf(intent);
  const notes = exact ? [...exact.notes] : bandmate.engine.notesFor(asked, bandmate.engine.heldChord(asked), null).pad;
  const bass = exact?.bass;
  const chord = exactChord({ notes });
  const pick = (next: readonly number[], nextBass = bass) => onPick({ type: "PLAY_NOTES", notes: [...next].sort((a, b) => a - b), ...(nextBass !== undefined && { bass: nextBass }) });
  const toggle = (n: number) => {
    const next = notes.includes(n) ? notes.filter((x) => x !== n) : [...notes, n];
    if (!next.length || next.length > MAX_NOTES) return;
    pick(next);
    if (!notes.includes(n)) bandmate.previewNotes([n]);
  };
  const move = (by: number) => pick(notes.map((n) => n + by));
  const fits = (by: number) => notes.every((n) => KEYS.includes(n + by));
  const key = (n: number) => (
    <button
      key={n}
      className={isBlack(n) ? "black" : "white"}
      style={isBlack(n) ? { left: `${(blackAt(n) / WHITE.length) * 100}%` } : undefined}
      aria-label={noteName(n)}
      aria-pressed={notes.includes(n)}
      title={noteName(n)}
      onClick={() => toggle(n)}
    >
      {n % 12 === 0 && noteName(n)}
    </button>
  );
  return (
    <div className="chord-editor" role="group" aria-label="Exact notes">
      <div className="row">
        <b className="chord-name">{chord.name}</b>
        <span className="hint">{exact ? "exactly these notes, in any key" : "click a key to add a note or take one out"}</span>
      </div>
      <div className="piano">
        {WHITE.map(key)}
        {KEYS.filter(isBlack).map(key)}
      </div>
      <div className="row">
        <button className="small" onClick={() => bandmate.previewNotes(notes)}>Hear it</button>
        <button className="small" disabled={!fits(-12)} onClick={() => move(-12)}>Octave down</button>
        <button className="small" disabled={!fits(12)} onClick={() => move(12)}>Octave up</button>
        <label>
          Bass
          <select aria-label="Bass" value={bass === undefined ? "root" : bass === null ? "none" : bass} onChange={(e) => pick(notes, e.target.value === "root" ? undefined : e.target.value === "none" ? null : Number(e.target.value))}>
            <option value="root">the root ({TONICS[chord.rootPc]})</option>
            <option value="none">no bass</option>
            {TONICS.map((t, pc) => <option key={t} value={pc}>{t}</option>)}
          </select>
        </label>
      </div>
      {exact && <span className="hint">For a plain chord again, pick one from the Chord menu.</span>}
    </div>
  );
}

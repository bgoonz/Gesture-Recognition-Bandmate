import { useEffect, useMemo, useRef } from "react";
import { useBandmate } from "../bandmate/context";
import { askFirst } from "../services/askFirst";
import { canShare, changesFor, describeChange, kindOf, modifiedIntent, modifiersFor, sameChange } from "../core/signs/modifiers";
import type { Modifier, Sign } from "../core/signs/types";
import { useActiveVocabulary, useAppStore } from "../state/store";

/** The modifiers of a sign: moves that start from it and change what it does. */
export function Modifiers({ sign }: { sign: Sign }) {
  const vocab = useActiveVocabulary();
  const own = sign.modifiers ?? [];
  const borrowed = modifiersFor(vocab.signs, sign).filter((m) => !own.includes(m));
  if (!own.length && !borrowed.length) return null;
  return (
    <div className="modifiers">
      <h3>Modifiers</h3>
      {own.map((m) => <ModifierRow key={m.id} sign={sign} modifier={m} />)}
      {borrowed.length > 0 && (
        <p className="hint">
          Also from your other signs: {borrowed.map((m) => `${describeChange(m.change)} (taught on ${vocab.signs.find((s) => s.modifiers?.includes(m))?.name})`).join(", ")}
        </p>
      )}
    </div>
  );
}

function ModifierRow({ sign, modifier }: { sign: Sign; modifier: Modifier }) {
  const bandmate = useBandmate();
  const vocab = useActiveVocabulary(); // re-check when anything in the vocabulary changes
  const recording = useAppStore((s) => !!s.recording);
  const { id, change, takes, shared } = modifier;
  const kind = kindOf(sign.intent);
  const choices = changesFor(sign.intent);
  const check = useMemo(() => (vocab.signs.length ? bandmate.checkModifier(sign.id, id) : null), [bandmate, sign.id, id, vocab]);
  const works = modifiedIntent(sign.intent, change) !== null;
  const update = (patch: Partial<Modifier>) => bandmate.updateModifier(sign.id, id, patch);
  const pick = (value: string) => {
    const next = choices[Number(value)];
    update({ change: next, shared: canShare(next) });
  };
  const index = choices.findIndex((c) => sameChange(c, change));
  // Kazoo may be talking about it while something else is on screen: its buttons are what comes next.
  const shown = useAppStore((s) => (s.shownModifier?.id === id ? s.shownModifier : null));
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (shown) row.current?.scrollIntoView({ block: "nearest" });
  }, [shown]);

  return (
    <div className="variant" data-modifier={id} ref={row}>
      <label>
        Does{" "}
        <select aria-label="What the modifier does" value={index} onChange={(e) => pick(e.target.value)}>
          {index < 0 && <option value={-1}>{describeChange(change)}</option>}
          {choices.map((c, i) => <option key={i} value={i}>{describeChange(c)}</option>)}
        </select>
      </label>
      {canShare(change) && works && (
        <label>
          <input type="checkbox" checked={shared} onChange={(e) => update({ shared: e.target.checked })} /> Works on all my {kind} signs
        </label>
      )}
      <span className="spacer" />
      <button className="rec small" disabled={recording} onClick={() => bandmate.startModifierRecording(sign.id, id)}>{takes.length ? "● Record more" : "● Record"}</button>
      {takes.length > 0 && <button className="small" onClick={async () => (await askFirst("Clear what was recorded for this modifier?")) && update({ takes: [], leaving: [] })}>Clear</button>}
      <button className="small" title="Remove this modifier" aria-label="Remove modifier" onClick={async () => (!takes.length || (await askFirst(`Remove the modifier "${describeChange(change)}"?`))) && bandmate.removeModifier(sign.id, id)}>✕</button>
      {works ? (
        check && <ul className={`check ${check.ok ? "ok" : "warn"}`}>{check.advice.map((a) => <li key={a}>{a}</li>)}</ul>
      ) : (
        <ul className="check warn"><li>This doesn't fit what the sign does now. {choices.length ? "Pick another change." : "Choose what the sign plays first."}</li></ul>
      )}
    </div>
  );
}

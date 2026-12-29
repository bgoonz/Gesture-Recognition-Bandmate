import { useState } from "react";
import { useBandmate } from "../bandmate/context";
import { control } from "../core/controls/catalogue";
import type { NumberControl } from "../core/controls/types";
import { useAppStore } from "../state/store";

const TEMPO = control("tempo") as NumberControl;

const FOLLOW_LABEL = { waiting: "waiting for your beat", following: "following you", holding: "holding your tempo" } as const;

/** The tempo: type a number (used on Enter or when leaving the field), or tap it. */
export function TempoField() {
  const bandmate = useBandmate();
  const bpm = useAppStore((s) => s.settings.bpm);
  const midi = useAppStore((s) => s.midi);
  const follow = useAppStore((s) => s.drummer.follow);
  const [draft, setDraft] = useState<string | null>(null);

  const commit = () => {
    if (draft?.trim()) bandmate.controls.set("tempo", Number(draft));
    setDraft(null);
  };

  if (midi.following) return <span className="tempo" title="Logic is playing, so its tempo wins.">♩ {midi.bpm} · from Logic</span>;
  return (
    <span className="tempo">
      <label>
        ♩
        <input
          type="number"
          min={TEMPO.min}
          max={TEMPO.max}
          aria-label={`${TEMPO.label} (BPM)`}
          value={draft ?? bpm}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
      </label>
      {midi.clockLost && <span className="hint" title="Logic's clock stopped arriving. Bandmate keeps its tempo and beat until it's back.">keeping Logic's tempo</span>}
      <button title="Tap the tempo (key: T)" onClick={() => bandmate.tap()}>Tap</button>
      {follow && <span className={`follow ${follow}`} role="status">{FOLLOW_LABEL[follow]}</span>}
    </span>
  );
}

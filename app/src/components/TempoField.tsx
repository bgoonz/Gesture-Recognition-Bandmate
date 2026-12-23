import { useState } from "react";
import { useBandmate } from "../bandmate/context";
import { useAppStore } from "../state/store";

/** The tempo: type a number (used on Enter or when leaving the field), or tap it. */
export function TempoField() {
  const bandmate = useBandmate();
  const bpm = useAppStore((s) => s.settings.bpm);
  const midi = useAppStore((s) => s.midi);
  const [draft, setDraft] = useState<string | null>(null);

  const commit = () => {
    if (draft?.trim()) bandmate.updateSettings({ bpm: Math.round(Number(draft)) });
    setDraft(null);
  };

  if (midi.following) return <span className="tempo" title="Logic is playing, so its tempo wins.">♩ {midi.bpm} · from Logic</span>;
  return (
    <span className="tempo">
      <label>
        ♩
        <input
          type="number"
          min={40}
          max={220}
          aria-label="Tempo (BPM)"
          value={draft ?? bpm}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
      </label>
      <button title="Tap the tempo (key: T)" onClick={() => bandmate.tap()}>Tap</button>
    </span>
  );
}

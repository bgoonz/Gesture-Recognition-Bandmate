import { useBandmate } from "../bandmate/context";
import { shortAction } from "../core/signs/kinds";
import { existingFor, suggestedIntent, SUGGESTIONS, type Suggestion } from "../core/signs/suggested";
import { sampleCount } from "../core/signs/types";
import { useActiveVocabulary, useAppStore } from "../state/store";
import { HandSkeleton } from "./HandSkeleton";

const GROUPS = [...new Set(SUGGESTIONS.map((s) => s.group))];

/** Ideas for signs. Each one still has to be recorded; nothing here works by itself. */
export function SuggestedSigns() {
  return (
    <details className="suggested">
      <summary>Suggested signs</summary>
      <p className="hint">Need ideas? These are based on number signs and common band signals. Pick one, then record it with your own hand: until then it does nothing. Your own shapes work just as well.</p>
      {GROUPS.map((group) => (
        <div key={group} role="group" aria-label={group}>
          <h3>{group}</h3>
          {SUGGESTIONS.filter((s) => s.group === group).map((s) => <SuggestionRow key={s.id} suggestion={s} />)}
        </div>
      ))}
    </details>
  );
}

function SuggestionRow({ suggestion: s }: { suggestion: Suggestion }) {
  const bandmate = useBandmate();
  const vocab = useActiveVocabulary();
  const sections = useAppStore((st) => st.sections);
  const settings = useAppStore((st) => st.settings);
  const intent = suggestedIntent(s, sections);
  const there = existingFor(s, vocab.signs);
  const recorded = !!there && sampleCount(there) > 0;
  const button = recorded ? "Recorded ✓" : there && !s.builtIn ? "Added: record it" : s.builtIn ? "Use for Stop" : "Use this";
  return (
    <div className="suggestion" data-suggestion={s.id}>
      <HandSkeleton feature={s.picture} />
      <div>
        <b>{s.name}</b> <span className="does">{intent ? (intent.type === "PLAY_SECTION" ? `Go back to: ${intent.name}` : shortAction(intent, settings)) : "Go back to a section"}</span>
        <div>{s.how}</div>
        {s.care && <div className="hint">{s.care}</div>}
        {!intent && <div className="hint">You have no saved section yet. While music plays, say “Kazoo, save this as the verse”.</div>}
      </div>
      <button className="small" aria-label={`${button}: ${s.name}`} onClick={() => bandmate.addSuggested(s.id)}>{button}</button>
    </div>
  );
}

import { useBandmate } from "../bandmate/context";
import { useAppStore } from "../state/store";

/** Wordings the AI worked out: keep them, and Kazoo knows them by itself. Train only. */
export function LearnedPhrases() {
  const bandmate = useBandmate();
  const { offers, phrases } = useAppStore((s) => s.lessons);
  return (
    <>
      {offers.length > 0 && (
        <section aria-label="Phrases to remember">
          <h2 className="kept">Remember what you said?</h2>
          <p className="hint">The AI worked these out. Kazoo can know them by itself: faster, free, and the same every time.</p>
          {offers.map((p) => (
            <div className="opt" key={p.key}>
              <span>“{p.text}” <span className="kbd">{p.reply}</span></span>
              <span>
                <button className="small primary" onClick={() => bandmate.rememberPhrase(p.key)}>Remember</button>{" "}
                <button className="small" onClick={() => bandmate.declinePhrase(p.key)}>No</button>
              </span>
            </div>
          ))}
        </section>
      )}
      {phrases.length > 0 && (
        <details className="learned">
          <summary>Phrases Kazoo learned ({phrases.length})</summary>
          {phrases.map((p) => (
            <div className="opt" key={p.key}>
              <span>“{p.text}” <span className="kbd">{p.reply}</span></span>
              <button className="small icon" aria-label={`Forget “${p.text}”`} onClick={() => bandmate.forgetPhrase(p.key)}>🗑</button>
            </div>
          ))}
        </details>
      )}
    </>
  );
}

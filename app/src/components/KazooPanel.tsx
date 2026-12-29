import { useState } from "react";
import { useBandmate } from "../bandmate/context";
import { useAppStore } from "../state/store";
import { LearnedPhrases } from "./LearnedPhrases";
import { SavedMusic } from "./SavedMusic";
import { PieceLayers } from "./PieceLayers";

/** Typing to Kazoo and things to say. Train only: in Play nothing asks to be read. */
export function KazooPanel() {
  const bandmate = useBandmate();
  const [text, setText] = useState("");
  const running = useAppStore((s) => s.phase === "running");
  useAppStore((s) => s.now); // the suggestions follow what is playing
  const answer = useAppStore((s) => s.kazooLog.find((e) => e.kind === "reply" || e.kind === "confirm")?.text);

  return (
    <div className="card kazoo-panel">
      <h2>Ask Kazoo</h2>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) bandmate.ask(text.trim());
          setText("");
        }}
      >
        <input type="text" aria-label="Ask Kazoo" placeholder="Type what you'd say, or say “Kazoo, …”" value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" disabled={!text.trim()}>Ask</button>
      </form>
      <div className="chips">
        {bandmate.suggestions().slice(0, 8).map((x) => <button key={x} className="small" disabled={!running} onClick={() => bandmate.ask(x)}>{x}</button>)}
      </div>
      <PieceLayers />
      {answer && <p className="status" role="status">{answer}</p>}
      <p className="hint">Music, settings and signs all work the same way: “seventh chords on”, “sign one is called position one”. In a loud room, hold <b>K</b> while you talk and skip the name.</p>
      <LearnedPhrases />
      <SavedMusic />
    </div>
  );
}

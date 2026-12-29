import { useAppStore } from "../../state/store";
import { CheatSheet } from "../CheatSheet";
import { KazooLog } from "../KazooLog";
import { MidiLog } from "../MidiLog";
import { PlayPanel } from "../PlayPanel";

/** Everything Play keeps out of sight: useful for setting up, and for playing without a camera. */
export function Details() {
  const status = useAppStore((s) => s.status);
  const problems = useAppStore((s) => s.problems);
  const later = problems.filter((p) => p.level === "later");
  return (
    <section className="side" aria-label="Details">
      {later.length > 0 && (
        <div className="card later-problems">
          <h2>After the song</h2>
          {later.map((p) => <p key={p.id}><b>{p.text}.</b> {p.fix}</p>)}
        </div>
      )}
      <PlayPanel />
      <CheatSheet />
      <KazooLog />
      <MidiLog />
      <p className={`status${status.error ? " err" : ""}`}>{status.text}</p>
    </section>
  );
}

import { memo } from "react";
import { useBandmate } from "../bandmate/context";
import { useAppStore, type LogEntry } from "../state/store";

export function MidiLog() {
  const bandmate = useBandmate();
  const log = useAppStore((s) => s.log);
  const showIntents = useAppStore((s) => s.showIntents);
  return (
    <div className="card">
      <div className="row" style={{ marginBottom: 4 }}>
        <h2 style={{ margin: 0 }}>MIDI out</h2>
        <span>
          <label><input type="checkbox" checked={showIntents} onChange={(e) => useAppStore.setState({ showIntents: e.target.checked })} /> show actions</label>{" "}
          <button className="small" onClick={() => bandmate.clearLog()}>Clear</button>
        </span>
      </div>
      <div className="legend">
        <span className="r-pad">ch1 pad</span><span className="r-keys">ch2 keys</span><span className="r-bass">ch3 bass</span>
        <span className="r-drone">ch4 drone</span><span className="r-rbass">ch5/6/10 rhythms</span><span className="r-control">ch16 control</span>
      </div>
      <div className="log" id="log">
        {log.map((e) => <Row key={e.id} e={e} />)}
      </div>
    </div>
  );
}

/** Kept between updates: while music plays the log changes four times a second, and drawing every line again held up the notes. */
const Row = memo(function Row({ e }: { e: LogEntry }) {
  return (
    <div>
      <span className="t">{e.t}</span>{"  "}
      {e.kind === "midi" ? (
        <>
          <span className="hex">{(e.hex ?? "").padEnd(9)}</span> <span className={`r-${e.role}`}>{e.text}</span>
        </>
      ) : (
        <span className={e.kind}>{e.text}</span>
      )}
    </div>
  );
});

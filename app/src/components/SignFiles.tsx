// Keeping signs safe: a file on this computer, earlier versions, and deleting everything.
import { useRef } from "react";
import { useBandmate } from "../bandmate/context";
import { isBuiltIn, sampleCount } from "../core/signs/types";
import { useActiveVocabulary, useAppStore } from "../state/store";

/** This many newly recorded signs are worth a file. */
const WORTH_A_FILE = 3;

const when = (at: number) => new Date(at).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export function SignFiles() {
  const bandmate = useBandmate();
  const vocab = useActiveVocabulary();
  const versions = useAppStore((s) => s.signVersions);
  const fileRef = useRef<HTMLInputElement>(null);
  const empty = vocab.signs.every((s) => isBuiltIn(s.id) && !sampleCount(s));
  return (
    <details className="sign-files">
      <summary>Files and earlier versions</summary>
      <div className="row">
        <span>
          <button onClick={() => bandmate.exportVocabulary()} title="Save this sign set to a file">Save to file</button>{" "}
          <button onClick={() => fileRef.current?.click()} title="Load a sign set file (added as a new set)">Load file</button>
        </span>
        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void bandmate.importVocabulary(f);
            e.target.value = "";
          }}
        />
      </div>
      <h3>Earlier versions</h3>
      <p className="hint">Kept automatically in this browser: when the app opens, and before anything is deleted. Restore brings back all signs as they were then.</p>
      {versions.length ? (
        <ul className="versions">
          {versions.map((v) => (
            <li key={v.id}>
              <span><b>{when(v.at)}</b><br /><span className="hint">{v.summary}</span></span>
              <button className="small" aria-label={`Restore ${when(v.at)}`} onClick={() => bandmate.restoreSigns(v.id)}>Restore</button>
            </li>
          ))}
        </ul>
      ) : <p className="hint">None yet.</p>}
      <div className="apart">
        <button className="danger" disabled={empty} onClick={() => bandmate.clearAllSigns()}>Delete all signs in this set</button>
      </div>
    </details>
  );
}

/** After a big training session: the browser is the only place these signs are. */
export function FileReminder() {
  const bandmate = useBandmate();
  const vocab = useActiveVocabulary();
  const count = useAppStore((s) => vocab.signs.filter((x) => s.notInFile.includes(x.id)).length);
  const recording = useAppStore((s) => !!s.recording);
  if (count < WORTH_A_FILE || recording) return null;
  return (
    <div className="reminder" role="status">
      <span>You recorded {count} signs that are only in this browser.</span>
      <span>
        <button className="small" onClick={() => bandmate.exportVocabulary()}>Save to file</button>{" "}
        <button className="small" onClick={() => bandmate.skipFileReminder()}>Not now</button>
      </span>
    </div>
  );
}

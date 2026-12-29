import { useEffect, useRef, useState } from "react";
import { useBandmate } from "../bandmate/context";
import { describeReport, isGood } from "../core/replay/replay";
import { testSeconds } from "../core/replay/session";
import { isBuiltIn, sampleCount } from "../core/signs/types";
import { useHealthStore } from "../state/health";
import { useActiveVocabulary, useAppStore } from "../state/store";

const clean = (names: string[]) => [...new Set(names.map((n) => n.trim()).filter(Boolean))];

/** Find out how well signs are recognized: make them on cue, then see hits, misses and false triggers. */
export function SignTest() {
  const bandmate = useBandmate();
  const signs = useActiveVocabulary().signs.filter((s) => (!isBuiltIn(s.id) || s.id === "stop") && sampleCount(s) > 0);
  const running = useAppStore((s) => s.phase === "running");
  const test = useHealthStore((s) => s.test);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [others, setOthers] = useState("");
  const [times, setTimes] = useState(10);
  const [playingSeconds, setPlayingSeconds] = useState(60);
  const [open, setOpen] = useState(!!test);
  const file = useRef<HTMLInputElement>(null);
  const chosen = signs.filter((s) => !skipped.includes(s.id)).map((s) => s.name);
  const untaught = clean(others.split(",")).filter((n) => !signs.some((s) => s.name.toLowerCase() === n.toLowerCase()));
  const plan = { names: [...chosen, ...untaught], untaught, times, playingSeconds };
  const seconds = testSeconds(plan);

  useEffect(() => {
    if (open) void bandmate.diagnostics.loadLastTest();
  }, [open, bandmate]);

  return (
    <details className="advanced" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Test my signs</summary>
      <p className="hint">Play for a while, then make each sign when the screen calls it. The app counts how many it caught, and what went off by itself. It keeps only where your hands were, never a picture.</p>
      {signs.map((s) => (
        <label key={s.id} className="opt">
          <span>{s.name}</span>
          <input type="checkbox" checked={!skipped.includes(s.id)} onChange={(e) => setSkipped(e.target.checked ? skipped.filter((x) => x !== s.id) : [...skipped, s.id])} />
        </label>
      ))}
      <label className="opt">
        <span>New ones to try</span>
        <input type="text" placeholder="swipe out, circle" value={others} onChange={(e) => setOthers(e.target.value)} />
      </label>
      <label className="opt">
        <span>Times each</span>
        <select value={times} onChange={(e) => setTimes(+e.target.value)}>{[5, 10, 20].map((n) => <option key={n}>{n}</option>)}</select>
      </label>
      <label className="opt">
        <span>Just playing first</span>
        <select value={playingSeconds} onChange={(e) => setPlayingSeconds(+e.target.value)}>
          <option value={0}>none</option>
          <option value={30}>30 seconds</option>
          <option value={60}>1 minute</option>
          <option value={120}>2 minutes</option>
        </select>
      </label>
      <div className="row">
        <button className="rec" disabled={!running || !seconds} onClick={() => bandmate.startHandsTest(plan)}>● Start the test</button>
        <span className="hint">{!running ? "Start the camera first." : seconds ? `Takes ${seconds < 90 ? `${Math.round(seconds)} seconds` : `${Math.round(seconds / 60)} minutes`}. Esc cancels it.` : "Pick a sign or some playing."}</span>
      </div>
      {test && (
        <div className="test-result" role="status">
          <b>Last test, {new Date(test.recordedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</b>
          {!test.report && <p className="hint">Working it out…</p>}
          {test.report && (
            <ul>
              {describeReport(test.report).map((line, i) => <li key={line} className={test.report!.signs[i] ? (isGood(test.report!.signs[i]) ? "good" : "poor") : undefined}>{line}</li>)}
            </ul>
          )}
        </div>
      )}
      <div className="row">
        <button className="small" disabled={!test} onClick={() => bandmate.diagnostics.saveTest()}>Save the test to a file</button>
        <button className="small" onClick={() => file.current?.click()}>Open a test</button>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void bandmate.diagnostics.openTest(f);
            e.target.value = "";
          }}
        />
      </div>
    </details>
  );
}

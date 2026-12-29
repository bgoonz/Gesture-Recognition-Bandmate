import { useEffect } from "react";
import { useBandmate } from "../bandmate/context";
import { useAppStore } from "../state/store";
import { CheatSheet } from "./CheatSheet";
import { FirstRun } from "./FirstRun";
import { DrumHits } from "./DrumHits";
import { Header } from "./Header";
import { KazooPanel } from "./KazooPanel";
import { KazooLog } from "./KazooLog";
import { MidiLog } from "./MidiLog";
import { PerformanceNumbers } from "./PerformanceNumbers";
import { PerformanceView } from "./performance/PerformanceView";
import { SettingsDrawer } from "./SettingsDrawer";
import { Soundcheck } from "./Soundcheck";
import { Stage } from "./Stage";
import { TrainPanel } from "./TrainPanel";

export function App() {
  const bandmate = useBandmate();
  const mode = useAppStore((s) => s.mode);
  const details = useAppStore((s) => s.detailsOpen);
  const firstRun = useAppStore((s) => s.firstRun);
  const hidden = useAppStore((s) => s.hidden);
  const soundcheck = useAppStore((s) => !!s.soundcheck);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (bandmate.handleKey(e)) e.preventDefault();
    };
    const onKeyUp = (e: KeyboardEvent) => bandmate.handleKeyUp(e);
    const onBlur = () => bandmate.handleBlur();
    // A menu, checkbox or slider changed with the mouse would keep the keyboard, so the next
    // shortcut would change it again. Changed from the keyboard, it keeps its focus.
    let byPointer = false;
    const onPointer = () => (byPointer = true);
    const onChange = (e: Event) => {
      const el = e.target;
      if (byPointer && (el instanceof HTMLSelectElement || (el instanceof HTMLInputElement && ["checkbox", "range"].includes(el.type)))) el.blur();
    };
    // A clicked button would keep the keyboard too: Space would press it again, and its focus ring would sit on the stage.
    const onClick = () => byPointer && document.activeElement instanceof HTMLButtonElement && document.activeElement.blur();
    const onKeyCapture = () => (byPointer = false);
    document.addEventListener("pointerdown", onPointer, true);
    document.addEventListener("keydown", onKeyCapture, true);
    document.addEventListener("change", onChange);
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    document.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      document.removeEventListener("pointerdown", onPointer, true);
      document.removeEventListener("keydown", onKeyCapture, true);
      document.removeEventListener("change", onChange);
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [bandmate]);

  const performing = mode === "play" && !firstRun && !soundcheck;
  return (
    <>
      {!firstRun && <Header />}
      {hidden && <p className="hidden-note" role="status">This window is hidden or covered: hand signs are paused, the music keeps playing. Keep it visible next to Logic.</p>}
      <main className={firstRun ? "first-run" : performing ? `perform${details ? " with-details" : ""}` : undefined}>
        <section className="camera">
          <Stage small={performing} />
          {!performing && <UnderVideo cheatSheet={!firstRun && !soundcheck} />}
        </section>
        {firstRun ? (
          <section className="side">
            <FirstRun step={firstRun} />
          </section>
        ) : soundcheck ? <Soundcheck /> : performing ? <PerformanceView /> : (
          <section className="side">
            <TrainPanel />
            <DrumHits />
            <KazooPanel />
            <KazooLog />
            <MidiLog />
          </section>
        )}
      </main>
      <SettingsDrawer />
      <PerformanceNumbers />
    </>
  );
}

function UnderVideo({ cheatSheet }: { cheatSheet: boolean }) {
  const status = useAppStore((s) => s.status);
  return (
    <>
      {cheatSheet && <CheatSheet />}
      <p className={`status${status.error ? " err" : ""}`}>{status.text}</p>
    </>
  );
}

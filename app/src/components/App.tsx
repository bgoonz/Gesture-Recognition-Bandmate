import { useEffect } from "react";
import { useBandmate } from "../bandmate/context";
import { useAppStore } from "../state/store";
import { CheatSheet } from "./CheatSheet";
import { FirstRun } from "./FirstRun";
import { Header } from "./Header";
import { KazooPanel } from "./KazooPanel";
import { KazooLog } from "./KazooLog";
import { MidiLog } from "./MidiLog";
import { PlayPanel } from "./PlayPanel";
import { SettingsDrawer } from "./SettingsDrawer";
import { Stage } from "./Stage";
import { TrainPanel } from "./TrainPanel";

export function App() {
  const bandmate = useBandmate();
  const mode = useAppStore((s) => s.mode);
  const status = useAppStore((s) => s.status);
  const firstRun = useAppStore((s) => s.firstRun);
  const hidden = useAppStore((s) => s.hidden);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (bandmate.handleKey(e)) e.preventDefault();
    };
    const onKeyUp = (e: KeyboardEvent) => e.key.toLowerCase() === "k" && bandmate.releaseToTalk();
    const onBlur = () => bandmate.releaseToTalk();
    // A menu, checkbox or slider changed with the mouse would keep the keyboard, so the next
    // shortcut would change it again. Changed from the keyboard, it keeps its focus.
    let byPointer = false;
    const onPointer = () => (byPointer = true);
    const onChange = (e: Event) => {
      const el = e.target;
      if (byPointer && (el instanceof HTMLSelectElement || (el instanceof HTMLInputElement && ["checkbox", "range"].includes(el.type)))) el.blur();
    };
    const onKeyCapture = () => (byPointer = false);
    document.addEventListener("pointerdown", onPointer, true);
    document.addEventListener("keydown", onKeyCapture, true);
    document.addEventListener("change", onChange);
    document.addEventListener("keydown", onKey);
    document.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      document.removeEventListener("pointerdown", onPointer, true);
      document.removeEventListener("keydown", onKeyCapture, true);
      document.removeEventListener("change", onChange);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [bandmate]);

  return (
    <>
      {!firstRun && <Header />}
      {hidden && <p className="hidden-note" role="status">This window is hidden or covered: hand signs are paused, the music keeps playing. Keep it visible next to Logic.</p>}
      <main className={firstRun ? "first-run" : undefined}>
        <section>
          <Stage />
          {!firstRun && <CheatSheet />}
          <p className={`status${status.error ? " err" : ""}`}>{status.text}</p>
        </section>
        <section className="side">
          {firstRun ? (
            <FirstRun step={firstRun} />
          ) : (
            <>
              {mode === "train" ? <TrainPanel /> : <PlayPanel />}
              {mode === "train" && <KazooPanel />}
              <KazooLog />
              <MidiLog />
            </>
          )}
        </section>
      </main>
      <SettingsDrawer />
    </>
  );
}

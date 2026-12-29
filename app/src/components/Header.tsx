import { useBandmate } from "../bandmate/context";
import { useAppStore } from "../state/store";
import { useFullScreen } from "./fullScreen";
import { SongControls, SongValues } from "./SongControls";

const VOICE_LABEL = {
  off: (on: boolean) => (on ? "Kazoo: starts with Start" : "Kazoo: off"),
  listening: () => "Kazoo: listening",
  awake: () => "Kazoo: yes?",
  thinking: () => "Kazoo: on it",
  error: () => "Kazoo: mic blocked",
} as const;

/** The top bar. In Play it only shows the song's values: its controls come with Details. Panic keeps the corner, however the rest wraps. */
export function Header() {
  const bandmate = useBandmate();
  const mode = useAppStore((s) => s.mode);
  const phase = useAppStore((s) => s.phase);
  const voice = useAppStore((s) => s.voice);
  const update = useAppStore((s) => s.offline.update);
  const soundcheck = useAppStore((s) => !!s.soundcheck);
  const kazooOn = useAppStore((s) => s.settings.kazoo && s.settings.micAsked);
  const details = useAppStore((s) => s.detailsOpen);
  const playing = mode === "play" && !soundcheck;
  const controls = !playing || details;
  const settingUp = controls || phase === "idle"; // while playing, only what a player needs

  return (
    <header>
      <div className="bar-items">
        {controls && <h1>Bandmate</h1>}
        <div className="modes">
          <button className={`train${mode === "train" && !soundcheck ? " on" : ""}`} aria-pressed={mode === "train" && !soundcheck} onClick={() => bandmate.setMode("train")}>① Train</button>
          <button className={playing ? "on" : ""} aria-pressed={playing} onClick={() => bandmate.setMode("play")}>② Play</button>
        </div>
        {!playing && (
          <button className="primary" disabled={phase !== "idle"} onClick={() => void bandmate.start()}>
            {phase === "idle" ? "Start camera + sound" : phase === "starting" ? "Starting…" : "Camera on"}
          </button>
        )}
        {settingUp && <button aria-pressed={soundcheck} title="Check everything before a gig" onClick={() => (soundcheck ? bandmate.soundcheck.close() : bandmate.soundcheck.open())}>Soundcheck</button>}
        {update && phase === "idle" && <button className="update" title="It takes a second. Until you press this, you keep the version you have." onClick={() => void bandmate.updateApp()}>New version: update</button>}
        {controls ? <SongControls /> : <SongValues />}
        <span className="grow" />
        <button
          className={`kazoo ${voice}`}
          title={'Say "Kazoo, …" and what you want. Click (or V) to turn listening on or off.'}
          aria-label={`Kazoo listening: ${VOICE_LABEL[voice](kazooOn)}`}
          onClick={() => bandmate.toggleListening()}
        >
          <span className="dot" /> {VOICE_LABEL[voice](kazooOn)}
        </button>
        {controls && <button onClick={() => bandmate.showSettings(true)}>⚙ Settings</button>}
        {playing && <DetailsButton />}
        {playing && <FullScreenButton />}
      </div>
      <button className="danger panic" title="Stop every note (Esc, when Settings is closed)" onClick={() => bandmate.panic()}>Panic</button>
    </header>
  );
}

/** Opens the workshop. Carries a small steady mark when something needs a look after the song. */
function DetailsButton() {
  const bandmate = useBandmate();
  const open = useAppStore((s) => s.detailsOpen);
  const later = useAppStore((s) => s.problems.filter((p) => p.level === "later").length);
  const waiting = later ? `${later} thing${later === 1 ? "" : "s"} to look at after the song` : "";
  return (
    <button aria-expanded={open} title={waiting || "Signs, test buttons, song controls and logs"} onClick={() => bandmate.showDetails(!open)}>
      {open ? "Hide details" : "Details"}
      {later > 0 && <span className="later-mark" role="img" aria-label={waiting}>! {later}</span>}
    </button>
  );
}

function FullScreenButton() {
  const [on, toggle] = useFullScreen();
  const label = on ? "Leave full screen" : "Full screen";
  return (
    <button aria-label={label} title={on ? "Leave full screen (or hold Esc; a short press is still Panic)" : label} onClick={toggle}>
      <svg className="corners" viewBox="0 0 16 16" aria-hidden>
        <path d={on ? "M6 1v5H1M10 1v5h5M6 15v-5H1M10 15v-5h5" : "M1 6V1h5M15 6V1h-5M1 10v5h5M15 10v5h-5"} />
      </svg>
    </button>
  );
}

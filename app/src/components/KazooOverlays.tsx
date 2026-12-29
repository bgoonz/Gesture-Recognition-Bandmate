import { useBandmate } from "../bandmate/context";
import { hearingSupported } from "../services/listen";
import { installed, platform, SPEECH_SERVICE } from "../services/platform";
import { useAppStore } from "../state/store";

/** Asked once, the first time the camera runs: the microphone is a separate choice. */
export function MicQuestion() {
  const bandmate = useBandmate();
  const ask = useAppStore((s) => s.phase !== "idle" && !s.settings.micAsked);
  const ways = hearingSupported();
  if (!ask || !ways.length) return null;
  return (
    <div className="mic-question" role="dialog" aria-label="Talk to Kazoo?">
      <b>Want to talk to Kazoo?</b>
      <span>
        {ways.includes("browser")
          ? `While it listens, ${installed ? "Bandmate" : "your browser"} sends what the microphone hears to ${SPEECH_SERVICE[platform]} to turn it into text.`
          : `${installed ? "The installed app" : "This browser"} can't recognize speech, so Kazoo downloads its own hearing once (about 65 MB). What the microphone hears stays on this computer.`}
      </span>
      <span>
        <button className="primary" onClick={() => void bandmate.answerMic(true)}>Yes, listen</button>{" "}
        <button onClick={() => void bandmate.answerMic(false)}>Not now</button>
      </span>
    </div>
  );
}

/** Kazoo's ears, on the video: waiting for its name, heard it, working on it, or can't hear. */
export function KazooBadge() {
  const voice = useAppStore((s) => s.voice);
  const words = useAppStore((s) => s.voiceText);
  const kazooOn = useAppStore((s) => s.settings.kazoo && s.settings.micAsked);
  if (voice === "off") {
    if (!kazooOn) return null;
    return <div className="kazoo-badge off" role="status">Kazoo starts listening when you press Start</div>;
  }
  const title = {
    listening: "Say “Kazoo”",
    awake: "Kazoo is listening…",
    thinking: "Kazoo heard you",
    error: "Kazoo can't hear",
  }[voice];
  return (
    <div className={`kazoo-badge ${voice}`} role="status" aria-live="polite">
      <span className="mic" aria-hidden>🎤</span>
      <span className="title">{title}</span>
      {words && <span className="words">{voice === "error" ? words : `“${words}”`}</span>}
    </div>
  );
}

export function Caption() {
  const caption = useAppStore((s) => s.caption);
  if (!caption) return null;
  return (
    <div className="caption show">
      {caption.you && <span className="you">{caption.you}</span>}
      {caption.text}
    </div>
  );
}

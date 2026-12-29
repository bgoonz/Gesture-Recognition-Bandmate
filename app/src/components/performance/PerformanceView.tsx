import { useAppStore } from "../../state/store";
import { KazooBadge, MicQuestion } from "../KazooOverlays";
import { Details } from "./Details";
import { NowPlaying } from "./NowPlaying";
import { PartLights } from "./PartLights";
import { ProblemBanner } from "./ProblemBanner";

/** Play, around the small camera picture: only what the player needs at a glance. */
export function PerformanceView() {
  const details = useAppStore((s) => s.detailsOpen);
  // "Say Kazoo" is for learning, and the top bar shows that it listens: here only once it heard its name.
  const kazooBusy = useAppStore((s) => s.voice === "awake" || s.voice === "thinking");
  return (
    <>
      <ProblemBanner />
      <NowPlaying />
      <PartLights />
      {details && <Details />}
      {kazooBusy && <KazooBadge />}
      <MicQuestion />
    </>
  );
}

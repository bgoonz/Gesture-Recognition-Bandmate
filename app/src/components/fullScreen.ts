import { useEffect, useState } from "react";

/** Chrome and Edge can hand Esc to the page in full screen. */
interface KeyboardLock {
  lock?: (keys: string[]) => Promise<void>;
}

async function enter() {
  try {
    await document.documentElement.requestFullscreen();
    // Esc is the emergency stop. Without this, the first press would only leave full screen
    // and the music would play on. Holding Esc still leaves.
    await (navigator as Navigator & { keyboard?: KeyboardLock }).keyboard?.lock?.(["Escape"]);
  } catch (e) {
    console.warn("Full screen:", e);
  }
}

/** Whether the app fills the screen, and a way to switch. */
export function useFullScreen(): [on: boolean, toggle: () => void] {
  const [on, setOn] = useState(!!document.fullscreenElement);
  useEffect(() => {
    const onChange = () => setOn(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  return [on, () => void (document.fullscreenElement ? document.exitFullscreen() : enter())];
}

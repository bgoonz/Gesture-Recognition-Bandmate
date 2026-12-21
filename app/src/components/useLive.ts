import { useEffect, useRef } from "react";
import { useLiveStore, type LiveState } from "../state/live";

/**
 * Keep one element in step with the live store without re-rendering React: `apply` runs once on
 * mount and again on every change. Pass a stable function (module level, or useCallback).
 */
export function useLive<T extends HTMLElement>(apply: (el: T, live: LiveState) => void) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const run = (live: LiveState) => {
      if (ref.current) apply(ref.current, live);
    };
    run(useLiveStore.getState());
    return useLiveStore.subscribe(run);
  }, [apply]);
  return ref;
}

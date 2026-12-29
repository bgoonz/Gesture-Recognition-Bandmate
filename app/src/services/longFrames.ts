/** Reports each time the page was busy for long: long animation frames, or long tasks where the browser has no such thing. Returns a function that stops it. */
export function watchLongFrames(onLong: (ms: number) => void): () => void {
  const types = typeof PerformanceObserver === "undefined" ? [] : PerformanceObserver.supportedEntryTypes;
  const type = ["long-animation-frame", "longtask"].find((t) => types.includes(t));
  if (!type) return () => {};
  const observer = new PerformanceObserver((list) => list.getEntries().forEach((e) => onLong(e.duration)));
  observer.observe({ type });
  return () => observer.disconnect();
}

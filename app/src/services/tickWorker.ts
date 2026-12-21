// Runs in a Worker (see ticker.ts). Page timers are throttled to about once a second when the
// window is hidden or covered; timers in a worker are not.
let timer: ReturnType<typeof setInterval> | undefined;

self.addEventListener("message", (e: MessageEvent<number | null>) => {
  clearInterval(timer);
  timer = e.data === null ? undefined : setInterval(() => self.postMessage(0), e.data);
});

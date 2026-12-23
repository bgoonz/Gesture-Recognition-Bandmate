/** How long a camera may go without a picture before it counts as lost. */
export const FRAME_STALL_MS = 2500;

/** The page looks for a new picture each time the browser draws it. Longer than this between two draws and it isn't looking. */
export const PAGE_STALL_MS = 500;

/**
 * Whether the camera has frozen. A page that isn't being drawn is not a frozen camera: the
 * browser stops asking it for frames while another window covers it, or while the graphics card
 * is overloaded, and the music must carry on. `lastFrameAt` is the camera's last picture (or
 * when the page began looking again), `lastDrawAt` the last time the page was drawn.
 */
export function cameraStalled(o: { cameraOk: boolean; hidden: boolean; now: number; lastFrameAt: number; lastDrawAt: number }): boolean {
  return o.cameraOk && !o.hidden && o.now - o.lastDrawAt < PAGE_STALL_MS && o.now - o.lastFrameAt > FRAME_STALL_MS;
}

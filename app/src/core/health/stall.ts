/** How long a camera may go without a picture before it counts as lost. */
export const FRAME_STALL_MS = 2500;

/**
 * Whether the camera has frozen. A hidden window is not a frozen camera: the browser stops
 * asking the page for frames while another window covers it, and the music must carry on.
 */
export function cameraStalled(o: { cameraOk: boolean; hidden: boolean; now: number; lastFrameAt: number }): boolean {
  return o.cameraOk && !o.hidden && o.now - o.lastFrameAt > FRAME_STALL_MS;
}

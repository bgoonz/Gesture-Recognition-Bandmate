// How bright the camera's picture is, for Soundcheck.
const W = 32;
const H = 18;
let ctx: CanvasRenderingContext2D | null = null;

/** The average brightness of the current picture, 0 to 255, or null when there is none. */
export function brightness(video: HTMLVideoElement): number | null {
  if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return null;
  ctx ??= Object.assign(document.createElement("canvas"), { width: W, height: H }).getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, W, H);
  const { data } = ctx.getImageData(0, 0, W, H);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  return sum / (W * H);
}

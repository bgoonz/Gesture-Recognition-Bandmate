// Webcam access with messages a performer can act on.
import { installed, platform } from "./platform";

const BLOCKED: [string, string] = !installed
  ? ["The camera is blocked for this page.", "Click the camera icon in the address bar and choose Allow. It will connect by itself."]
  : [
      "Bandmate isn't allowed to use the camera.",
      platform === "mac app" ? "In System Settings, under Privacy & Security, Camera, turn on Bandmate. Then open Bandmate again." : "In Windows Settings, under Privacy & security, Camera, let desktop apps use it. It will connect by itself.",
    ];

export const CAMERA_ERRORS: Record<string, [string, string]> = {
  NotAllowedError: BLOCKED,
  NotFoundError: ["No camera found.", "Plug one in. It will connect by itself."],
  NotReadableError: ["The camera is busy in another app.", "Close the other app (Zoom, Teams, OBS…). It will connect by itself."],
  OverconstrainedError: ["The camera doesn't support the requested size.", "Retrying…"],
};

export function describeCameraError(e: unknown): [string, string] {
  const err = e as Error;
  return CAMERA_ERRORS[err?.name] ?? [`Camera problem: ${err?.message ?? e}`, "Retrying…"];
}

/** Opens the camera into the video element. Calls onEnded if the camera goes away later. */
export async function openCamera(video: HTMLVideoElement, onEnded: () => void): Promise<void> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
    audio: false,
  });
  (video.srcObject as MediaStream | null)?.getTracks().forEach((t) => t.stop());
  video.srcObject = stream;
  await video.play();
  stream.getVideoTracks()[0]?.addEventListener("ended", onEnded);
}

/** Calls fn when a camera or microphone is plugged in or removed. Returns a function that stops listening. */
export function onDevicesChanged(fn: () => void): () => void {
  navigator.mediaDevices?.addEventListener?.("devicechange", fn);
  return () => navigator.mediaDevices?.removeEventListener?.("devicechange", fn);
}

/** Turns the camera off (its light goes out). */
export function closeCamera(video: HTMLVideoElement) {
  (video.srcObject as MediaStream | null)?.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
}

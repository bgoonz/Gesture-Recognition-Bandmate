// The microphones of this computer, and opening the one Kazoo listens to.

export interface Mic {
  id: string;
  name: string;
}

/** What is plugged in. Names stay hidden until the browser may use a microphone; until then the list is empty. */
export async function listMics(): Promise<Mic[]> {
  const devices = (await navigator.mediaDevices?.enumerateDevices?.().catch(() => [])) ?? [];
  // "default" and "communications" are Chrome's extra names for one of the others.
  return devices.filter((d) => d.kind === "audioinput" && d.label && !["default", "communications", ""].includes(d.deviceId)).map((d) => ({ id: d.deviceId, name: d.label }));
}

export interface OpenMic {
  stream: MediaStream;
  /** The chosen one isn't there, so this is the computer's usual one. */
  substitute: boolean;
}

/** Opens a microphone; "" is the computer's usual one. */
export async function openMic(id: string): Promise<OpenMic> {
  const open = (deviceId?: ConstrainDOMString) => navigator.mediaDevices.getUserMedia({ audio: { deviceId, channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  if (!id) return { stream: await open(), substitute: false };
  try {
    return { stream: await open({ exact: id }), substitute: false };
  } catch (e) {
    if (!["OverconstrainedError", "NotFoundError"].includes((e as Error).name)) throw e;
    return { stream: await open(), substitute: true };
  }
}

export const MIC_GONE = "The microphone you chose isn't connected, so Kazoo uses the computer's usual one.";

export const closeMic = (mic: OpenMic | null) => mic?.stream.getTracks().forEach((t) => t.stop());

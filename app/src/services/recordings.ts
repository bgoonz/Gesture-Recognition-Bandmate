// Recordings of instruments, and which one to play for a note.

/** A decoded recording. MP3s start with some silence, so it plays from where its sound begins. */
export interface Recording {
  buffer: AudioBuffer;
  start: number;
}

/** One way of playing: a soft or a hard hit sounds different, not only quieter. */
export interface Layer<Take> {
  /** Played for notes nearest this velocity (0..1). */
  velocity: number;
  /** The velocity at which the recording is as loud as it should be. */
  level: number;
  /** Recordings of the same thing, played in turn so that repeated notes don't sound stamped out. */
  takes: readonly Take[];
}

const SILENCE = 1e-3; // -60 dB

/** When the sound begins, in seconds. */
export function soundStart(samples: Float32Array, sampleRate: number): number {
  const first = samples.findIndex((s) => Math.abs(s) > SILENCE);
  return Math.max(0, first / sampleRate - 0.001);
}

export async function loadRecording(ctx: BaseAudioContext, url: string): Promise<Recording> {
  const file = await fetch(url);
  if (!file.ok) throw new Error(`${file.status} for ${file.url}`);
  const buffer = await ctx.decodeAudioData(await file.arrayBuffer());
  return { buffer, start: soundStart(buffer.getChannelData(0), buffer.sampleRate) };
}

/** The layer nearest `velocity`, and the gain that makes it exactly that loud. */
export function layerFor<Take>(layers: readonly Layer<Take>[], velocity: number): { layer: Layer<Take>; gain: number } {
  const layer = layers.reduce((a, b) => (Math.abs(b.velocity - velocity) < Math.abs(a.velocity - velocity) ? b : a));
  return { layer, gain: velocity / layer.level };
}

/** The recorded note nearest in pitch. */
export const nearestNote = (notes: Iterable<number>, note: number) => [...notes].reduce((a, b) => (Math.abs(b - note) < Math.abs(a - note) ? b : a));

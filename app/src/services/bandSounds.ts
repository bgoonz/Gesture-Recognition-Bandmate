// The recorded band: a drum kit, percussion, an electric bass and an electric piano, from the app's
// own files. Where each recording comes from and its licence: public/sounds/band/LICENSES.md.
import type { DrumSounds } from "./drumKit";
import { gainOf, SampledInstrument, type PitchedLayer, type Playable } from "./instrument";
import { loadRecording, type Layer, type Recording } from "./recordings";

const FOLDER = `${import.meta.env.BASE_URL}sounds/band/`;

type Files = Layer<string>[];

/** The kit was recorded soft, medium and hard, each at its natural loudness. */
const kit = (name: string): Files => [40, 80, 120].map((v) => ({ velocity: v / 127, level: v / 127, takes: [`drums/${name}-v${v}`] }));
/** Percussion files are all equally loud. */
const takes = (name: string, count: number, velocity = 1): Layer<string> => ({ velocity, level: 1, takes: Array.from({ length: count }, (_, i) => `percussion/${name}-${i + 1}`) });
const softAndLoud = (name: string): Files => ["soft", "loud"].map((how, i) => ({ velocity: [0.5, 0.9][i], level: 1, takes: [`percussion/${name}-${how}`] }));
const conga = (name: string): Files => [takes(`${name}-soft`, 2, 0.5), takes(`${name}-loud`, 2, 0.9)];
const shaker = [takes("shaker", 4)];

/**
 * By General MIDI note: its files, and decibels to sit in the mix as the synth's version does.
 * Cymbals, claps and shakers are a little louder than the synth's, which are hard to hear.
 */
const DRUM_FILES: Record<number, { files: Files; volume: number }> = {
  36: { files: kit("kick"), volume: 4.5 },
  37: { files: [{ velocity: 1, level: 1, takes: ["drums/rim"] }], volume: 0 },
  38: { files: kit("snare"), volume: 5 },
  39: { files: [takes("clap", 3)], volume: -6 },
  42: { files: kit("hat"), volume: -3 },
  45: { files: kit("tom-low"), volume: 0 },
  46: { files: kit("openhat"), volume: -5 },
  47: { files: kit("tom-mid"), volume: 0 },
  49: { files: kit("crash"), volume: -7 },
  50: { files: kit("tom-high"), volume: 0 },
  51: { files: kit("ride"), volume: -5 },
  54: { files: softAndLoud("tambourine"), volume: -12 },
  56: { files: softAndLoud("cowbell"), volume: 2 },
  62: { files: [takes("conga-slap", 2)], volume: 0 },
  63: { files: conga("conga-high"), volume: 0 },
  64: { files: conga("conga-low"), volume: 0 },
  69: { files: [takes("cabasa", 2)], volume: -7 },
  70: { files: shaker, volume: -7 },
  82: { files: shaker, volume: -7 },
};

interface Pitched {
  notes: number[];
  /** Seconds a note takes to fade once let go. */
  release: number;
  layers: { velocity: number; level: number; takes: ((note: number) => string)[] }[];
}

const BASS: Pitched = {
  notes: [26, 29, 32, 35, 38, 41, 44, 47, 50, 53],
  release: 0.3,
  layers: ["soft", "loud"].map((how, i) => ({ velocity: [0.5, 0.9][i], level: [0.72, 1][i], takes: [1, 2].map((take) => (note: number) => `bass/${note}-${how}-${take}`) })),
};
const ELECTRIC_PIANO: Pitched = {
  notes: [40, 45, 50, 55, 59, 62, 65, 71, 76, 81, 86, 91],
  release: 0.8,
  layers: ["soft", "loud"].map((how, i) => ({ velocity: [0.5, 0.9][i], level: [0.5, 0.9][i], takes: [(note: number) => `electric-piano/${note}-${how}`] })),
};

export interface Band {
  drums: DrumSounds;
  /** Makes an instrument that plays into `out`, at `volume` decibels. */
  bass: (volume: number, out: AudioNode) => Playable;
  electricPiano: (volume: number, out: AudioNode) => Playable;
}

/** Load every recording. One group after another, so decoding never takes over a busy computer. */
export async function loadBand(ctx: BaseAudioContext): Promise<Band> {
  const load = (file: string) => loadRecording(ctx, `${FOLDER}${file}.mp3`);
  const loaded = new Map<string, Promise<Recording>>();
  const once = (file: string) => loaded.get(file) ?? loaded.set(file, load(file)).get(file)!;

  const loadPitched = ({ notes, layers }: Pitched): Promise<PitchedLayer[]> =>
    Promise.all(
      layers.map(async (layer) => ({
        ...layer,
        takes: await Promise.all(layer.takes.map(async (file) => new Map(await Promise.all(notes.map(async (n) => [n, await load(file(n))] as const))))),
      })),
    );

  const drums: DrumSounds = new Map(
    await Promise.all(
      Object.entries(DRUM_FILES).map(async ([note, { files, volume }]) => {
        const layers = await Promise.all(files.map(async (layer) => ({ ...layer, level: layer.level / gainOf(volume), takes: await Promise.all(layer.takes.map(once)) })));
        return [Number(note), layers] as const;
      }),
    ),
  );
  const bass = await loadPitched(BASS);
  const electricPiano = await loadPitched(ELECTRIC_PIANO);
  return {
    drums,
    bass: (volume, out) => new SampledInstrument(ctx, bass, BASS.release, out, volume),
    electricPiano: (volume, out) => new SampledInstrument(ctx, electricPiano, ELECTRIC_PIANO.release, out, volume),
  };
}

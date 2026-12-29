// How well the app's tempo follows real drummers. Plays the drum performances of the Groove MIDI
// Dataset (Google Magenta, CC BY 4.0) to the tempo follower, as recorded and with the tempo bent.
// Download groove-v1.0.0-midionly.zip from https://magenta.tensorflow.org/datasets/groove, unzip it, then:
//   npm run check-tempo -- <folder> [use every nth performance]
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { InternalClock } from "../src/core/clock/internalClock";
import { TempoFollower } from "../src/core/drummer/tempoFollower";

/** Counts as together: under half a 16th note at 100 BPM. */
const TOGETHER_MS = 70;
/** The app hears hits closer together than this as one. */
const CLOSEST_HITS_MS = 70;
/** As late as a hit reaches the app. */
const HEARD_AFTER_MS = 35;
const FIRST_BEATS = 16;

interface Performance {
  bpm: number;
  /** In beats; the recordings were played to a click, so beat 0 is where the file starts. */
  hits: { beat: number; loud: number }[];
}

function readMidi(path: string): Performance {
  const d = readFileSync(path);
  const perBeat = d.readUInt16BE(12);
  const hits: Performance["hits"] = [];
  let bpm = 120;
  let p = 14;
  const number = () => {
    let v = 0;
    let b;
    do {
      b = d[p++];
      v = (v << 7) | (b & 127);
    } while (b & 128);
    return v;
  };
  while (p < d.length) {
    const end = p + 8 + d.readUInt32BE(p + 4);
    p += 8;
    let ticks = 0;
    let status = 0;
    while (p < end) {
      ticks += number();
      if (d[p] & 128) status = d[p++];
      if (status === 0xff) {
        const type = d[p++];
        const length = number();
        if (type === 0x51) bpm = 6e7 / d.readUIntBE(p, 3);
        p += length;
      } else if (status >= 0xf0) p += number();
      else {
        p++; // the note
        const loud = (status & 0xe0) === 0xc0 ? 0 : d[p++];
        if ((status & 0xf0) === 0x90 && loud >= 30) hits.push({ beat: ticks / perBeat, loud: loud / 127 });
      }
    }
  }
  return { bpm, hits: hits.sort((a, b) => a.beat - b.beat) };
}

/** Part of the beats on which the app was together with the drummer. `bend`: how far the tempo swings up and down. */
function together({ bpm, hits }: Performance, startAt: number, bend: number): number {
  const beats = Math.ceil(hits[hits.length - 1].beat) + 2;
  const tempoAt = (beat: number) => bpm * (1 + bend * Math.sin(beat / 20));
  const times = [0];
  for (let i = 0; i < beats; i++) times.push(times[i] + 60000 / tempoAt(i));
  const timeOf = (beat: number) => times[Math.floor(beat)] + (beat % 1) * (times[Math.floor(beat) + 1] - times[Math.floor(beat)]);

  let now = 0;
  const clock = new InternalClock({ now: () => now });
  clock.startAt(0, bpm * startAt);
  const follower = new TempoFollower({ clock, playing: () => true, pulse: () => 1, onTempo: () => {} });
  let good = 0;
  let counted = 0;
  let beat = 1;
  let last = -Infinity;
  for (const hit of hits) {
    const at = timeOf(hit.beat);
    if (at - last < CLOSEST_HITS_MS) continue;
    last = at;
    for (; times[beat] < at; beat++) {
      now = times[beat];
      follower.tick(now);
      if (beat < FIRST_BEATS) continue;
      counted++;
      if (Math.abs(clock.position(now) - beat) * (60000 / tempoAt(beat)) < TOGETHER_MS) good++;
    }
    now = at + HEARD_AFTER_MS;
    follower.tick(now);
    follower.hit(at, hit.loud);
  }
  return good / counted;
}

const [folder, nth = "1"] = process.argv.slice(2);
if (!folder) throw new Error("Say where the unzipped dataset is");
const files = readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith("_beat_4-4.mid")).sort();
const performances = files.map((f) => readMidi(join(folder, f))).filter((p) => p.hits.at(-1)!.beat >= 48).filter((_, i) => i % Number(nth) === 0);
const CASES: [string, number, number][] = [["steady, right tempo", 1, 0], ["steady, starts 4% slow", 0.96, 0], ["tempo swings 3% up and down", 1, 0.03], ["tempo swings 6% up and down", 1, 0.06]];
console.log(`${performances.length} performances in 4/4 of 12 bars or more`);
for (const [name, startAt, bend] of CASES) {
  const scores = performances.map((p) => together(p, startAt, bend));
  const part = (n: number) => `${Math.round((100 * n) / scores.length)}%`;
  console.log(`${name.padEnd(30)} together on ${part(scores.reduce((a, b) => a + b, 0))} of beats; nearly all the time (90%+) in ${part(scores.filter((s) => s >= 0.9).length)} of performances`);
}

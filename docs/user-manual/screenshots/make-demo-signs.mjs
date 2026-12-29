// Builds a demo sign set (synthetic hand shapes, made in code) so screenshots show a trained
// vocabulary without anyone recording signs. Writes a file the app's "Load file" accepts.
import { writeFileSync } from "node:fs";
// The app is TypeScript, so shoot.mjs runs through vite-node: npm run shots
import { handFeature } from "../../../app/src/core/signs/features.ts";

// ext: [thumb, index, middle, ring, pinky], true = extended
function hand(ext, jitter = 0.006) {
  const j = () => (Math.random() - 0.5) * 2 * jitter;
  const p = (x, y, z = 0) => ({ x: x + j(), y: y + j(), z: z + j() });
  const lm = [p(0.5, 0.8)];
  // thumb
  lm.push(p(0.45, 0.76), p(0.41, 0.71));
  if (ext[0]) lm.push(p(0.37, 0.67), p(0.34, 0.63));
  else lm.push(p(0.44, 0.67), p(0.47, 0.66));
  const bases = [0.44, 0.48, 0.52, 0.56];
  bases.forEach((bx, f) => {
    const by = 0.62 - (f === 1 ? 0.01 : 0);
    lm.push(p(bx, by));
    if (ext[f + 1]) lm.push(p(bx, by - 0.06), p(bx, by - 0.1), p(bx, by - 0.13));
    else lm.push(p(bx, by - 0.03, -0.02), p(bx, by + 0.0, -0.04), p(bx, by + 0.03, -0.03));
  });
  return lm;
}
const samples = (ext, n = 40) => Array.from({ length: n }, () => handFeature(hand(ext), "Right"));
const sign = (id, name, intent, ext) => ({ id, name, intent, variants: [{ id: `${id}v`, samples: samples(ext) }] });

export const signs = [
  { id: "rest", name: "Just playing", intent: { type: "NONE" }, variants: [{ id: "v1", samples: [...samples([false, false, false, false, false], 60), ...samples([true, false, false, false, false], 30)] }] },
  sign("stop", "Stop", { type: "PAUSE" }, [true, true, true, true, true]),
  sign("s1", "One finger", { type: "SET_CHORD", degree: 0 }, [false, true, false, false, false]),
  sign("s2", "Peace", { type: "SET_CHORD", degree: 3 }, [false, true, true, false, false]),
  sign("s3", "Three", { type: "SET_CHORD", degree: 4 }, [false, true, true, true, false]),
  sign("s4", "Rock horns", { type: "SET_CHORD", degree: 5 }, [false, true, false, false, true]),
  sign("s5", "Little finger", { type: "DRONE_TOGGLE" }, [false, false, false, false, true]),
  sign("s6", "Hang loose", { type: "RHYTHM_TOGGLE", pattern: "congas" }, [true, false, false, false, true]),
];
signs.find((s) => s.id === "s2").variants.push({ id: "s2v2", samples: samples([true, true, true, false, false]) });

export function writeDemoSigns(file) {
  writeFileSync(file, JSON.stringify({ kind: "bandmate-vocabulary", version: 3, name: "My signs", signs }));
}

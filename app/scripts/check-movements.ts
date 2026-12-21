// Check every movement in a saved vocabulary file against its own takes and the drumming
// recorded with it, without the app or a camera. For tuning with recordings from the kit:
//   npm run check-movements -- path/to/bandmate-my-signs.json
import { readFileSync } from "node:fs";
import { SignClassifier } from "../src/core/signs/classifier";
import { MotionClassifier } from "../src/core/signs/motion/classifier";
import { checkMovement } from "../src/core/signs/motion/checks";
import { isMovement } from "../src/core/signs/types";
import { parseSigns } from "../src/core/vocab/vocabulary";

const file = process.argv[2];
if (!file) {
  console.error("Usage: npx vite-node scripts/check-movements.ts <vocabulary.json>");
  process.exit(1);
}
const { signs } = parseSigns(JSON.parse(readFileSync(file, "utf8")));
const motion = new MotionClassifier();
const held = new SignClassifier();
motion.setSigns(signs);
held.setSigns(signs);
const t0 = performance.now();
const models = motion.models();
console.log(`${models.length} movements; checked against ${motion.drumming().length} stretches of drumming in ${Math.round(performance.now() - t0)} ms.\n`);
for (const sign of signs) {
  sign.variants.forEach((v, i) => {
    if (!isMovement(v) || !v.takes!.length) return;
    const m = models.find((x) => x.sign.id === sign.id && x.variant === i)!;
    const c = checkMovement(sign, i, motion, held);
    console.log(`${sign.name}${i ? ` (synonym ${i})` : ""}: ${c.recognized}/${c.takes} recognized, limit ${m.limit.toFixed(2)} (own ${m.ownLimit.toFixed(2)}, closest drumming ${m.drummingClosest.toFixed(2)}), drumming hits ${c.drummingHits}`);
    c.advice.forEach((a) => console.log(`  - ${a}`));
  });
}

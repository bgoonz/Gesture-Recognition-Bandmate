// Replay a recording of hands (Settings, "Test my signs", "Save the test to a file") without the
// app or a camera, and count signs caught, signs missed and false triggers.
//   npm run replay-hands -- test.json                      with the signs it was recorded with
//   npm run replay-hands -- test.json --signs signs.json   with another sign set (Train, "Save to file")
//   npm run replay-hands -- test.json --learn 3,5,8        teach the signs from the recording itself, from that many times each
//   npm run replay-hands -- test.json --keep name          keep it as an automated test (recordings/)
//   npm run replay-hands -- --demo                         try the tool on a computer-drawn hand
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { generateHands } from "../src/core/replay/generated";
import { parseHands } from "../src/core/replay/handsFile";
import { checkHands, describeReport, isGood, totalFalse, totalHits, type Report } from "../src/core/replay/replay";
import { CIRCLE, OPEN_UP, SWIPE_OUT, SWIPE_UP } from "../src/core/signs/motion/testing";
import { parseSigns } from "../src/core/vocab/vocabulary";

const { values: o, positionals: [file] } = parseArgs({
  allowPositionals: true,
  options: { signs: { type: "string" }, learn: { type: "string" }, keep: { type: "string" }, demo: { type: "boolean" } },
});
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));
const stop = (why: string): never => {
  console.error(why);
  process.exit(1);
};

if (!file && !o.demo) stop("Which recording? npm run replay-hands -- path/to/test.json (or --demo)");
const rec = o.demo ? generateHands({ moves: { "Swipe out": SWIPE_OUT, "Swipe up": SWIPE_UP, Circle: CIRCLE, "Open up": OPEN_UP }, times: 10, playingSeconds: 60 }) : parseHands(read(file));
const signs = o.signs ? parseSigns(read(o.signs)).signs : undefined;

/** Phase 1 of docs/plans/motion-signs-plan.md: go on if at least four movements are good and playing sets nothing off. */
function verdict(r: Report) {
  const good = r.signs.filter(isGood).length;
  const playing = r.falseTriggers.filter((f) => f.during === "playing").length;
  return `${good} of ${r.signs.length} signs caught at least 9 times in 10, ${r.playingSeconds ? `${playing} false triggers while playing` : "no playing to test against"}.`;
}

const counts = o.learn ? o.learn.split(",").map(Number) : [undefined];
if (counts.some((n) => n !== undefined && !(n >= 1))) stop("--learn takes numbers, such as 3,5,8");
let report!: Report;
for (const learn of counts) {
  if (learn) console.log(`\nTaught from ${learn} times each:`);
  report = checkHands(rec, { signs, learn });
  console.log([...describeReport(report), verdict(report)].join("\n"));
}

if (o.keep) {
  if (o.learn || o.signs) stop("--keep goes with the recording's own signs: leave out --learn and --signs.");
  if (!/^[\w-]+$/.test(o.keep)) stop("Name it with letters, numbers and hyphens only.");
  const to = new URL(`../recordings/${o.keep}.json`, import.meta.url);
  if (existsSync(to)) stop(`recordings/${o.keep}.json is already there.`);
  writeFileSync(to, JSON.stringify({ ...rec, expected: { hits: totalHits(report), falseTriggers: totalFalse(report) } }));
  console.log(`Kept as recordings/${o.keep}.json. npm test now checks it.`);
}

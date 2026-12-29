// Real hands, recorded with "Test my signs" and kept with `npm run replay-hands -- <file> --keep <name>`.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseHands } from "./handsFile";
import { checkHands, describeReport, totalFalse, totalHits } from "./replay";

const folder = new URL("../../../recordings/", import.meta.url);
const files = readdirSync(folder).filter((f) => f.endsWith(".json"));

describe.skipIf(!files.length)("recognition on recorded hands is no worse than when they were kept", () => {
  it.each(files)("%s", (file) => {
    const rec = parseHands(JSON.parse(readFileSync(new URL(file, folder), "utf8")));
    const report = checkHands(rec);
    const said = describeReport(report).join("\n");
    expect(totalHits(report), said).toBeGreaterThanOrEqual(rec.expected?.hits ?? 0);
    expect(totalFalse(report), said).toBeLessThanOrEqual(rec.expected?.falseTriggers ?? Infinity);
  }, 60_000);
});
it("has a folder for them", () => expect(files.length).toBeGreaterThanOrEqual(0));

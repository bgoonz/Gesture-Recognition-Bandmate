import assert from "node:assert/strict";
import { it } from "node:test";
import { flakyTests } from "../lib/checks.mjs";

it("reads the unreliable tests from a Playwright log", () => {
  const log = [
    "  ok 1 smoke.spec.ts:5:1 › opens (2.0s)",
    "  \x1b[33m2 flaky\x1b[39m",
    "\x1b[33m    kazoo.spec.ts:28:1 › layers a loop ──────────\x1b[39m",
    "\x1b[33m    kazoo.spec.ts:91:1 › chord signs join \x1b[39m",
    "  7 passed (4.1m)",
  ].join("\n");
  assert.deepEqual(flakyTests(log), ["kazoo.spec.ts:28:1 › layers a loop", "kazoo.spec.ts:91:1 › chord signs join"]);
  assert.deepEqual(flakyTests("  9 passed (4.1m)"), []);
});

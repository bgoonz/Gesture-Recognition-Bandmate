import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { git, shaOf } from "../lib/repo.mjs";
import { entries, withLock } from "../lib/state.mjs";
import { land, markReady, runTrain } from "../lib/train.mjs";
import { setup, suite } from "./helpers.mjs";

it("won't land if main moved after the test", async (t) => {
  const { repo, commit } = setup(t, { a: { "a.txt": "a" } });
  await runTrain(repo, suite(repo));
  commit({ "new.txt": "n" }, "someone else");
  const before = shaOf(repo, "main");
  assert.throws(() => land(repo), /main has moved/);
  assert.equal(shaOf(repo, "main"), before);
});

it("lands on top of documentation committed after the test", async (t) => {
  const { dir, repo, commit } = setup(t, { a: { "a.txt": "a" } });
  await runTrain(repo, suite(repo));
  commit({ "notes.md": "n" }, "notes");
  land(repo);
  assert.equal(readFileSync(join(dir, "a.txt"), "utf8"), "a");
  assert.equal(readFileSync(join(dir, "notes.md"), "utf8"), "n");
});

it("won't overwrite uncommitted work in the main folder", async (t) => {
  const { dir, repo } = setup(t, { a: { "shared.txt": "A\n" } });
  await runTrain(repo, suite(repo));
  const before = shaOf(repo, "main");
  writeFileSync(join(dir, "shared.txt"), "in progress\n");
  assert.throws(() => land(repo), /uncommitted changes/);
  assert.equal(readFileSync(join(dir, "shared.txt"), "utf8"), "in progress\n");
  assert.equal(shaOf(repo, "main"), before);
});

it("keeps a branch on the list when it was marked again after the run", async (t) => {
  const { dir, repo, commit } = setup(t, { a: { "a.txt": "a" } });
  await runTrain(repo, suite(repo));
  git(dir, "checkout", "-q", "a");
  commit({ "a2.txt": "more" }, "more");
  markReady(repo, "a");
  git(dir, "checkout", "-q", "main");
  land(repo);
  assert.deepEqual(entries(repo).map((e) => e.sha), [shaOf(repo, "a")]);
});

it("runs one train at a time", async (t) => {
  const { repo } = setup(t, {});
  await withLock(repo, () => assert.rejects(withLock(repo, () => {}), /Another merge train/));
  await withLock(repo, () => {});
});

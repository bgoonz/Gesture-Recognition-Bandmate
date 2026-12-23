import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { entries, loadResult } from "../lib/state.mjs";
import { land, runTrain } from "../lib/train.mjs";
import { setup, suite } from "./helpers.mjs";

const heldBranches = (repo) => entries(repo).filter((e) => e.held).map((e) => e.branch);

it("tests several branches once and lands them together", async (t) => {
  const { dir, repo } = setup(t, { a: { "a.txt": "a" }, b: { "b.txt": "b" }, c: { "c.txt": "c" } });
  const { check, calls } = suite(repo);
  const result = await runTrain(repo, { check });
  assert.deepEqual(result.aboard, ["a", "b", "c"]);
  assert.deepEqual(calls, ["all"]);
  land(repo);
  assert.equal(readFileSync(join(dir, "c.txt"), "utf8"), "c");
  assert.deepEqual(entries(repo), []);
});

it("holds the branch that breaks the set, and the rest pass a full run without it", async (t) => {
  const { repo } = setup(t, { a: { "a.txt": "a" }, b: { "b.txt": "b" }, bad: { "bad.txt": "x" }, d: { "d.txt": "d" } });
  const { check, calls } = suite(repo, (files) => files.includes("bad.txt"));
  const result = await runTrain(repo, { check });
  assert.deepEqual(result.aboard, ["a", "b", "d"]);
  assert.deepEqual(heldBranches(repo), ["bad"]);
  assert.equal(calls.at(-1), "all");
});

it("holds the later of two branches that only fail together", async (t) => {
  const { repo } = setup(t, { a: { "a.txt": "a" }, b: { "b.txt": "b" } });
  const { check } = suite(repo, (files) => files.includes("a.txt") && files.includes("b.txt"));
  const result = await runTrain(repo, { check });
  assert.deepEqual(result.aboard, ["a"]);
  assert.match(result.held[0].reason, /together with a/);
});

it("holds a conflicting branch and names the files", async (t) => {
  const { repo } = setup(t, { a: { "shared.txt": "A\n" }, b: { "shared.txt": "B\n" }, c: { "c.txt": "c" } });
  const result = await runTrain(repo, suite(repo));
  assert.deepEqual(result.aboard, ["a", "c"]);
  assert.match(result.held[0].reason, /shared\.txt/);
});

it("lets a branch board after the one it conflicted with is held", async (t) => {
  const { repo } = setup(t, { a: { "shared.txt": "A\n", "bad.txt": "x" }, b: { "shared.txt": "B\n" } });
  const { check } = suite(repo, (files) => files.includes("bad.txt"));
  const result = await runTrain(repo, { check });
  assert.deepEqual(result.aboard, ["b"]);
  assert.deepEqual(heldBranches(repo), ["a"]);
});

it("blames nobody when main itself fails", async (t) => {
  const { repo } = setup(t, { a: { "a.txt": "a" }, b: { "b.txt": "b" } }, { "bad.txt": "x" });
  const { check } = suite(repo, (files) => files.includes("bad.txt"));
  assert.equal((await runTrain(repo, { check })).outcome, "main-broken");
  assert.deepEqual(heldBranches(repo), []);
  assert.equal(loadResult(repo), undefined);
});

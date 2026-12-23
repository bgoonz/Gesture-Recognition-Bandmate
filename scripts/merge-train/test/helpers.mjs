import { execFileSync } from "node:child_process";
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { git, openRepo } from "../lib/repo.mjs";
import { markReady } from "../lib/train.mjs";

/** One commit in git's fast-import format. */
function commitText(branch, files, from) {
  const data = (text) => `data ${Buffer.byteLength(text)}\n${text}\n`;
  const changes = Object.entries(files).map(([file, content]) => `M 100644 inline ${file}\n${data(content)}`);
  return `commit refs/heads/${branch}\ncommitter Test <test@example.com> 0 +0000\n${data(branch)}${from ? `from ${from}\n` : ""}${changes.join("")}\n`;
}

/**
 * A throwaway repo with every branch marked ready. A branch is { file: content } on top of main.
 * All commits are made in one git call, because starting git is slow on Windows.
 */
export function setup(t, branches, base = {}) {
  const dir = mkdtempSync(join(tmpdir(), "merge-train-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  git(dir, "init", "-q", "-b", "main");
  appendFileSync(join(dir, ".git", "config"), "[user]\n\tname = Test\n\temail = test@example.com\n[core]\n\tautocrlf = false\n\tfsmonitor = false\n");
  const main = commitText("main", { ".gitignore": ".worktrees/\n", "shared.txt": "one\n", ...base });
  const rest = Object.entries(branches).map(([branch, files]) => commitText(branch, files, "refs/heads/main"));
  execFileSync("git", ["fast-import", "--quiet"], { cwd: dir, input: main + rest.join("") });
  git(dir, "reset", "-q", "--hard");
  const repo = openRepo(dir);
  for (const branch of Object.keys(branches)) markReady(repo, branch);

  const commit = (files, message) => {
    for (const [file, content] of Object.entries(files)) writeFileSync(join(dir, file), content);
    git(dir, "add", ".");
    git(dir, "commit", "-qm", message);
  };
  return { dir, repo, commit };
}

/** A stand-in for the real suite: fails when `isBad(files in the commit)`. Records each call. */
export function suite(repo, isBad = () => false) {
  const calls = [];
  const check = async (sha, names) => {
    calls.push(names ?? "all");
    const files = git(repo.root, "ls-tree", "-r", "--name-only", sha).split("\n");
    return { failed: isBad(files) ? [{ name: "unit", log: "unit.log" }] : [] };
  };
  return { check, calls };
}

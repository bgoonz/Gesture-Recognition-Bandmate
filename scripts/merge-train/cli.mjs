// Merge train: merges the branches that are ready together and tests them once, as a set.
// How to use it: docs/guides/merge-train.md
import { constants, setPriority } from "node:os";
import { createChecker } from "./lib/checks.mjs";
import { git, openRepo, shaOf, short, unmergedBranches } from "./lib/repo.mjs";
import { entries, loadResult, removeEntry, withLock } from "./lib/state.mjs";
import { land, mainOutgrew, markReady, runTrain } from "./lib/train.mjs";

const USAGE = `Usage: node scripts/merge-train/cli.mjs <command>
  status            what is ready, held, or still being worked on
  ready [branch]    mark a branch (default: the current one) ready at its latest commit
  unready [branch]  take it off again
  run               merge the ready branches together and run the full suite once
                    (--skip-browser-tests leaves those out, to run after landing)
  land              move local main to the combination that passed (never pushes)`;

const say = (line) => console.log(line);

/** Says so when a branch is no longer at the commit that was marked. */
function drift(repo, { branch, sha }) {
  try {
    return shaOf(repo, `refs/heads/${branch}`) === sha ? "" : " (has newer commits; mark it again to include them)";
  } catch {
    return " (the branch was deleted)";
  }
}

function section(title, lines) {
  say(title);
  for (const line of lines.length ? lines : ["none"]) say(`  ${line}`);
}

function status(repo) {
  const marked = entries(repo);
  const label = (e) => `${e.branch} ${short(e.sha)}`;
  section("Ready:", marked.filter((e) => !e.held).map((e) => label(e) + drift(repo, e)));
  section(
    "Held (fix, then mark ready again):",
    marked.filter((e) => e.held).map((e) => `${label(e)}: ${e.held.reason}${drift(repo, e)}${e.held.log ? `\n    log: ${e.held.log}` : ""}`),
  );
  section(
    "Not marked:",
    unmergedBranches(repo)
      .filter((b) => !marked.some((e) => e.branch === b.branch))
      .map((b) => `${b.branch}, ${b.ahead} commit(s) ahead of main${b.uncommitted ? ", uncommitted changes" : ""}`),
  );
  const tested = loadResult(repo);
  if (tested) {
    const stale = mainOutgrew(repo, tested.base) ? " (main has moved; run again)" : "";
    say(`Tested and waiting to land: ${tested.aboard.map((a) => a.branch).join(", ")}${stale}`);
  }
}

async function run(repo, skip) {
  // Everything the train starts inherits this, so a run doesn't make the app stutter on this PC.
  setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
  const result = await runTrain(repo, { check: createChecker(repo, say, skip), say });
  if (skip.length) say(`Skipped: ${skip.join(", ")}. Run them after landing.`);
  if (result.outcome === "passed") say(`Passed: ${result.aboard.join(", ")}. Next: node scripts/merge-train/cli.mjs land`);
  if (result.outcome === "empty") say("No branch could board.");
  if (result.outcome === "main-broken") {
    say(`main itself fails (${result.failed.map((f) => f.name).join(", ")}), so no branch was blamed. Fix main first. Log: ${result.failed[0].log}`);
    process.exitCode = 1;
  }
}

function landTested(repo) {
  const result = land(repo);
  say(`main is now ${short(result.head)}, with ${result.aboard.map((a) => a.branch).join(", ")}. Not pushed.`);
  if (result.dependenciesChanged) say("Packages changed: run npm install in app/.");
}

async function main([command, name]) {
  const repo = openRepo(process.cwd());
  const branch = () => name ?? git(process.cwd(), "symbolic-ref", "--short", "HEAD");
  switch (command) {
    case "status":
      return status(repo);
    case "ready": {
      const entry = markReady(repo, branch());
      return say(`${entry.branch} is ready at ${short(entry.sha)}.`);
    }
    case "unready":
      return removeEntry(repo, branch());
    case "run":
      return withLock(repo, () => run(repo, name === "--skip-browser-tests" ? ["browser tests"] : []));
    case "land":
      return withLock(repo, () => landTested(repo));
    default:
      say(USAGE);
      process.exitCode = 1;
  }
}

main(process.argv.slice(2)).catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});

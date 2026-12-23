// The train itself. It gathers the branches marked ready, merges them onto main in a separate
// worktree, and checks the combination once. Only a combination that passed can land.
import { MAIN, checkoutTrain, git, gitOk, isIn, shaOf, short, worktrees } from "./repo.mjs";
import { clearResult, entries, loadResult, removeEntry, saveEntry, saveResult, updateIfSame } from "./state.mjs";

export function markReady(repo, branch) {
  if (branch === MAIN) throw new Error("main can't board the train; mark a branch.");
  const sha = shaOf(repo, `refs/heads/${branch}`);
  if (isIn(repo, sha, MAIN)) throw new Error(`${branch} has nothing that main doesn't already have.`);
  const entry = { branch, sha, readyAt: new Date().toISOString() };
  saveEntry(repo, entry);
  return entry;
}

/** Merges each entry onto base, in order, skipping the ones that conflict. */
function assemble(repo, base, passengers) {
  checkoutTrain(repo, base);
  const aboard = [];
  const conflicted = [];
  for (const entry of passengers) {
    try {
      git(repo.trainDir, "merge", "--no-ff", "-m", `Merge branch '${entry.branch}'`, entry.sha);
      aboard.push({ entry, head: git(repo.trainDir, "rev-parse", "HEAD") });
    } catch (e) {
      const files = git(repo.trainDir, "diff", "--name-only", "--diff-filter=U").split(/\r?\n/).filter(Boolean);
      if (!files.length) throw e; // not a conflict, so not the branch's fault
      git(repo.trainDir, "merge", "--abort");
      conflicted.push({ entry, files, after: aboard.map((a) => a.entry.branch) });
    }
  }
  return { aboard, conflicted };
}

/**
 * Finds the first branch whose arrival makes a failing check fail, by halving. Reruns only the
 * checks that failed. Returns its index in `aboard`, or -1 when main fails without any of them.
 */
async function findCulprit(base, aboard, names, check) {
  let good = -1; // main alone: assumed good, and confirmed below if the search ends there
  let bad = aboard.length - 1; // the whole set: known to fail
  while (bad - good > 1) {
    const middle = Math.floor((good + bad) / 2);
    if ((await check(aboard[middle].head, names)).failed.length) bad = middle;
    else good = middle;
  }
  if (bad === 0 && (await check(base, names)).failed.length) return -1;
  return bad;
}

const alongside = (names) => (names.length ? ` together with ${names.join(", ")}` : "");

/**
 * Runs one train. `check(sha, names?)` runs the checks (all, or just the named ones) on a commit
 * and resolves to { failed: [{ name, log }] }. A branch that breaks the combination is held and
 * the rest carry on without it. Nothing lands here: see `land`.
 */
export async function runTrain(repo, { check, say = () => {} }) {
  clearResult(repo);
  const base = shaOf(repo, MAIN);
  let passengers = [];
  for (const entry of entries(repo)) {
    if (isIn(repo, entry.sha, base)) removeEntry(repo, entry.branch);
    else if (!entry.held) passengers.push(entry);
  }

  const held = [];
  const hold = (entry, reason, log) => {
    held.push({ branch: entry.branch, reason, log });
    updateIfSame(repo, entry, (current) => saveEntry(repo, { ...current, held: { reason, log } }));
    say(`Held ${entry.branch}: ${reason}`);
  };

  for (;;) {
    const { aboard, conflicted } = assemble(repo, base, passengers);
    if (aboard.length) {
      const head = aboard.at(-1).head;
      say(`Checking ${aboard.map((a) => a.entry.branch).join(" + ")} on main ${short(base)}`);
      const { failed } = await check(head);
      if (failed.length) {
        const names = failed.map((f) => f.name);
        say(`Failed: ${names.join(", ")}. Looking for the branch behind it.`);
        const index = await findCulprit(base, aboard, names, check);
        if (index < 0) return { outcome: "main-broken", failed, held };
        const before = aboard.slice(0, index).map((a) => a.entry.branch);
        hold(aboard[index].entry, `${names.join(", ")} failed once merged with main${alongside(before)}`, failed[0].log);
        passengers = passengers.filter((p) => p !== aboard[index].entry);
        continue; // a branch that only conflicted with the held one gets another try
      }
      saveResult(repo, { base, head, aboard: aboard.map(({ entry }) => ({ branch: entry.branch, sha: entry.sha })) });
    }
    for (const { entry, files, after } of conflicted) hold(entry, `conflicts with main${alongside(after)} in ${files.join(", ")}`);
    return { outcome: aboard.length ? "passed" : "empty", aboard: aboard.map((a) => a.entry.branch), held };
  }
}

/** True if main gained anything but documentation since `base`, so a test on `base` no longer counts. */
export function mainOutgrew(repo, base) {
  if (!isIn(repo, base, MAIN)) return true;
  const changed = git(repo.root, "diff", "--name-only", base, MAIN).split(/\r?\n/).filter(Boolean);
  return changed.some((file) => !/^docs\/|\.md$/.test(file));
}

/** Joins the tested combination with documentation committed on main since the test. */
function joinWithMain(repo, result, main) {
  checkoutTrain(repo, main);
  if (!gitOk(repo.trainDir, "merge", "--no-ff", "-m", `Merge ${result.aboard.map((a) => a.branch).join(", ")}`, result.head)) {
    checkoutTrain(repo, main);
    throw new Error("Documentation committed on main since the test conflicts with the train. Run the train again.");
  }
  return git(repo.trainDir, "rev-parse", "HEAD");
}

/** Moves local main to the tested combination, if main's code is still what it was. Never pushes. */
export function land(repo) {
  const result = loadResult(repo);
  if (!result) throw new Error("Nothing tested is waiting to land. Run the train first.");
  const main = shaOf(repo, MAIN);
  if (mainOutgrew(repo, result.base)) throw new Error("main has moved since the train was tested. Run the train again.");
  const head = main === result.base ? result.head : joinWithMain(repo, result, main);
  const checkout = worktrees(repo).find((t) => t.branch === MAIN);
  if (checkout) {
    // Refuses, changing nothing, if someone's uncommitted edits in that folder are in the way.
    if (!gitOk(checkout.path, "merge", "--ff-only", head)) {
      throw new Error(`Could not update main in ${checkout.path}. Most likely uncommitted changes there touch the same files; commit those first.`);
    }
  } else git(repo.root, "update-ref", `refs/heads/${MAIN}`, head, main);
  for (const entry of result.aboard) updateIfSame(repo, entry, () => removeEntry(repo, entry.branch));
  clearResult(repo);
  const dependenciesChanged = git(repo.root, "diff", "--name-only", main, head, "--", "app/package-lock.json") !== "";
  return { ...result, head, dependenciesChanged };
}

// Git access for the merge train. Every worktree of the repo shares one .git folder, so the
// train keeps its state there (.git/merge-train): all threads see it and none of it is committed.
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

export const MAIN = "main";

export function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 }).trim();
}

/** True if the git command exits 0. */
export function gitOk(cwd, ...args) {
  try {
    git(cwd, ...args);
    return true;
  } catch {
    return false;
  }
}

export function openRepo(cwd) {
  const gitDir = resolve(cwd, git(cwd, "rev-parse", "--git-common-dir"));
  const root = dirname(gitDir);
  const stateDir = join(gitDir, "merge-train");
  mkdirSync(join(stateDir, "branches"), { recursive: true });
  return { root, stateDir, trainDir: join(root, ".worktrees", "train") };
}

export const shaOf = (repo, ref) => git(repo.root, "rev-parse", "--verify", `${ref}^{commit}`);
export const isIn = (repo, sha, ref) => gitOk(repo.root, "merge-base", "--is-ancestor", sha, ref);
export const short = (sha) => sha.slice(0, 7);

/** Checked-out worktrees: [{ path, branch }] (branch is undefined when detached). */
export function worktrees(repo) {
  return git(repo.root, "worktree", "list", "--porcelain")
    .split(/\r?\n\r?\n/)
    .map((block) => ({
      path: /^worktree (.+)$/m.exec(block)?.[1],
      branch: /^branch refs\/heads\/(.+)$/m.exec(block)?.[1],
    }));
}

/** Local branches with work that main doesn't have: [{ branch, ahead, uncommitted }]. */
export function unmergedBranches(repo) {
  const trees = worktrees(repo);
  return git(repo.root, "for-each-ref", "--no-merged", MAIN, "--format=%(refname:short)", "refs/heads")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((branch) => {
      const tree = trees.find((t) => t.branch === branch);
      return {
        branch,
        ahead: Number(git(repo.root, "rev-list", "--count", `${MAIN}..refs/heads/${branch}`)),
        uncommitted: tree ? git(tree.path, "status", "--porcelain") !== "" : false,
      };
    });
}

/** Puts the train's own worktree on exactly this commit. It is disposable: nobody works in it. */
export function checkoutTrain(repo, sha) {
  if (!worktrees(repo).some((t) => resolve(t.path) === resolve(repo.trainDir))) {
    git(repo.root, "worktree", "add", "-q", "--detach", repo.trainDir, sha);
    return;
  }
  git(repo.trainDir, "checkout", "-q", "--force", "--detach", sha);
  git(repo.trainDir, "clean", "-fdq"); // keeps git-ignored files: node_modules and fetched assets
}

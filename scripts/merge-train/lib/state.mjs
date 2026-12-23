// What the train remembers: one file per branch (so threads can mark branches at the same time
// without overwriting each other), the last tested result, and a lock.
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const fileFor = (repo, branch) => join(repo.stateDir, "branches", `${encodeURIComponent(branch)}.json`);
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const write = (file, value) => writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);

/** Entry: { branch, sha, readyAt, held?: { reason, log? } }. Earliest first. */
export function entries(repo) {
  return readdirSync(join(repo.stateDir, "branches"))
    .filter((f) => f.endsWith(".json"))
    .map((f) => read(join(repo.stateDir, "branches", f)))
    .sort((a, b) => a.readyAt.localeCompare(b.readyAt) || a.branch.localeCompare(b.branch));
}

export const saveEntry = (repo, entry) => write(fileFor(repo, entry.branch), entry);
export const removeEntry = (repo, branch) => rmSync(fileFor(repo, branch), { force: true });

/** Applies a change only if the branch wasn't marked again with a newer commit meanwhile. */
export function updateIfSame(repo, entry, change) {
  const current = entries(repo).find((e) => e.branch === entry.branch);
  if (current?.sha === entry.sha) change(current);
}

/** Result: { base, head, aboard: [{ branch, sha }] }, a combination that passed every check. */
export const saveResult = (repo, result) => write(join(repo.stateDir, "tested.json"), result);
export const clearResult = (repo) => rmSync(join(repo.stateDir, "tested.json"), { force: true });
export function loadResult(repo) {
  try {
    return read(join(repo.stateDir, "tested.json"));
  } catch (e) {
    if (e.code === "ENOENT") return undefined;
    throw e;
  }
}

function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
}

/** Runs `work` while holding the lock, so two trains can't run or land at once. */
export async function withLock(repo, work) {
  const lock = join(repo.stateDir, "lock");
  const take = () => writeFileSync(lock, String(process.pid), { flag: "wx" });
  try {
    take();
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
    const pid = Number(readFileSync(lock, "utf8"));
    if (isRunning(pid)) throw new Error(`Another merge train is running (process ${pid}).`);
    rmSync(lock); // left behind by a train that was stopped
    take();
  }
  try {
    return await work();
  } finally {
    rmSync(lock, { force: true });
  }
}

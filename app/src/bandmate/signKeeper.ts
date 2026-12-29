// Looks after the player's signs, so that nothing recorded is lost by a slip: undo for what was
// removed by hand, earlier versions to restore, and when to suggest saving a file.
import { describeLibrary, withBackup, type Backup } from "../core/vocab/backups";
import { putBack } from "../core/vocab/restore";
import { withBuiltIns, type Library } from "../core/vocab/vocabulary";
import type { Sign } from "../core/signs/types";
import { kvGet, kvSet, loadJson, saveJson } from "../services/storage";
import { useAppStore } from "../state/store";
import type { Bandmate } from "./Bandmate";

const BACKUPS_KEY = "bandmate.backups.v1";
const NOT_IN_FILE_KEY = "bandmate.notInFile.v1";
/** How many removals can be undone. */
const UNDO_LIMIT = 20;

export class SignKeeper {
  private backups: readonly Backup[] = [];
  /** What is stored was read, so writing can't replace backups that couldn't be read just now. */
  private readable = false;
  private readonly undoable = new Map<number, { before: Library; after: Library }>();
  private lastId = 0;

  constructor(private readonly app: Bandmate) {}

  /** At start-up: read the backups, and keep the signs as they are now. */
  async load(library: Library) {
    useAppStore.setState({ notInFile: loadJson<string[]>(NOT_IN_FILE_KEY) ?? [] });
    try {
      this.backups = (await kvGet<Backup[]>(BACKUPS_KEY)) ?? [];
      this.readable = true;
    } catch (e) {
      this.app.info(`Could not read the earlier versions of your signs: ${(e as Error).message}`);
    }
    this.keep(library);
    this.publish();
  }

  /** Keep this version, unless the newest backup already has all of it. */
  private keep(library: Library) {
    const next = withBackup(this.backups, library, Date.now());
    if (next === this.backups) return;
    this.backups = next;
    this.publish();
    if (this.readable) kvSet(BACKUPS_KEY, next).catch((e) => this.app.info(`Could not back up your signs: ${e.message}`));
  }

  private publish() {
    useAppStore.setState({ signVersions: this.backups.map(({ id, at, library }) => ({ id, at, summary: describeLibrary(library) })) });
  }

  private say(text: string, undo: boolean): number {
    const id = ++this.lastId;
    useAppStore.setState((s) => ({ removals: [...s.removals, { id, text, undo }].slice(-UNDO_LIMIT) }));
    return id;
  }

  /** Something was removed by hand. */
  removed(text: string, before: Library, after: Library) {
    this.keep(before);
    this.undoable.set(this.say(text, true), { before, after });
    this.undoable.delete(this.lastId - UNDO_LIMIT);
  }

  undo(id: number) {
    const change = this.undoable.get(id);
    this.dismiss(id);
    if (change) this.app.commitLibrary(putBack(useAppStore.getState().library, change.before, change.after));
  }

  dismiss(id: number) {
    this.undoable.delete(id);
    useAppStore.setState((s) => ({ removals: s.removals.filter((r) => r.id !== id) }));
  }

  restore(id: string): boolean {
    const backup = this.backups.find((b) => b.id === id);
    if (!backup) return false;
    this.keep(useAppStore.getState().library);
    this.app.commitLibrary(withBuiltIns(backup.library));
    this.say("Restored. What you had until now is still under earlier versions.", false);
    return true;
  }

  recorded(signId: string) {
    this.setNotInFile([...new Set([...useAppStore.getState().notInFile, signId])]);
  }

  /** These signs were saved to a file, or the player doesn't want to now. */
  inFile(signs: readonly Sign[]) {
    this.setNotInFile(useAppStore.getState().notInFile.filter((id) => !signs.some((s) => s.id === id)));
  }

  private setNotInFile(notInFile: string[]) {
    useAppStore.setState({ notInFile });
    saveJson(NOT_IN_FILE_KEY, notInFile);
  }
}

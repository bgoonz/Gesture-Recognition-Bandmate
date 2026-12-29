// The link between the app and an account: signing in, and saving in the background. It only works
// between playing, and the app never waits for it.
import { itemKeys } from "../core/sync/saved";
import { AccountError, newMemory, sync, type Memory, type Outcome } from "../core/sync/syncer";
import { AccountApi, inWords } from "../services/accountApi";
import { kvGet, kvSet } from "../services/storage";
import { useAppStore, type AccountView, type AppState } from "../state/store";
import type { Bandmate } from "./Bandmate";

const MEMORY_KEY = "bandmate.sync.v1";
/** After a change, wait for the next ones. */
const SETTLE_MS = 3000;
/** Coming back to the window looks for changes from elsewhere, at most this often. */
const LOOK_AGAIN_MS = 30_000;
const RETRY_MS = 60_000;

const SAVING = "Saving to your account…";
const SIGN_IN_FAILED: Record<string, string> = {
  "not-allowed": "That GitHub account isn't on this server's list. Ask whoever runs it to add you.",
  cancelled: "Sign-in was cancelled.",
  github: "GitHub didn't confirm who you are. Try again.",
  offline: "Bandmate's server can't be reached. Try again later.",
};

const names = (list: string[]) => [...new Set(list)].map((n) => `“${n}”`).join(", ");

export function describeOutcome({ keptBoth, tooBig }: Outcome): Pick<AccountView, "note" | "error"> {
  const both = keptBoth.length ? `${names(keptBoth)} changed on two computers, so you now have both versions. ` : "";
  if (tooBig.length) return { note: `${both}There is no room in your account for ${names(tooBig)}. That stays safe on this computer.`, error: true };
  return { note: `${both}Everything is saved to your account.`, error: false };
}

export class Account {
  private memory: Memory | null = null;
  /** This tab does the saving. Two at once could undo each other's changes. */
  private letGo: (() => void) | null = null;
  private changed = true;
  private running = false;
  private applying = false;
  private lastRun = -Infinity;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private stopWatching = () => {};
  private disposed = false;

  constructor(
    private readonly app: Bandmate,
    readonly api: AccountApi,
  ) {
    api.onSignedOut = () => this.show({ note: "You were signed out. Sign in again to keep saving to your account.", error: true });
  }

  /** Kazoo can ask the AI through the account. */
  get hasAI() {
    return !!this.api.session?.ai;
  }

  private show(view: Partial<Omit<AccountView, "name">> = {}) {
    const { account } = useAppStore.getState();
    useAppStore.setState({ account: { note: "", error: false, ...account, ...view, name: this.api.session?.name ?? null } });
    this.app.checkAI();
  }

  /** Called once the app has loaded what is saved here. */
  async start() {
    this.show();
    this.stopWatching = useAppStore.subscribe((now, before) => this.watch(now, before));
    addEventListener("online", this.online);
    document.addEventListener("visibilitychange", this.look);
    this.memory = (await kvGet<Memory>(MEMORY_KEY).catch(() => undefined)) ?? null;
    try {
      if (await this.api.finishSignIn()) this.app.showSettings(true);
    } catch (e) {
      this.app.showSettings(true);
      this.show({ note: SIGN_IN_FAILED[e instanceof AccountError ? e.code : ""] ?? "Signing in didn't work. Try again.", error: true });
    }
    await this.claim();
    if (this.disposed) return this.letGo?.();
    if (!this.letGo && this.api.session) this.show({ note: "Bandmate is open in another tab, which does the saving. Close it and reload this one to save from here." });
    this.soon(0);
  }

  dispose() {
    this.disposed = true;
    clearTimeout(this.timer);
    this.stopWatching();
    removeEventListener("online", this.online);
    document.removeEventListener("visibilitychange", this.look);
    this.api.cancel();
    this.letGo?.();
  }

  signIn() {
    this.show({ note: "Opening GitHub…", error: false });
    // This leaves the page, so what was just changed has to be stored first.
    this.app.storeSaved().then(() => this.api.signIn()).catch((e: Error) => this.show({ note: `Signing in didn't work: ${e.message}`, error: true }));
  }

  async signOut() {
    clearTimeout(this.timer);
    const done = this.api.signOut();
    this.show({ note: "Signed out. Your signs are still on this computer.", error: false });
    await done;
  }

  private claim(): Promise<void> {
    return new Promise((resolve) => {
      // A page that is just being reloaded needs a moment to let go.
      navigator.locks
        .request("bandmate.sync", { signal: AbortSignal.timeout(2000) }, () => new Promise<void>((letGo) => {
          this.letGo = letGo;
          resolve();
        }))
        .catch(() => resolve());
    });
  }

  private watch(now: AppState, before: AppState) {
    if (now.library !== before.library || now.sections !== before.sections || now.keptParts !== before.keptParts || now.settings !== before.settings) {
      if (this.applying) return;
      this.noteDeleted(now, before);
      this.changed = true;
      if (this.api.session && this.letGo) this.show({ note: SAVING, error: false });
      this.soon();
    } else if (now.mode !== before.mode || now.phase !== before.phase || now.now !== before.now || now.recording !== before.recording || now.soundcheck !== before.soundcheck || now.firstRun !== before.firstRun) {
      if (this.running && !this.app.free) this.api.cancel(); // playing comes first
      else if (this.changed) this.soon();
    }
  }

  /** Only what the player deletes here is deleted from the account. */
  private noteDeleted(now: AppState, before: AppState) {
    if (!this.memory) return;
    const keys = (s: AppState) => itemKeys({ library: s.library, sections: s.sections, parts: s.keptParts });
    const left = new Set(keys(now));
    const deleted = keys(before).filter((key) => !left.has(key));
    if (!deleted.length) return;
    this.memory.deleted.push(...deleted);
    void this.remember(this.memory);
  }

  private remember = (memory: Memory) => kvSet(MEMORY_KEY, memory);

  private readonly look = () => {
    if (document.hidden || performance.now() - this.lastRun < LOOK_AGAIN_MS) return;
    this.changed = true;
    this.soon(0);
  };

  private readonly online = () => {
    if (this.changed) this.soon(0);
  };

  private soon(ms = SETTLE_MS) {
    clearTimeout(this.timer);
    if (this.api.session && this.letGo && !this.disposed) this.timer = setTimeout(() => void this.run(), ms);
  }

  private async run() {
    const { app, api } = this;
    if (this.running || !api.session || !app.free) return; // watch() tries again when that changes
    if (this.memory?.user !== api.session.id) this.memory = newMemory(api.session.id);
    this.running = true;
    let wait = SETTLE_MS;
    this.changed = false;
    this.lastRun = performance.now();
    this.show({ note: SAVING, error: false });
    try {
      const outcome = await sync(api, {
        saved: () => app.saved(),
        free: () => app.free && !!api.session && !this.disposed,
        store: () => app.storeSaved(),
        replace: (saved) => {
          this.applying = true;
          try {
            return app.replaceSaved(saved);
          } finally {
            this.applying = false;
          }
        },
        remember: this.remember,
      }, this.memory);
      if (outcome.finished) this.show(describeOutcome(outcome));
      else this.changed = true;
    } catch (e) {
      this.changed = true;
      wait = RETRY_MS;
      // Signing out, on purpose or not, has said so already.
      if (api.session && (e as Error).name !== "AbortError") this.show({ note: `Not saved to your account yet: ${inWords(e)}. Everything is safe on this computer.`, error: true });
    } finally {
      this.running = false;
      if (this.changed && app.free) this.soon(wait);
    }
  }
}

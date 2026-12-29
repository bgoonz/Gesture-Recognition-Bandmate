// Keeps the app on this computer: starts the service worker, says whether it can open with no
// internet and whether a newer version is waiting, and offers the browser's "install".
import { Shelf, SHELF } from "../core/offline/shelf";
import { installed } from "./platform";

export interface OfflineState {
  /** off: a development copy, a browser that can't, or the installed app, which has all its files inside. */
  state: "off" | "saving" | "ready" | "failed";
  /** A newer version is on this computer, not in use yet. */
  update: boolean;
  /** The browser can install the app now. */
  canInstall: boolean;
}

interface InstallEvent extends Event {
  prompt(): Promise<unknown>;
}

/** Every open window holds this lock, so an update can tell whether it is alone. */
const OPEN_WINDOW = "bandmate-window";

export class OfflineApp {
  private now: OfflineState = { state: "off", update: false, canInstall: false };
  private installer: InstallEvent | null = null;
  private readonly supported = import.meta.env.PROD && !installed && "serviceWorker" in navigator && "caches" in window && location.protocol.startsWith("http");

  constructor(private readonly onChange: (s: OfflineState) => void) {}

  private set(patch: Partial<OfflineState>) {
    this.now = { ...this.now, ...patch };
    this.onChange(this.now);
  }

  private shelf = async () => new Shelf(await caches.open(SHELF), new URL(import.meta.env.BASE_URL, location.href).href);

  async start() {
    if (!this.supported) return;
    addEventListener("beforeinstallprompt", (e) => {
      e.preventDefault(); // no banner from the browser: the button is in Soundcheck
      this.installer = e as InstallEvent;
      this.set({ canInstall: true });
    });
    addEventListener("appinstalled", () => this.set({ canInstall: false }));
    void navigator.locks?.request(OPEN_WINDOW, { mode: "shared" }, () => new Promise(() => {})); // held until the window closes
    void navigator.storage?.persist?.(); // signs too: the browser won't clear them to make room
    this.set({ state: "saving" });
    try {
      const registration = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: "none" });
      const watch = (w: ServiceWorker | null) => w?.addEventListener("statechange", () => void this.look(w.state === "redundant"));
      watch(registration.installing);
      registration.addEventListener("updatefound", () => watch(registration.installing));
      await this.look(false);
    } catch (e) {
      console.warn("The app can't be kept for use without internet", e);
      await this.look(true);
    }
  }

  private async look(failed: boolean) {
    const shelf = await this.shelf();
    const ready = !!(await shelf.inUse());
    this.set({ state: ready ? "ready" : failed ? "failed" : "saving", update: !!(await shelf.waiting()) });
  }

  /** Switch to the waiting version and open it. False if another window is still using this one. */
  async update(): Promise<boolean> {
    const open = (await navigator.locks?.query())?.held?.filter((l) => l.name === OPEN_WINDOW).length ?? 1;
    if (open > 1) return false;
    if (await (await this.shelf()).useWaiting()) location.reload();
    return true;
  }

  async install() {
    await this.installer?.prompt();
    this.installer = null; // it can be asked once
    this.set({ canInstall: false });
  }
}

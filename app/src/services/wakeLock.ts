// Keeps the screen on while playing: nobody touches the keyboard for a whole song, and a laptop
// that dims also stops the camera. The browser drops the lock whenever the page is hidden, so
// hold() is called again when it comes back.
export class ScreenAwake {
  private lock: WakeLockSentinel | null = null;
  private wanted = false;
  private asking = false;

  /** `onChange` hears whether the screen is being kept on. */
  constructor(private readonly onChange: (kept: boolean) => void) {}

  async hold() {
    this.wanted = true;
    if (this.asking || (this.lock && !this.lock.released) || document.hidden) return;
    this.asking = true;
    try {
      this.lock = await navigator.wakeLock.request("screen");
      if (!this.wanted) this.release();
      this.onChange(true);
    } catch {
      if (!document.hidden) this.onChange(false); // no support, or the battery saver said no
    } finally {
      this.asking = false;
    }
  }

  release() {
    this.wanted = false;
    void this.lock?.release();
    this.lock = null;
  }
}

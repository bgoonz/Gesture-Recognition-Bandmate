// Foot switches, pads and pedals: listens to the ports they are on, and stops everything or
// talks to Kazoo (core/midi/switches.ts decides which).
import { SwitchBoard, type Switch, type SwitchRole } from "../core/midi/switches";
import { useAppStore } from "../state/store";
import type { Bandmate } from "./Bandmate";

export class FootSwitches {
  private readonly board: SwitchBoard;
  /** Ports that were there the last time they were counted. */
  private connected = new Set<string>();

  constructor(private readonly app: Bandmate) {
    this.board = new SwitchBoard({
      switches: () => app.settings.switches,
      panic: () => {
        app.soundcheck.pressed("panic");
        app.panic();
      },
      talk: (on) => {
        if (!on) return app.releaseToTalk("switch");
        app.soundcheck.pressed("talk");
        app.pressToTalk("switch");
      },
      learned: (switches) => {
        useAppStore.setState({ learningSwitch: null });
        app.updateSettings({ switches });
        this.listen();
      },
      now: () => performance.now(),
    });
  }

  /** The next press of anything becomes this switch. */
  async learn(role: SwitchRole) {
    this.board.learning = role;
    useAppStore.setState({ learningSwitch: role });
    await this.app.openMidi(); // before Start, the ports aren't known yet
    this.listen();
  }

  cancel(): boolean {
    if (!this.board.learning) return false;
    this.board.learning = null;
    useAppStore.setState({ learningSwitch: null });
    this.listen();
    return true;
  }

  forget(role: SwitchRole) {
    this.app.updateSettings({ switches: { ...this.app.settings.switches, [role]: null } });
    this.listen();
  }

  /**
   * Listen to the ports in use, and to all of them only while a switch is being chosen: on Windows
   * a port that is open here can't be used by another program.
   */
  listen() {
    const { midi, settings } = this.app;
    const now = new Set(midi.inputs().map((p) => p.name).filter((n) => midi.input(n)));
    this.board.letGo((s) => s.kind === "midi" && this.connected.has(s.port) && !now.has(s.port));
    this.connected = now;
    const ours = Object.values(settings.switches).flatMap((s: Switch | null) => (s?.kind === "midi" ? [s.port] : []));
    const ports = this.board.learning ? [...now] : ours;
    // What the app sends to Logic can come back in on the same bus.
    midi.listen(ports.filter((n) => n !== settings.midiOut), (port, data) => this.board.midi(port, data));
  }

  key(e: KeyboardEvent, down: boolean): boolean {
    const typing = down && !this.board.learning && e.key.length === 1 && e.target instanceof HTMLElement && e.target.matches("input:not([type=checkbox], [type=range]), textarea");
    return !typing && this.board.key(e.code, down);
  }

  /** The window lost the keyboard, so a key's release won't be seen. */
  keyboardGone() {
    this.board.letGo((s) => s.kind === "key");
  }
}

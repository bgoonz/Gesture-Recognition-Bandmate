// Web MIDI: the output to the DAW ("Bandmate" IAC bus on the Mac) and the DAW's clock input
// ("Bandmate Clock"). Ports are remembered by name, so they come back after a replug.
// Web MIDI needs Chrome or Edge (Safari has none). The desktop app brings its own (native/).
import { installed } from "./platform";
import { WorkerTicker } from "./ticker";

export interface PortInfo {
  id: string;
  name: string;
}

/** Loaded only when needed: the website has no use for it. */
async function openInstalled(): Promise<MIDIAccess> {
  const [{ openNativeMidi }, { midiBridge }] = await Promise.all([import("./native/midiAccess"), import("./native/bridge")]);
  return openNativeMidi({ bridge: midiBridge, ticker: (ms) => new WorkerTicker(ms) });
}

export class MidiPorts {
  access: MIDIAccess | null = null;
  supported = installed || (typeof navigator !== "undefined" && "requestMIDIAccess" in navigator);
  onChange: (() => void) | null = null;
  private listening: { port: MIDIInput; stop: () => void }[] = [];

  async init(): Promise<boolean> {
    if (!this.supported) return false;
    try {
      this.access = await (installed ? openInstalled() : navigator.requestMIDIAccess());
      this.access.onstatechange = () => this.onChange?.();
      return true;
    } catch {
      this.supported = false;
      return false;
    }
  }

  /** Stop listening for ports coming and going. */
  dispose() {
    if (this.access) this.access.onstatechange = null;
    this.onChange = null;
    this.listen([], () => {});
  }

  /** Hear everything these inputs send, instead of the ones listened to before. */
  listen(names: readonly string[], fn: (port: string, data: Uint8Array) => void) {
    this.listening.forEach((l) => l.stop());
    this.listening = [...new Set(names)].flatMap((name) => {
      const port = this.input(name);
      if (!port) return [];
      const on = (e: Event) => {
        const { data } = e as MIDIMessageEvent;
        if (data) fn(name, data);
      };
      port.addEventListener("midimessage", on);
      return [{ port, stop: () => port.removeEventListener("midimessage", on) }];
    });
  }

  outputs(): PortInfo[] {
    return this.access ? [...this.access.outputs.values()].map((p) => ({ id: p.id, name: p.name ?? p.id })) : [];
  }

  inputs(): PortInfo[] {
    return this.access ? [...this.access.inputs.values()].map((p) => ({ id: p.id, name: p.name ?? p.id })) : [];
  }

  output(name: string): MIDIOutput | null {
    if (!this.access || !name) return null;
    return [...this.access.outputs.values()].find((p) => p.name === name && p.state === "connected") ?? null; // a vanished port may linger as "disconnected"
  }

  /** The clock input: a name, "auto" (a port whose name contains "Bandmate Clock"), or "" for none. */
  input(name: string): MIDIInput | null {
    if (!this.access || !name) return null;
    const all = [...this.access.inputs.values()].filter((p) => p.state === "connected");
    if (name === "auto") return all.find((p) => /bandmate clock/i.test(p.name ?? "")) ?? null;
    return all.find((p) => p.name === name) ?? null;
  }
}

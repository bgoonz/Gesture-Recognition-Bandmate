// MIDI in the desktop app, in the shape of Web MIDI, so that services/midi.ts and everything above
// it can't tell the difference. A Mac's window has no Web MIDI. On every system the native side
// also keeps better time, and stops the notes if this page dies.
import { ClockSync } from "../../core/clock/clockSync";
import type { Ticker } from "../../core/scheduler/scheduler";
import type { MidiBridge, NativeEvent, NativeMessage, NativePort } from "./bridge";

/** The native side gives up on the page after 3 s without a sign of life. */
const ALIVE_MS = 500;
/** To have the clocks matched before the first note. */
const FIRST_READINGS = 4;

export interface NativeMidiOptions {
  bridge: MidiBridge;
  /** Must keep running while the window is covered. */
  ticker: (ms: number) => Ticker;
  now?: () => number;
}

/** What both kinds of port have. Web MIDI's opening and closing happens by itself here. */
class Port extends EventTarget {
  readonly manufacturer = null;
  readonly version = null;
  readonly connection = "open";
  state: MIDIPortDeviceState = "connected";
  onstatechange: ((e: MIDIConnectionEvent) => void) | null = null;

  constructor(readonly id: string, readonly name: string) {
    super();
  }

  open() {
    return Promise.resolve(this as unknown as MIDIPort);
  }
  close() {
    return Promise.resolve(this as unknown as MIDIPort);
  }
}

class OutputPort extends Port {
  readonly type = "output";

  constructor(port: NativePort, private readonly out: Outbox) {
    super(port.id, port.name);
  }

  send(bytes: Iterable<number>, timestamp?: number) {
    if (this.state !== "connected") throw new DOMException(`${this.name} is disconnected`, "InvalidStateError");
    this.out.add(this.id, [...bytes], timestamp);
  }
}

class InputPort extends Port {
  readonly type = "input";
  onmidimessage = null;
}

/** Sends messages across in the order they came: one trip at a time, each taking all that is waiting. */
class Outbox {
  private waiting: { port: string; bytes: number[]; at?: number }[] = [];
  private busy = false;

  constructor(private readonly bridge: MidiBridge, private readonly clocks: ClockSync) {}

  add(port: string, bytes: number[], at?: number) {
    this.waiting.push({ port, bytes, at });
    if (!this.busy) void this.empty();
  }

  private async empty() {
    this.busy = true;
    await Promise.resolve(); // a chord is several messages: let the rest of it get on
    while (this.waiting.length) {
      const { port } = this.waiting[0];
      const other = this.waiting.findIndex((m) => m.port !== port);
      const batch = this.waiting.splice(0, other < 0 ? this.waiting.length : other);
      const messages = batch.map<NativeMessage>(({ bytes, at }) => ({ bytes, at: at === undefined ? null : this.clocks.toThere(at) }));
      await this.bridge.play(port, messages).catch((e) => console.warn("MIDI wasn't sent:", e));
    }
    this.busy = false;
  }
}

class NativeMidiAccess extends EventTarget {
  readonly sysexEnabled = false;
  onstatechange: ((e: Event) => void) | null = null;
  readonly inputs = new Map<string, InputPort>();
  readonly outputs = new Map<string, OutputPort>();
  private readonly clocks = new ClockSync();
  private readonly outbox: Outbox;
  private readonly now: () => number;
  private listeningTo: string | null = null;

  constructor(private readonly o: NativeMidiOptions) {
    super();
    this.now = o.now ?? (() => performance.now());
    this.outbox = new Outbox(o.bridge, this.clocks);
  }

  async start() {
    const ports = await this.o.bridge.connect((e) => this.onEvent(e));
    for (let i = 0; i < FIRST_READINGS; i++) await this.alive();
    this.update(ports.inputs, this.inputs, (p) => this.input(p));
    this.update(ports.outputs, this.outputs, (p) => new OutputPort(p, this.outbox));
    this.o.ticker(ALIVE_MS).start(() => void this.alive().catch(() => {})); // failing is for the native side to act on
  }

  private async alive() {
    const asked = this.now();
    const there = await this.o.bridge.alive();
    this.clocks.add(asked, there, this.now());
  }

  private onEvent(e: NativeEvent) {
    if (e.type === "message") {
      const event = new Event("midimessage");
      Object.defineProperties(event, { data: { value: new Uint8Array(e.bytes) }, timeStamp: { value: this.clocks.toHere(e.at) } });
      if (this.listeningTo !== null) this.inputs.get(this.listeningTo)?.dispatchEvent(event);
      return;
    }
    if (e.type === "ports") {
      this.update(e.inputs, this.inputs, (p) => this.input(p));
      this.update(e.outputs, this.outputs, (p) => new OutputPort(p, this.outbox));
      this.changed();
      return;
    }
    // The page froze and its notes were stopped. For the app that is an instrument that was
    // unplugged and came back, which it already knows how to recover from.
    const connected = [...this.outputs.values()].filter((p) => p.state === "connected");
    for (const state of ["disconnected", "connected"] as const) {
      connected.forEach((p) => (p.state = state));
      this.changed();
    }
  }

  private changed() {
    this.onstatechange?.(new Event("statechange"));
  }

  /** Ports that went stay in the list as disconnected, and are the same object when they return. */
  private update<P extends Port>(now: NativePort[], known: Map<string, P>, make: (p: NativePort) => P) {
    known.forEach((p) => (p.state = now.some((n) => n.id === p.id) ? "connected" : "disconnected"));
    now.filter((n) => !known.has(n.id)).forEach((n) => known.set(n.id, make(n)));
    const { listeningTo } = this;
    if (listeningTo !== null && this.inputs.get(listeningTo)?.state === "disconnected") this.listen(null); // and again when the app picks it again
  }

  /** The native side listens to a port only while the app does. */
  private input(port: NativePort) {
    const input = new InputPort(port.id, port.name);
    const add = input.addEventListener.bind(input);
    const remove = input.removeEventListener.bind(input);
    input.addEventListener = (type: string, ...rest: [EventListenerOrEventListenerObject | null]) => {
      add(type, ...rest);
      if (type === "midimessage") this.listen(port.id);
    };
    input.removeEventListener = (type: string, ...rest: [EventListenerOrEventListenerObject | null]) => {
      remove(type, ...rest);
      if (type === "midimessage" && this.listeningTo === port.id) this.listen(null);
    };
    return input;
  }

  private listen(port: string | null) {
    this.listeningTo = port;
    this.o.bridge.listen(port).catch((e) => console.warn("Can't listen to the MIDI input:", e));
  }
}

export async function openNativeMidi(options: NativeMidiOptions): Promise<MIDIAccess> {
  const access = new NativeMidiAccess(options);
  await access.start();
  return access as unknown as MIDIAccess;
}

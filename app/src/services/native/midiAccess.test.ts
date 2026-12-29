import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MidiBridge, NativeEvent, NativeMessage } from "./bridge";
import { openNativeMidi } from "./midiAccess";

const AHEAD = 5000; // how far the native clock is ahead of the page's

class FakeBridge implements MidiBridge {
  tell: (e: NativeEvent) => void = () => {};
  played: { port: string; messages: NativeMessage[] }[] = [];
  listening: string[][] = [];
  arrive: (() => void)[] = [];
  slow = false;

  connect(onEvent: (e: NativeEvent) => void) {
    this.tell = onEvent;
    return Promise.resolve({ inputs: [{ id: "i", name: "Bandmate Clock" }, { id: "s", name: "Switch" }], outputs: [{ id: "o", name: "Bandmate" }, { id: "p", name: "Piano" }] });
  }
  listen(ports: string[]) {
    this.listening.push(ports);
    return Promise.resolve();
  }
  play(port: string, messages: NativeMessage[]) {
    this.played.push({ port, messages });
    return this.slow ? new Promise<void>((r) => this.arrive.push(r)) : Promise.resolve();
  }
  alive() {
    return Promise.resolve(100 + AHEAD);
  }
}

const settle = () => new Promise((r) => setTimeout(r));

describe("native MIDI", () => {
  let bridge: FakeBridge;
  let access: MIDIAccess;
  const tick = vi.fn();
  beforeEach(async () => {
    bridge = new FakeBridge();
    access = await openNativeMidi({ bridge, now: () => 100, ticker: () => ({ start: tick, stop() {} }) });
  });
  const bytes = () => bridge.played.flatMap((b) => b.messages.map((m) => m.bytes[1]));

  it("sends a chord in one trip, at times on the native clock", async () => {
    const out = access.outputs.get("o")!;
    out.send([0x90, 60, 90], 250);
    out.send([0x90, 64, 90]);
    await settle();
    expect(bridge.played).toEqual([{ port: "o", messages: [{ bytes: [0x90, 60, 90], at: 250 + AHEAD }, { bytes: [0x90, 64, 90], at: null }] }]);
  });

  it("keeps the order while a trip is under way, and between ports", async () => {
    bridge.slow = true;
    const [a, b] = [access.outputs.get("o")!, access.outputs.get("p")!];
    a.send([0x90, 1, 1]);
    await settle();
    a.send([0x90, 2, 1]);
    b.send([0x90, 3, 1]);
    a.send([0x90, 4, 1]);
    await settle();
    expect(bytes()).toEqual([1]);
    for (let i = 0; i < 3; i++) {
      bridge.arrive.shift()!();
      await settle();
    }
    expect(bridge.played.map((p) => p.port)).toEqual(["o", "o", "p", "o"]);
    expect(bytes()).toEqual([1, 2, 3, 4]);
  });

  it("carries on after a trip that failed", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(bridge, "play").mockRejectedValueOnce("unplugged");
    const out = access.outputs.get("o")!;
    out.send([0x90, 1, 1]);
    await settle();
    out.send([0x90, 2, 1]);
    await settle();
    expect(bytes()).toEqual([2]);
    expect(warn).toHaveBeenCalledOnce();
  });

  it("listens only while the app does, with times on the page's clock", async () => {
    const input = access.inputs.get("i")!;
    const heard: [number[], number][] = [];
    const listener = (e: Event) => heard.push([[...(e as MIDIMessageEvent).data!], e.timeStamp]);
    input.addEventListener("midimessage", listener);
    await settle();
    bridge.tell({ type: "message", port: "i", bytes: [0xf8], at: 300 + AHEAD });
    input.removeEventListener("midimessage", listener);
    await settle();
    bridge.tell({ type: "message", port: "i", bytes: [0xf8], at: 400 + AHEAD });
    expect(heard).toEqual([[[0xf8], 300]]);
    expect(bridge.listening).toEqual([["i"], []]);
  });

  it("hears a foot switch without losing the clock", async () => {
    const heard: string[] = [];
    const hear = (id: string) => access.inputs.get(id)!.addEventListener("midimessage", () => heard.push(id));
    hear("i");
    await settle();
    hear("s");
    hear("s"); // as a switch and as a drum pad
    await settle();
    expect(bridge.listening).toEqual([["i"], ["i", "s"]]);
    bridge.tell({ type: "message", port: "s", bytes: [0x90, 1, 1], at: AHEAD });
    bridge.tell({ type: "message", port: "i", bytes: [0xf8], at: AHEAD });
    expect(heard).toEqual(["s", "s", "i"]);
  });

  it("listens again to a port that was unplugged and came back", async () => {
    access.inputs.get("s")!.addEventListener("midimessage", () => {});
    await settle();
    bridge.tell({ type: "ports", inputs: [], outputs: [] });
    await settle();
    bridge.tell({ type: "ports", inputs: [{ id: "s", name: "Switch" }], outputs: [] });
    await settle();
    expect(bridge.listening).toEqual([["s"], [], ["s"]]);
  });

  it("keeps a port that was unplugged as the same, disconnected port", () => {
    const changed = vi.fn();
    access.onstatechange = changed;
    const out = access.outputs.get("o")!;
    bridge.tell({ type: "ports", inputs: [], outputs: [] });
    expect(out.state).toBe("disconnected");
    expect(() => out.send([0x90, 1, 1])).toThrow("disconnected");
    bridge.tell({ type: "ports", inputs: [], outputs: [{ id: "o", name: "Bandmate" }] });
    expect(access.outputs.get("o")).toBe(out);
    expect(out.state).toBe("connected");
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it("passes for a replug after the native side stopped the notes", () => {
    const states: string[] = [];
    access.onstatechange = () => states.push(access.outputs.get("o")!.state);
    bridge.tell({ type: "silenced" });
    expect(states).toEqual(["disconnected", "connected"]);
  });
});

import { describe, expect, it } from "vitest";
import { cleanSwitches, describeSwitch, SwitchBoard, type Switch, type Switches } from "./switches";

const pad: Switch = { kind: "midi", port: "Pads", message: "note", channel: 9, number: 36 };
const pedal: Switch = { kind: "midi", port: "Pedal", message: "cc", channel: 0, number: 64 };

function board(start: Partial<Switches> = {}) {
  const did: string[] = [];
  const time = { t: 0 };
  const app = { switches: { panic: null, talk: null, ...start } as Switches };
  const b = new SwitchBoard({
    switches: () => app.switches,
    panic: () => did.push("panic"),
    talk: (on) => did.push(on ? "talk" : "done talking"),
    learned: (s) => (app.switches = s),
    now: () => time.t,
  });
  return { b, did, time, app };
}

describe("foot switches and pads", () => {
  it("are learned by pressing them, and that press does nothing else", () => {
    const { b, did, app } = board();
    b.learning = "panic";
    b.midi("Pads", [0xf8]);
    b.midi("Pads", [0x89, 36, 0]); // a release is not a press
    expect(app.switches.panic).toBeNull();
    b.midi("Pads", [0x99, 36, 100]);
    b.midi("Pads", [0x89, 36, 0]);
    expect(app.switches.panic).toEqual(pad);
    expect(did).toEqual([]);
    b.midi("Pads", [0x99, 36, 100]);
    expect(did).toEqual(["panic"]);
  });

  it("one switch does one thing: learning it again moves it", () => {
    const { b, app } = board({ panic: pad });
    b.learning = "talk";
    b.midi("Pads", [0x99, 36, 100]);
    expect(app.switches).toEqual({ panic: null, talk: pad });
  });

  it("only the learned one counts: another note, channel or port is left alone", () => {
    const { b, did } = board({ panic: pad });
    expect([b.midi("Pads", [0x99, 37, 100]), b.midi("Pads", [0x90, 36, 100]), b.midi("Keys", [0x99, 36, 100])]).toEqual([false, false, false]);
    expect(did).toEqual([]);
  });

  it("talks for as long as a pedal is held, however many positions it sends", () => {
    const { b, did } = board({ talk: pedal });
    for (const v of [10, 70, 100, 127, 90, 40, 0]) b.midi("Pedal", [0xb0, 64, v]);
    expect(did).toEqual(["talk", "done talking"]);
  });

  it("panic: a pedal that switches over at each press works every time, and lifting the foot is not a second one", () => {
    const { b, did, time } = board({ panic: pedal });
    b.midi("Pedal", [0xb0, 64, 127]);
    time.t = 200;
    b.midi("Pedal", [0xb0, 64, 0]); // the foot comes off
    expect(did).toEqual(["panic"]);
    time.t = 5000;
    b.midi("Pedal", [0xb0, 64, 127]);
    time.t = 9000;
    b.midi("Pedal", [0xb0, 64, 0]); // the next press of a pedal that switches over
    expect(did).toEqual(["panic", "panic", "panic"]);
  });

  it("a pad that never sends its release still works at each press", () => {
    const panic = board({ panic: pad });
    for (let i = 0; i < 3; i++) panic.b.midi("Pads", [0x99, 36, 100]);
    expect(panic.did).toEqual(["panic", "panic", "panic"]);
    const talk = board({ talk: pad });
    for (let i = 0; i < 2; i++) talk.b.midi("Pads", [0x99, 36, 100]);
    expect(talk.did).toEqual(["talk", "done talking"]);
  });

  it("a pedal that sends program changes: panic at each press, talk on and off", () => {
    const program: Switch = { kind: "midi", port: "Pedal", message: "program", channel: 0, number: 3 };
    const talk = board({ talk: program });
    talk.b.midi("Pedal", [0xc0, 3]);
    talk.b.midi("Pedal", [0xc0, 3]);
    expect(talk.did).toEqual(["talk", "done talking"]);
    const panic = board({ panic: program });
    panic.b.midi("Pedal", [0xc0, 3]);
    panic.time.t = 3000;
    panic.b.midi("Pedal", [0xc0, 3]);
    expect(panic.did).toEqual(["panic", "panic"]);
  });

  it("a pedal that types a key, but not Esc or a lone Shift", () => {
    const { b, did, app } = board();
    b.learning = "talk";
    expect([b.key("Escape", true), b.key("ShiftLeft", true)]).toEqual([false, false]);
    b.key("PageDown", true);
    b.key("PageDown", false);
    expect(app.switches.talk).toEqual({ kind: "key", code: "PageDown" });
    did.length = 0;
    b.key("PageDown", true);
    b.key("PageDown", true); // repeating while held
    b.key("PageDown", false);
    expect(did).toEqual(["talk", "done talking"]);
  });

  it("unplugged while held: stops talking", () => {
    const { b, did } = board({ talk: pedal });
    b.midi("Pedal", [0xb0, 64, 127]);
    b.letGo((s) => s.kind === "key");
    expect(did).toEqual(["talk"]);
    b.letGo((s) => s.kind === "midi" && s.port === "Pedal");
    expect(did).toEqual(["talk", "done talking"]);
  });

  it("drops saved nonsense, and names a switch in words", () => {
    expect(cleanSwitches({ panic: { kind: "midi", port: "x", message: "note", channel: 99, number: 1 }, talk: pedal })).toEqual({ panic: null, talk: pedal });
    expect(cleanSwitches("?")).toEqual({ panic: null, talk: null });
    expect([describeSwitch(pad), describeSwitch({ kind: "key", code: "PageDown" }), describeSwitch({ kind: "key", code: "KeyB" })]).toEqual(["note 36 on Pads", "the Page Down key", "the B key"]);
  });
});

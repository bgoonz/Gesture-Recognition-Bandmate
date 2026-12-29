import { describe, expect, it } from "vitest";
import { WakeParser } from "./wake";

describe("WakeParser", () => {
  it("takes the command after the wake word in one breath", () => {
    const p = new WakeParser();
    expect(p.feed("kazoo bring in", false, 0)).toEqual({ kind: "wake" });
    expect(p.feed("kazoo bring in the congas", false, 100)).toBeNull();
    expect(p.feed("Kazoo, bring in the congas", true, 200)).toEqual({ kind: "command", text: "bring in the congas" });
  });

  it("accepts common misspellings and 'hey'", () => {
    const p = new WakeParser();
    expect(p.feed("hey kazu go to the four chord", true, 0)).toEqual({ kind: "command", text: "go to the four chord" });
    expect(p.feed("ka zoo louder", true, 0)).toEqual({ kind: "command", text: "louder" });
  });

  it("ignores speech without the wake word", () => {
    const p = new WakeParser();
    expect(p.feed("bring in the congas", false, 0)).toBeNull();
    expect(p.feed("bring in the congas", true, 0)).toBeNull();
  });

  it("a lone wake word opens a short window for the next sentence", () => {
    const p = new WakeParser({ windowMs: 5000 });
    expect(p.feed("Kazoo", true, 0)).toEqual({ kind: "wake" });
    expect(p.awake).toBe(true);
    expect(p.feed("drone on", true, 2000)).toEqual({ kind: "command", text: "drone on" });
    expect(p.awake).toBe(false);
    p.feed("Kazoo", true, 10000);
    expect(p.feed("drone off", true, 16000)).toBeNull(); // too late
  });

  it("runs 'Kazoo, stop' before the recognizer settles, and only once", () => {
    const p = new WakeParser();
    expect(p.feed("kazoo stop", false, 0)).toEqual({ kind: "stopping" });
    expect(p.stopNow()).toBe("stop");
    expect(p.feed("kazoo stop", false, 400)).toBeNull();
    expect(p.feed("Kazoo, stop.", true, 500)).toBeNull();
  });

  it("'stop the drums' stops only the drums", () => {
    const p = new WakeParser();
    expect(p.feed("kazoo stop", false, 0)).toEqual({ kind: "stopping" });
    expect(p.feed("kazoo stop the", false, 200)).toBeNull();
    expect(p.feed("Kazoo, stop the drums", true, 600)).toEqual({ kind: "command", text: "stop the drums" });
  });
});

describe("WakeParser with real recognizer output", () => {
  it("Chrome splits 'Kazoo' and the command into two finals", () => {
    const p = new WakeParser();
    expect(p.feed(" Kaz", false, 0)).toBeNull();
    expect(p.feed(" kazoo", false, 50)).toEqual({ kind: "wake" });
    expect(p.feed(" kazoo", true, 100)).toBeNull();
    expect(p.feed(" bring", false, 300)).toBeNull();
    expect(p.feed(" bring in the Congress", true, 900)).toEqual({ kind: "command", text: "bring in the Congress" });
  });

  it("other spellings", () => {
    for (const w of ["Kazoo's", "ka-zoo", "gazoo", "cazoo"]) expect(new WakeParser().feed(`${w} louder`, true, 0)).toEqual({ kind: "command", text: "louder" });
  });
});

describe("WakeParser with a command said in pieces", () => {
  it("joins what comes after a pause, as in the log: 'can you play' … 'a rhythm in five eight'", () => {
    const p = new WakeParser();
    p.feed("okay kazoo", true, 0);
    expect(p.feed("can you play", true, 3000)).toEqual({ kind: "more", text: "can you play" });
    expect(p.waiting).toBe(true);
    expect(p.feed("a rhythm in five eight", true, 7000)).toEqual({ kind: "command", text: "can you play a rhythm in five eight" });
    expect(p.awake).toBe(false);
  });

  it("goes with what it has when nothing follows", () => {
    const p = new WakeParser();
    p.feed("Kazoo, congas in", true, 0);
    expect(p.flush()).toBe("congas in");
    expect(p.feed("some chatter", true, 100)).toBeNull();
  });

  it("stop, never mind and a new 'Kazoo' all drop the first half", () => {
    const p = new WakeParser();
    p.feed("Kazoo, can you play", true, 0);
    expect(p.feed("stop", true, 100)).toEqual({ kind: "command", text: "stop" });
    p.feed("Kazoo, can you play", true, 0);
    expect(p.feed("never mind", true, 100)).toEqual({ kind: "more", text: "" });
    expect(p.awake).toBe(false);
    p.feed("Kazoo, can you play", true, 0);
    expect(p.feed("Kazoo, louder", true, 100)).toEqual({ kind: "command", text: "louder" });
  });

  it("push to talk is one command, however many pauses, until the key is let go", () => {
    const p = new WakeParser();
    p.hold();
    p.feed("bring in the congas", true, 0);
    p.feed("in six eight", true, 9000);
    expect(p.release(12000)).toBe("bring in the congas in six eight");
    p.hold();
    p.feed("lou", false, 20000);
    expect(p.release(23000)).toBeNull(); // still settling
    expect(p.feed("louder", true, 21000)).toEqual({ kind: "command", text: "louder" });
  });
});

describe("WakeParser after a question from Kazoo", () => {
  it("takes the answer without the name, and only the answer", () => {
    const p = new WakeParser({ isAnswer: (t) => t.trim() === "knob" });
    expect(p.feed("knob", false, 0)).toBeNull();
    expect(p.feed(" knob", true, 100)).toEqual({ kind: "command", text: "knob" });
    expect(p.feed("bring in the congas", true, 200)).toBeNull();
  });
});

describe("WakeParser.attentive", () => {
  it("is true only while words count without the name", () => {
    const p = new WakeParser({ windowMs: 6000 });
    expect(p.attentive(500)).toBe(false);
    p.hold();
    expect(p.attentive(1000)).toBe(true);
    p.release(2500);
    expect(p.attentive(2000)).toBe(true);
    expect(p.attentive(3000)).toBe(false);
    p.feed("kazoo", true, 10_000);
    expect(p.attentive(12_000)).toBe(true);
    expect(p.attentive(17_000)).toBe(false);
  });
});

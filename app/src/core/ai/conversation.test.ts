import { describe, expect, it } from "vitest";
import { fakeTalk } from "./fakeTalk";

const talk = (settings: Parameters<typeof fakeTalk>[0] = {}, rest: Parameters<typeof fakeTalk>[1] = {}) => fakeTalk({ metro: false, bpm: 90, ...settings }, rest);

describe("asking and telling are the same", () => {
  it.each([
    "turn on the metronome", "turn the metronome on", "can you turn on the metronome?", "could you please turn on the metronome", "would you turn the metronome on",
    "how about the metronome on", "I want the metronome on", "okay so can you put the metronome on for me", "let's have the metronome", "give me a click",
    "is it possible to turn on the metronome", "metro gnome on", "enable the metronome",
  ])("%s", (text) => {
    const t = talk();
    expect(t.say(text)).toBe("Metronome on");
    expect(t.app.settings.metro).toBe(true);
  });
});

describe("a question only gets an answer", () => {
  it.each([
    ["is the metronome on?", "No. Metronome is off."],
    ["is the metronome off", "Yes. Metronome is off."],
    ["what's the tempo?", "Tempo is 90."],
    ["what is the tempo set to", "Tempo is 90."],
    ["can you tell me the tempo", "Tempo is 90."],
    ["tell me if the metronome is on", "No. Metronome is off."],
    ["is the tempo 120", "No. Tempo is 90."],
    ["how fast is it", "Tempo is 90."],
    ["how high can the tempo go?", "Tempo goes up to 220."],
    ["what's the lowest tempo", "Tempo goes down to 40."],
    ["what are the choices for the time signature", "Time signature: 4/4, 3/4, 6/8, 5/8, 7/8, 5/4 or 12/8."],
    ["what can tilting control", "Tilting my hand controls: Intensity, Brightness, Space, Movement, Newest layer's loudness or nothing."],
    ["what does the metronome do", "Metronome: A click on every beat."],
  ])("%s", (text, answer) => {
    const t = talk();
    const before = t.app.settings;
    expect(t.say(text)).toBe(answer);
    expect(t.app.settings).toBe(before);
  });

  it("about music says what is playing, and starts nothing", () => {
    for (const text of ["are the congas on", "is the bass playing", "is the drone on", "are the drums on"]) expect(talk().say(text)).toBe("music: status");
    expect(talk().say("why did you stop the drums")).toBe("AI"); // it answers, or asks
  });

  it("follows up on the last control", () => {
    const t = talk();
    t.say("tempo 100");
    expect(t.say("how high can it go?")).toBe("Tempo goes up to 220.");
    expect(t.say("what are the choices?")).toBe("Tempo: 40 to 220.");
    expect(t.say("what is it on?")).toBe("Tempo is 100.");
  });
});

describe("the metronome never comes on by mistake", () => {
  it.each([
    "is the metronome on", "is the metronome on please", "is the metronome turned on", "so is the metronome on or off", "why is the metronome on", "did you turn on the metronome", "the metronome is on",
    "turn the metronome down", "turn down the metronome", "can you turn the metronome down?", "turn the metronome down a bit", "turn the metronome all the way down", "make the metronome quieter", "less metronome",
    "can you change the metronome?",
  ])("%s", (text) => {
    for (const metro of [false, true]) {
      const t = talk({ metro });
      t.say(text);
      expect(t.app.settings.metro).toBe(metro);
    }
  });
});

describe("can you change it?", () => {
  it.each([
    ["can you change the tempo?", 'Yes. Say “tempo 108” or “faster”.'],
    ["can you control the metronome", "Yes. Say “metronome on” or “metronome off”."],
    ["change the tempo", "Tempo is 90. Say “tempo 108” or “faster”."],
    ["can you change the MIDI output", "I can't do that: use “Sound comes from” in Settings."],
  ])("%s", (text, answer) => {
    const t = talk({ bpm: 90 });
    const before = t.app.settings;
    expect(t.say(text)).toBe(answer);
    expect(t.app.settings).toBe(before);
  });

  it("says why not right now", () => {
    expect(talk({}, { followingLogic: true }).say("can you change the tempo")).toBe("Not right now: the tempo is following Logic.");
    expect(talk({}, { followingLogic: true }).say("change the tempo")).toBe("I can't do that: the tempo is following Logic."); // told, not asked
    expect(talk({}, { mode: "play" }).say("can you change the AI model")).toMatch(/^I can't do that while you play\./);
  });

  it("what can you do, by area and for one control", () => {
    expect(talk().say("what can you do?")).toMatch(/^Music: .*Settings: .*Signs: .*The app: /);
    expect(talk().say("what can you do with signs")).toMatch(/^Signs: /);
    expect(talk().say("what can you do with tempo?")).toMatch(/^Tempo: 40 to 220\. Say .*“half time”/);
  });
});

describe("a refusal says why, and changes nothing", () => {
  it.each([
    ["turn the metronome down", "I can't do that. Metronome: on or off."],
    ["turn the metronome down a bit", "I can't do that. Metronome: on or off."],
    ["send midi to nothing", "I can't do that: use “Sound comes from” in Settings."],
    ["set the time signature to purple", "I can't do that. Time signature: 4/4, 3/4, 6/8, 5/8, 7/8, 5/4 or 12/8."],
    ["mute browser sound", "I can't do that: use “Sound comes from” in Settings."],
    ["delete sign one", "I can't do that: deleting is only done by hand, in Train."],
    ["start the camera", "I can't do that: press “Start camera + sound” at the top."],
    ["set the ai key", "I can't do that: type the AI key in Settings yourself."],
  ])("%s", (text, answer) => {
    const t = talk();
    const before = t.app.settings;
    expect(t.say(text)).toBe(answer);
    expect(t.app.settings).toBe(before);
  });
});

describe("several in one sentence", () => {
  it("does all of them", () => {
    expect(talk().say("metronome on and tempo 100")).toBe("Metronome on; Tempo 90 → 100");
    expect(talk({ metro: true, sevenths: true }).say("turn off the metronome and the seventh chords")).toBe("Metronome off; 7th chords off");
    expect(talk({ metro: true }).say("stop the congas and the metronome")).toBe("music: rhythm; Metronome off");
  });

  it("or none, music included", () => {
    const t = talk({}, { followingLogic: true });
    const before = t.app.settings;
    expect(t.say("metronome on and tempo 100")).toBe("I can't do that: the tempo is following Logic.");
    expect(t.say("bring in the congas and tempo 100")).toBe("I can't do that: the tempo is following Logic.");
    expect(t.app.settings).toBe(before);
  });

  it("leaves the whole sentence to the AI when a part isn't understood", () => {
    const t = talk();
    expect(t.say("metronome on and make it sad")).toBe("AI");
    expect(t.app.settings.metro).toBe(false);
  });
});

describe("follow-ups", () => {
  it("on the last control touched by voice", () => {
    const t = talk();
    t.say("tempo 100");
    expect(t.say("a bit more")).toBe("Tempo 100 → 106");
    expect(t.say("more")).toBe("Tempo 106 → 112");
    expect(t.say("again")).toBe("Tempo 112 → 118");
    expect(t.say("up 10")).toBe("Tempo 118 → 128");
    expect(t.say("a lot less")).toBe("Tempo 128 → 110");
    expect(t.say("back to normal")).toMatch(/^Tempo 110 → /);
    t.say("metronome on");
    expect(t.say("turn it off")).toBe("Metronome off");
    expect(t.say("what was that?")).toBe("Metronome off");
  });

  it("or by hand", () => {
    const t = talk();
    t.byHand("hold_ms", 300);
    t.wait(100);
    t.byHand("hold_ms", 400); // the same drag
    expect(t.say("a bit more")).toBe("Hold before a sign counts 400 ms → 450 ms");
    t.wait(5000);
    t.byHand("tempo", 100);
    t.wait(100);
    t.byHand("tempo", 140);
    expect(t.say("put it back")).toBe("Tempo 140 → 90");
  });

  it("not after a minute, and never without one", () => {
    const t = talk();
    expect(t.say("a bit more")).toBe("AI");
    t.say("tempo 100");
    t.wait(61_000);
    expect(t.say("a bit more")).toBe("AI");
  });

  it("'put it back' after a spoken change is undo", () => {
    const t = talk();
    t.say("tempo 100");
    expect(t.say("put it back")).toBe("music: undo");
  });
});

describe("two controls fit", () => {
  it("asks, and takes the answer", () => {
    const t = talk({ knobGain: 1 });
    expect(t.say("sensitivity up")).toBe("Signs fire, or knob sensitivity?");
    expect(t.conversation.answers("the knob one")).toBe(true);
    expect(t.say("the knob one")).toBe("Knob sensitivity 1 → 1.2");
    expect(t.conversation.waiting).toBe(false);
    t.say("sensitivity up");
    expect(t.say("the first one")).toMatch(/^Signs fire /);
  });

  it("other talk is not an answer, and the question is dropped after 8 seconds", () => {
    const t = talk({ knobGain: 1 });
    t.say("sensitivity up");
    expect(t.conversation.answers("did you bring the other sticks")).toBe(false);
    t.wait(8001);
    expect(t.conversation.answers("knob")).toBe(false);
    expect(t.app.settings.knobGain).toBe(1);
  });

  it("doesn't ask when the number fits only one", () => {
    expect(talk().say("sensitivity 80")).toMatch(/^Signs fire .*80%$/);
  });
});

describe("don't and not", () => {
  it.each(["don't turn on the metronome", "do not turn the metronome on", "please don't stop the congas", "never turn on the metronome"])("%s", (text) => {
    const t = talk();
    expect(t.say(text)).toBe("OK, nothing changed.");
    expect(t.app.settings.metro).toBe(false);
  });
  it("leaves the rest to the AI", () => expect(talk().say("that's not what I meant")).toBe("AI"));
});

describe("stop keeps its own path", () => {
  it.each(["stop", "stop everything", "can you stop please"])("%s", (text) => {
    const t = talk();
    t.say("sensitivity up");
    expect(t.say(text)).toBe("music: stop_all");
  });
});

describe("misheard and half heard", () => {
  it.each([
    ["temple one twenty", "Tempo 90 → 120"],
    ["tempo one hundred and five", "Tempo 90 → 105"],
    ["tempo 500", "Tempo 90 → 220, the highest"],
    ["metronom on", "Metronome on"],
    ["raising my hand controls reverb", "Raising my hand controls Space"],
    ["set the hold time to half a second", "Hold before a sign counts 250 ms → 500 ms"],
  ])("%s", (text, reply) => expect(talk({ dwell: 250, heightKnob: 1 }).say(text)).toBe(reply));

  it.each(["the metronome sounds", "set the", "tempo thing whatever", "I like the click of those heels"])("doesn't guess from %s", (text) => {
    const t = talk();
    const before = t.app.settings;
    t.say(text);
    expect(t.app.settings).toBe(before);
  });
});

import { describe, expect, it } from "vitest";
import { heaviest, partLights, waitingLight, type PlayingLayer } from "./partLights";

const lit = (layers: PlayingLayer[]) => Object.fromEntries(partLights({ drone: "off", loop: "off", layers }).filter((l) => l.state !== "off").map((l) => [l.label, l.state]));

it("keeps every place, in the same order, whatever is playing", () => {
  const places = (layers: PlayingLayer[]) => partLights({ drone: "on", loop: "off", layers }).map((l) => l.id);
  expect(places([])).toEqual(places([{ kind: "percussion", pattern: "congas", state: "on" }]));
});

it("lights built-in rhythms and written parts in their places", () => {
  expect(lit([{ kind: "percussion", pattern: "congas", state: "on" }, { kind: "percussion", pattern: null, state: "on" }, { kind: "riff", pattern: null, state: "coming" }])).toEqual({ Congas: "on", Drums: "on", Riff: "coming" });
  expect(lit([{ kind: "riff", pattern: "arp", state: "leaving" }])).toEqual({ Arpeggio: "leaving" });
});

it("shows the change that is coming when one bass replaces another, and stays on when one of two leaves", () => {
  expect(lit([{ kind: "bass", pattern: "bassGroove", state: "leaving" }, { kind: "bass", pattern: null, state: "coming" }])).toEqual({ Bass: "coming" });
  expect(lit([{ kind: "percussion", pattern: null, state: "leaving" }, { kind: "drums", pattern: null, state: "on" }])).toEqual({ Drums: "on" });
});

describe("the one place for loops", () => {
  it("shows whichever loop is changing, or playing", () => {
    expect(heaviest(waitingLight(null, false), waitingLight("starts", true))).toBe("coming");
    expect(heaviest(waitingLight("stops", true), waitingLight(null, true))).toBe("on");
    expect(heaviest(waitingLight(null, false), waitingLight("stops", false))).toBe("leaving");
  });
});

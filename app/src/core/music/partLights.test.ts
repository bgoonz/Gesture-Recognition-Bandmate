import { expect, it } from "vitest";
import { partLights, type PlayingLayer } from "./partLights";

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

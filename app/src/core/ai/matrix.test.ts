// Every way to say it, to every control. A new control is tested as soon as it is in the list.
import { describe, expect, it } from "vitest";
import { control, CONTROLS } from "../controls/catalogue";
import { fakeApp } from "../controls/fakeApp";
import { run } from "../controls/gate";
import type { ChoiceControl, Command, NumberControl, OnOffControl } from "../controls/types";
import { fact } from "../controls/wording";
import { fakeTalk } from "./fakeTalk";

/** Names that belong to one control only; the others lead to a question. */
const names = (id: string) => control(id).says.filter((s) => CONTROLS.filter((c) => c.says.includes(s)).length === 1);

const onOffForms = (n: string): [string, Omit<Command, "control">][] => [
  [`${n} on`, { do: "set", value: true }], [`turn on the ${n}`, { do: "set", value: true }], [`turn the ${n} on`, { do: "set", value: true }], [`can you switch ${n} on?`, { do: "set", value: true }],
  [`${n} off`, { do: "set", value: false }], [`turn off the ${n}`, { do: "set", value: false }], [`please turn the ${n} off`, { do: "set", value: false }], [`no ${n}`, { do: "set", value: false }],
  [`toggle the ${n}`, { do: "toggle" }],
];

function numberForms(c: NumberControl, n: string): [string, Omit<Command, "control">][] {
  const value = c.min + 2 * c.step;
  return [
    [`${n} ${value}`, { do: "set", value }], [`set the ${n} to ${value}`, { do: "set", value }], [`could you set ${n} to ${value}${c.unit}`, { do: "set", value }],
    [`${n} up`, { do: "nudge", by: c.nudge }], [`turn the ${n} down`, { do: "nudge", by: -c.nudge }], [`turn up the ${n}`, { do: "nudge", by: c.nudge }],
    [`${n} up by ${c.step}`, { do: "nudge", by: c.step }], [`${n} down ${c.step}`, { do: "nudge", by: -c.step }],
    [`${n} a bit higher`, { do: "nudge", by: c.nudge }], [`a bit less ${n}`, { do: "nudge", by: -c.nudge }], [`${n} up a lot`, { do: "nudge", by: 3 * c.nudge }], [`a lot more ${n}`, { do: "nudge", by: 3 * c.nudge }],
    [`${n} all the way up`, { do: "set", value: "highest" }], [`turn the ${n} all the way down`, { do: "set", value: "lowest" }],
    [`${n} back to normal`, { do: "reset" }], [`reset the ${n}`, { do: "reset" }],
    ...(c.scales ? ([[`half the ${n}`, { do: "nudge", times: 0.5 }], [`double the ${n}`, { do: "nudge", times: 2 }]] as [string, Omit<Command, "control">][]) : []),
  ];
}

const choiceForms = (c: ChoiceControl, n: string): [string, Omit<Command, "control">][] => [
  ...c.options.flatMap((o) => [o.value, ...o.says].filter(Boolean).map((w): [string, Omit<Command, "control">] => [`set the ${n} to ${w}`, { do: "set", value: o.value }])),
  [`${n} ${c.options[0].says[0] ?? c.options[0].value}`, { do: "set", value: c.options[0].value }],
  [`${n} back to normal`, { do: "reset" }],
];

const formsOf = (c: OnOffControl | NumberControl | ChoiceControl, n: string) => (c.kind === "on/off" ? onOffForms(n) : c.kind === "number" ? numberForms(c, n) : choiceForms(c, n));

const rows = CONTROLS.flatMap((c) => names(c.id).flatMap((n) => formsOf(c, n).map(([text, command]) => [text, { ...command, control: c.id }] as const)));

/** The same request as an order and as a question. */
const phrasings = (text: string) => (/^(?:can|could|please)/.test(text) ? [text] : [text, `can you ${text}?`]);

describe("every form, told and asked, changes the right control in Train, and in Play when it may", () => {
  it.each(rows)("%s", (text, command) => {
    for (const mode of ["train", "play"] as const)
      for (const said of phrasings(text)) {
        const { app, say } = fakeTalk({}, { mode });
        const expected = fakeApp({}, { mode });
        const { ok, reply } = run([command], "voice", expected);
        expect([mode, said, say(said)]).toEqual([mode, said, reply]);
        expect(app.settings).toEqual(expected.settings);
        if (mode === "play" && control(command.control).voice !== "always") expect([ok, app.settings]).toEqual([false, fakeApp().settings]);
      }
  });
});

const asked = (c: (typeof CONTROLS)[number], n: string) => [
  `what is the ${n}`,
  `what are the choices for ${n}`,
  ...(c.kind === "on/off" ? [`is the ${n} on?`, `is ${n} off?`] : []),
  ...(c.kind === "number" ? [`how high can ${n} go?`] : []),
];
const questions = CONTROLS.flatMap((c) => names(c.id).flatMap((n) => asked(c, n).map((q) => [q, c.id] as const)));

describe("numbers below zero", () => {
  it.each(["timing nudge minus twenty", "timing nudge -20", "set the timing nudge to negative 20"])("%s", (text) => {
    const { app, say } = fakeTalk();
    say(text);
    expect(app.settings.nudge).toBe(-20);
  });
});

describe("every question is answered in Train and in Play, and changes nothing", () => {
  it.each(questions)("%s", (text, id) => {
    for (const mode of ["train", "play"] as const) {
      const { app, say } = fakeTalk({}, { mode });
      const before = app.settings;
      const reply = say(text);
      expect(reply).toContain(control(id).label);
      if (text.startsWith("what is")) expect(reply).toBe(`${fact(control(id), control(id).get(app))}.`);
      expect(app.settings).toBe(before);
    }
  });
});

describe("“can you change…” without a value only gets an answer", () => {
  it.each(CONTROLS.flatMap((c) => names(c.id).map((n) => [n, c.id] as const)))("%s", (n, id) => {
    for (const mode of ["train", "play"] as const) {
      const { app, say } = fakeTalk({}, { mode });
      const before = app.settings;
      const { voice } = control(id);
      expect(say(`can you change the ${n}?`)).toMatch(voice === "always" || (voice === "train" && mode === "train") ? /^Yes\. Say “/ : /^I can't do that/);
      expect(app.settings).toBe(before);
    }
  });
});

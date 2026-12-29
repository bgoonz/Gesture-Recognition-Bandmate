// The sentences that change a control, made from the control list: every control gets every form
// that fits its kind. A form has to account for the whole sentence, so words that aren't
// understood never turn into a guess.
import { control, CONTROLS } from "./catalogue";
import type { ChoiceControl, Command, Control, NumberControl, OnOffControl } from "./types";
import { bare, digits, tidy } from "./words";

/** A sentence about controls. `which`: its name fits several, and one is meant; `how`: it says to change this control, but not to what. */
export type Said = { commands: Command[] } | { which: Command[] } | { how: string };

/** Every name, longest first, with the controls that go by it. */
const NAMES: [name: string, ids: string[]][] = (() => {
  const ids = new Map<string, string[]>();
  for (const c of CONTROLS) for (const name of new Set([...c.says, tidy(c.label)])) ids.set(name, [...(ids.get(name) ?? []), c.id]);
  return [...ids].sort((a, b) => b[0].length - a[0].length);
})();

/** The control a sentence names, with "@" where its name was. Two controls when the name fits both. */
export function findName(t: string): { ids: string[]; rest: string } | null {
  for (const [name, ids] of NAMES) {
    const at = ` ${t} `.indexOf(` ${name} `);
    if (at >= 0) return { ids, rest: `${` ${t} `.slice(0, at)} @ ${` ${t} `.slice(at + name.length + 2)}`.replace(/ +/g, " ").trim() };
  }
  return null;
}

/** Amounts as one word each. "The" goes from in front of the name; a choice may need the rest ("A", "a flat"). */
const amounts = (t: string) =>
  t.replace(/\b(?:all the way|as far as it goes|fully|completely)\b/g, "FULL")
    .replace(/\b(?:just )?(?:a (?:little |tiny )?(?:bit|touch|tad|hair)|a little|slightly|some(?= more))\b/g, "BIT")
    .replace(/\b(?:a (?:whole )?lot|much|way|a ton|loads)\b/g, "LOT")
    .replace(/\b(?:the|my|a|an|that|this|your) @/g, "@");
const shorten = (t: string) => bare(amounts(t));

const VERB = "(?:(?:set|put|change|switch|make|turn|move|bring|take|get|keep|have) )?";
const LINK = "(?: (?:to|at|on|is|be|should be|should|happen|land|controls?|of|equals|up to|down to))*";

function onOff(c: OnOffControl, s: string): boolean | "toggle" | null {
  if (/^(?:toggle|flip) @$/.test(s)) return "toggle";
  const m = s.match(/^(?:turn|switch|put|have|get|keep|set|make|leave)?(?: (?:back )?(on|off))? ?@(?: (?:to |back |should be )*(on|off))?(?: again)?$/);
  const word = m && (m[1] ?? m[2]);
  if (word && !(m[1] && m[2])) return word === "on";
  if (/^(?:enable|activate|unmute) @$/.test(s)) return true;
  if (/^(?:stop|kill|disable|deactivate|no|no more|without|lose|drop|cut|remove|take out|get rid of|end) @$/.test(s)) return false;
  // Only words that ask for it: "with seventh chords", "give me a click".
  if (/^(?:(?:give|me|us|with|use|using|play|playing|put|add|start|have|let|bring|in|get|back|again) )+@(?: (?:in|back|again))*$/.test(s)) return true;
  return c.opposite?.some((w) => new RegExp(`^(?:(?:give|me|use|play|just|only|with|using) )*${w}$`).test(s)) ? false : null;
}

const UP = "up|higher|more|raise|increase";
const DOWN = "down|lower|less|decrease|reduce";
const UNIT = "(?: (?:percent|bpm|beats per minute|beats|ms|milliseconds?|palms(?: per second| s)?))?";
const N = `(-?\\d+(?:\\.\\d+)?)${UNIT}`;

function number(c: NumberControl, s: string): Omit<Command, "control"> | null {
  s = digits(s).replace(/\b(?:minus|negative) (?=\d)/g, "-");
  if (c.unit === " ms") s = s.replace(/\bhalf second\b/, "500").replace(/(\d+(?:\.\d+)?) seconds?\b/, (_, n) => String(Number(n) * 1000));
  const up = [UP, ...(c.up ?? [])].join("|");
  const down = [DOWN, ...(c.down ?? [])].join("|");
  const sign = (w: string) => (new RegExp(`^(?:${down})$`).test(w) ? -1 : 1);
  const all = (pattern: string) => s.match(new RegExp(`^${pattern}$`));

  if (all(`(?:reset|normal|default) @|${VERB}@(?: back)?(?: to)? (?:normal|default|standard|its default)|(?:back )?to normal @|reset @(?: to (?:normal|default))?`)) return { do: "reset" };
  if (c.scales) {
    const m = all(`(?:${VERB}(?:to )?)(half|double)(?: @| time| of @)|${VERB}@(?: to| at)? (half|double)(?: time)?|(halve|double) @`);
    const word = m && (m[1] ?? m[2] ?? m[3]);
    if (word) return { do: "nudge", times: word === "double" ? 2 : 0.5 };
  }
  const end = all(`${VERB}@(?: to)?(?: FULL)? (?:to )?(max|maximum|full|highest|min|minimum|lowest)|(?:max|maximum|full) @`);
  if (end) return { do: "set", value: end[1]?.startsWith("min") || end[1] === "lowest" ? "lowest" : "highest" };
  const far = all(`${VERB}@ FULL (${up}|${down})|${VERB}FULL (${up}|${down}) @|${VERB}(${up}|${down}) @ FULL|${VERB}@ (${up}|${down}) FULL`);
  if (far) return { do: "set", value: sign(far.slice(1).find(Boolean)!) > 0 ? "highest" : "lowest" };

  const exact = all(`${VERB}@${LINK} ${N}`) ?? all(`(?:${VERB}(?:to |at )?)${N} @`) ?? all(`(?:${up}|${down}) @ to ${N}`);
  if (exact) return { do: "set", value: Number(exact[1]) };

  // "up 10", "a bit more", "a lot less", with the control's name on either side.
  const amount = "(?:(BIT|LOT) )?";
  const by = all(`${VERB}@ ${amount}(${up}|${down})(?: (BIT|LOT))?(?: (?:by )?${N})?`) ?? all(`${VERB}${amount}(${up}|${down}) @(?: (BIT|LOT))?(?: by ${N})?`);
  if (by) return { do: "nudge", by: sign(by[2]) * (by[4] ? Number(by[4]) : c.nudge * (by[1] === "LOT" || by[3] === "LOT" ? 3 : 1)) };
  const more = all(`${VERB}@ (?:by )?${N} (${up}|${down})`);
  return more ? { do: "nudge", by: sign(more[2]) * Number(more[1]) } : null;
}

/** The option some words mean, as its value; or the words themselves when the control can complete them. */
export function optionFor(c: ChoiceControl, words: string): string | undefined {
  for (const plain of [tidy, (t: string) => bare(tidy(t))]) {
    const w = plain(words);
    if (!w) continue;
    const o = c.options.find((x) => [x.value, x.label, ...x.says].some((y) => plain(y) === w));
    if (o || c.complete?.(w, c.options[0].value)) return o?.value ?? w;
  }
}

function choice(c: ChoiceControl, s: string): Omit<Command, "control"> | null {
  if (new RegExp(`^(?:reset @|${VERB}@(?: back)?(?: to)? (?:normal|default)|(?:normal|default) @)$`).test(s)) return { do: "reset" };
  const after = s.match(new RegExp(`^${VERB}@(${LINK}) (.+)$`));
  const before = s.match(new RegExp(`^${VERB}(?:to |in )?(.+) @$`));
  // LINK may have eaten the start of the option ("on the next bar"), so try with and without.
  const used = s.match(/^(?:use|pick|choose|have) (.+?) (?:for|as) @$/);
  const value = [used?.[1], after?.[2], after && `${after[1]} ${after[2]}`, before?.[1]].map((w) => (w ? optionFor(c, w) : undefined)).find((v) => v !== undefined); // "" is a value: no MIDI port
  if (value !== undefined) return { do: "set", value };
  const step = s.match(new RegExp(`^${VERB}@ (?:BIT |LOT )?(up|down|higher|lower)$|^${VERB}(up|down) @$`));
  if (step) return { do: "nudge", by: /up|higher/.test(step[1] ?? step[2]) ? 1 : -1 };
  // "Set X to purple": a value that doesn't exist. The gate says which ones do.
  const other = after?.[1] && bare(after[2]);
  if (other && /^[\w#]+(?: [\w#]+)?$/.test(other)) return { do: "set", value: other };
  return null;
}

/** What `s` ("@" for the control) asks of a control. */
function forControl(c: Control, t: string): Omit<Command, "control"> | "how" | null {
  const s = shorten(t);
  if (/^(?:set|put|change|switch|make|turn|move|adjust|control|alter|tweak|different|new)(?: to)? @$/.test(s)) return "how";
  if (c.kind === "number") return number(c, s) ?? unknown(s);
  if (c.kind === "choice") return choice(c, amounts(t));
  if (s === "@") return "how"; // only its name
  const on = onOff(c, s);
  if (on === "toggle") return { do: "toggle" };
  if (on !== null) return { do: "set", value: on };
  // "Turn the metronome down" is about the metronome, but it only goes on or off: the gate says so.
  if (new RegExp(`^${VERB}@ (?:(?:BIT|LOT|FULL) )?(?:${UP}|${DOWN}|louder|quieter|softer|faster|slower)(?: BIT| LOT)?$|^${VERB}(?:BIT |LOT )?(?:${UP}|${DOWN}|louder|quieter|softer) @(?: BIT| LOT)?$`).test(s)) return { do: "nudge" };
  return unknown(s);
}

function unknown(s: string): Omit<Command, "control"> | null {
  const m = s.match(/^(?:set|put|change|switch|make|turn) @ to ([\w#]+)$/);
  return m && { do: "set", value: m[1] };
}

const COMPARED = CONTROLS.filter((c): c is NumberControl => c.kind === "number" && !!c.alone);

/** A number inside the control's range, or something that isn't an exact number. */
const inRange = ({ control: id, value }: Command) => {
  const c = control(id);
  return c.kind !== "number" || typeof value !== "number" || (value >= c.min && value <= c.max);
};

/** One clause about a control. `it`: the control touched last. */
export function clause(raw: string, it?: string): Said | null {
  const s = shorten(raw.replace(/^(?:go|do|do it|make it|make them|play|play it|in) (?=(?:.*\b(?:faster|slower)|(?:half|double) time)$)/, ""));
  for (const c of COMPARED) {
    const own = [...(c.up ?? []), ...(c.down ?? []), ...(c.scales ? ["half time", "double time"] : [])];
    const x = new RegExp(`\\b(?:${own.join("|")})\\b`).test(s) && (number(c, `@ ${s}`) ?? number(c, s));
    if (x) return { commands: [{ ...x, control: c.id }] }; // "faster", "half time": words that belong to one control
  }
  for (const c of CONTROLS) if (c.kind === "on/off" && c.opposite && onOff(c, s) === false) return { commands: [{ do: "set", control: c.id, value: false }] };
  const named = findName(raw);
  if (named) {
    const found = named.ids.map((id) => [id, forControl(control(id), named.rest)] as const).filter((x) => x[1]);
    if (!found.length) return null;
    const all = found.flatMap(([control, x]) => (x === "how" || !x ? [] : [{ ...x, control }]));
    if (!all.length) return { how: found[0][0] };
    const fitting = all.filter(inRange); // "sensitivity 80" can only be one of them
    const commands = fitting.length ? fitting : all;
    return commands.length > 1 ? { which: commands } : { commands };
  }
  return it ? followUp(raw, it) : null;
}

const PRONOUN = /^(set|make|turn|put|change|move|switch) (?:it|that|this)\b/;
const COMPARISON = new RegExp(`^(?:BIT |LOT |FULL )?(?:${UP}|${DOWN})\\b|^${N} (?:more|less|higher|lower)$|^(?:back )?to normal$|^${N} (?:up|down)$|^(?:BIT|LOT)$`);

/** "A bit more", "turn it off", "up 10": about the control touched last. */
function followUp(t: string, id: string): Said | null {
  const s = PRONOUN.test(t) ? t.replace(PRONOUN, "$1 @") : COMPARISON.test(digits(shorten(t))) ? `@ ${amounts(t)}` : null;
  const x = s && forControl(control(id), s.replace(/^@ (BIT|LOT)$/, "@ $1 more"));
  return x && x !== "how" ? { commands: [{ ...x, control: id }] } : null;
}

/** Only a control's name, which borrows its verb from the words before: "turn off the metronome and *the seventh chords*". */
export const onlyNamed = (t: string) => /^(?:turn |switch )?@$/.test(shorten(findName(t)?.rest ?? ""));

const JOINS = / (?:and then|and also|then|also|and|but) /;

/** A sentence that is only about controls, in order. Null when any part of it isn't. */
export function sentence(t: string, it?: string): Said | null {
  const whole = clause(t, it);
  if (whole) return whole;
  const parts = t.split(JOINS).map((p) => p.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  const one = (said: Said | null) => (said && "commands" in said ? said.commands[0] : null);
  const lent = parts.filter((p) => !onlyNamed(p)).map((p) => one(clause(p))).find((c) => typeof c?.value === "boolean")?.value;
  const commands: Command[] = [];
  for (const p of parts) {
    const id = onlyNamed(p) && lent !== undefined ? findName(p)!.ids[0] : null;
    const c: Command | null = id && control(id).kind === "on/off" ? { do: "set", control: id, value: lent } : one(clause(p, commands.at(-1)?.control ?? it));
    if (!c) return null;
    commands.push(c);
  }
  return { commands };
}

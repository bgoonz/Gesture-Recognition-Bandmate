// The one place where Kazoo's sign actions meet the code for signs. When signs change, this
// file is what has to follow.
import type { SignAction } from "../core/controls/actions";
import type { Call } from "../core/controls/calls";
import type { Choice } from "../core/controls/types";
import { describeIntent, PATTERN_IDS, PATTERN_LAYER, type Intent, type Layer, type PatternId } from "../core/intents/intents";
import { NAMED_PROGRESSIONS, parseProgression, type Progression, type ProgressionName } from "../core/music/progression";
import { changesCalled, describeModifier, listChanges, sayToAdd, unusedChanges } from "../core/signs/modifierNames";
import { changesFor, describeChange, canShare, kindOf, modifiersFor, newModifier, sameChange, type Change } from "../core/signs/modifiers";
import { findSign, renameSign, signsCalled, spokenKey } from "../core/signs/names";
import { isBuiltIn, REST_ID, sampleCount, type Modifier, type Sign } from "../core/signs/types";
import type { Bandmate } from "./Bandmate";

type Given = Record<string, unknown>;

/** The sign in front of the camera. */
const THIS_SIGN = /^(?:this|that)(?: sign| one)?$|^the sign (?:i m|i'm|i am) /i;

/** The progression in the arguments, or null when they don't say. */
export function namedOrGiven(app: Bandmate, a: Given): Progression | null {
  if (a.chords !== undefined) return parseProgression(a.chords);
  return a.name === undefined ? null : NAMED_PROGRESSIONS[a.name as ProgressionName][app.settings.mode];
}

function signNamed(app: Bandmate, name: unknown): Sign {
  if (THIS_SIGN.test(String(name))) {
    const shown = app.shownSign();
    if (!shown) throw new Error("I don't see one of your signs. Hold it up while you say it");
    return shown;
  }
  const sign = findSign(app.signs, String(name));
  if (sign) return sign;
  const names = app.signs.filter((s) => s.id !== REST_ID).map((s) => s.name);
  throw new Error(names.length ? `no sign called ${name}; you have ${names.join(", ")}` : "no signs yet: teach one in Train first");
}

/** It could mean any of these. */
class Which extends Error {
  constructor(readonly choices: Choice[]) {
    super("say which one");
  }
}

/** The only one, or a question which one it is. */
function theOne<T>(found: readonly T[], choice: (x: T) => Choice): T {
  if (found.length > 1) throw new Which(found.map(choice));
  return found[0];
}

/** What only a click in Train may do. */
class ByHand extends Error {
  constructor(why: string, readonly sign: Sign, readonly modifier: Modifier) {
    super(why);
  }
}

/** For modifiers a sign may also be called by what it does: "the four chord". */
const signMeant = (app: Bandmate, a: Given): Sign => theOne(signsCalled(app.signs, String(a.sign)), (s) => ({ label: s.name, args: { ...a, sign: s.name } })) ?? signNamed(app, a.sign);

const noModifiers = ({ name, intent }: Sign) => (intent.type === "NONE" ? `${name} plays nothing yet. Choose what it plays first` : `${name} can't have modifiers, because of what it does: ${describeIntent(intent)}`);

/** What a modifier on this sign should do. What the sign does decides what is possible. */
function changeMeant(sign: Sign, a: Given): Change {
  const possible = changesFor(sign.intent);
  if (!possible.length) throw new Error(noModifiers(sign));
  const change = theOne(changesCalled(possible, String(a.change)), (c) => ({ label: describeChange(c), args: { ...a, change: describeChange(c) } }));
  if (!change) throw new Error(`a modifier on ${sign.name} can be ${listChanges(possible)}`);
  return change;
}

/** The modifier of the sign's own that is meant. */
function modifierMeant(app: Bandmate, sign: Sign, a: Given): Modifier {
  const own = sign.modifiers ?? [];
  const from = (m: Modifier) => app.signs.find((s) => s.modifiers?.includes(m))!.name;
  const named = (all: readonly Modifier[]) => {
    const changes = a.modifier === undefined ? all.map((m) => m.change) : changesCalled(all.map((m) => m.change), String(a.modifier));
    return all.filter((m) => changes.includes(m.change));
  };
  const found = named(own);
  if (!found.length) {
    const [borrowed] = named(modifiersFor(app.signs, sign).filter((m) => !own.includes(m)));
    if (borrowed) throw new Error(`that modifier was taught on ${from(borrowed)}, so ask for it there`);
    throw new Error(own.length ? `${sign.name} has no such modifier; it has ${listChanges(own.map((m) => m.change))}` : `${sign.name} has no modifier yet`);
  }
  if (found.length > 1 && found.every((m) => sameChange(m.change, found[0].change))) throw new Error(`${sign.name} has two modifiers that do the same, so pick one in Train`);
  return theOne(found, (m) => ({ label: describeChange(m.change), args: { ...a, modifier: describeChange(m.change) } }));
}

/** Two modifiers that do the same would only get in each other's way. */
function notTwice(app: Bandmate, sign: Sign, change: Change, except?: Modifier) {
  const twin = modifiersFor(app.signs, sign).find((m) => m !== except && sameChange(m.change, change));
  if (!twin) return;
  const own = sign.modifiers?.includes(twin);
  throw new Error(own ? `${sign.name} already has that modifier${twin.takes.length ? "" : ". Record it in Train"}` : `that modifier already works on ${sign.name}: it was taught on ${app.signs.find((s) => s.modifiers?.includes(twin))!.name}`);
}

/** Why a section can't be played. */
export function noSection(app: Bandmate, name: unknown): string {
  const saved = app.sections.all().map((s) => s.name);
  if (saved.length) return `no section called ${name}; you have ${saved.join(", ")}`;
  return `no section called ${name} yet. While it plays, say “save this as the ${name}”`;
}

function signIntent(app: Bandmate, a: Given): Intent {
  const which = (v: unknown, what: string) => {
    if (typeof v !== "number") throw new Error(`say which ${what}`);
    return v;
  };
  switch (a.action as SignAction) {
    case "last_change":
      if (!app.lastAdded) throw new Error("I haven't added anything yet to put on a sign");
      return app.lastAdded;
    case "chord": return { type: "SET_CHORD", degree: which(a.degree, "chord, 1 to 7") - 1 };
    case "chord_off": return { type: "CHORD_OFF" };
    case "drone": return { type: "DRONE_TOGGLE" };
    case "stop_rhythms": return { type: "RHYTHM_STOP" };
    case "scene": return { type: "SET_SCENE", scene: which(a.scene, "scene, 1 to 8") };
    case "stop_all": return { type: "STOP_ALL" };
    case "nothing": return { type: "NONE" };
    case "rhythm": {
      // Just "the rhythm" means the one that's playing.
      const playing = app.player.list();
      const pattern = (a.pattern ?? (playing.length === 1 ? playing[0] : undefined)) as PatternId;
      if (PATTERN_IDS.includes(pattern) && writtenInstead(app, pattern)) return { type: "LAYER_TOGGLE", layer: PATTERN_LAYER[pattern] };
      if (!PATTERN_IDS.includes(pattern)) throw new Error("say which rhythm: shaker, congas, bass or arpeggio");
      return { type: "RHYTHM_TOGGLE", pattern };
    }
    case "loop_that": return { type: "LOOP_THAT", ...(a.bars !== undefined && { bars: Number(a.bars) }) };
    case "remove_loop_layer": return { type: "LOOP_LESS" };
    case "layer":
      if (!a.layer) throw new Error("say which layer: drums, percussion, bass, riff, chords or loop");
      return { type: "LAYER_TOGGLE", layer: a.layer as Layer };
    case "section": {
      const section = app.sections.named(String(a.section ?? ""));
      if (!section) throw new Error(noSection(app, a.section));
      return { type: "PLAY_SECTION", name: section.name };
    }
    case "progression": {
      const p = namedOrGiven(app, a) ?? app.progression.current;
      if (!p) throw new Error("say which chords, for example one four five");
      return { type: "PROGRESSION_TOGGLE", progression: p };
    }
  }
}

/** "The bass" is the written bass line when that is what plays. */
const writtenInstead = (app: Bandmate, pattern: PatternId) =>
  (pattern === "bassGroove" || pattern === "arp") && !app.player.isOn(pattern) && app.player.parts().some((p) => p.kind === PATTERN_LAYER[pattern]);

/** The actions that add something a sign can do. */
const ADDS = new Set(["set_chord", "chord_off", "drone", "rhythm", "play_progression", "play_part", "drum_beat", "change_drums", "play_kept_part", "launch_scene", "mute_layer", "save_section", "play_section", "loop_that", "remove_loop_layer"]);

/** What the action depends on is what is playing or was just added, and an earlier part of the request supplies it. */
function supplied(app: Bandmate, a: Given, earlier: readonly Call[]): boolean {
  if (a.action === "section") return earlier.some((c) => c.name === "save_section" && spokenKey(String(c.args.name)) === spokenKey(String(a.section)));
  if (a.action === "last_change") return earlier.some((c) => ADDS.has(c.name));
  if (a.action === "progression" && !a.chords && !a.name) return earlier.some((c) => c.name === "play_progression");
  if (a.action !== "rhythm" || a.pattern) return false;
  let playing: unknown[] = app.player.list();
  for (const { name, args } of earlier) {
    if (name === "rhythms_only") playing = [args.pattern];
    if (name !== "rhythm") continue;
    if (args.pattern === "all") playing = args.on ? [...PATTERN_IDS] : [];
    else playing = [...playing.filter((p) => p !== args.pattern), ...(args.on ? [args.pattern] : [])];
  }
  return playing.length === 1;
}

function vocabularyNamed(app: Bandmate, a: Given) {
  const wanted = String(a.name).toLowerCase();
  const all = app.vocabularies();
  return all.find((x) => x.name.toLowerCase() === wanted) ?? all.find((x) => x.name.toLowerCase().includes(wanted));
}

const DO: Record<string, (app: Bandmate, a: Given, earlier: readonly Call[]) => () => string> = {
  use_vocabulary(app, a) {
    const set = vocabularyNamed(app, a);
    if (!set) throw new Error(`no sign set called ${a.name}; you have ${app.vocabularies().map((x) => x.name).join(", ")}`);
    return () => {
      app.useVocabulary(set.id);
      return `using the ${set.name} signs`;
    };
  },

  rename_sign(app, a) {
    const sign = signNamed(app, a.sign);
    const spoken = String(a.name).trim();
    return () => {
      app.renameSign(sign.id, spoken.charAt(0).toUpperCase() + spoken.slice(1));
      return `${sign.name} is now called ${signNamed(app, spoken).name}`;
    };
  },

  assign_sign(app, a, earlier) {
    const sign = signNamed(app, a.sign);
    if (isBuiltIn(sign.id)) throw new Error(`“${sign.name}” always pauses and carries on, so that you can rely on it. Use another sign`);
    const act = () => {
      const intent = signIntent(app, a);
      app.updateSign(sign.id, { intent });
      return `${sign.name}: ${describeIntent(intent)} (was ${describeIntent(sign.intent)})`;
    };
    if (!supplied(app, a, earlier)) signIntent(app, a); // throws when it can't
    return act;
  },

  change_modifier(app, a) {
    const sign = signMeant(app, a);
    const modifier = modifierMeant(app, sign, a);
    const change = changeMeant(sign, a);
    notTwice(app, sign, change, modifier);
    return () => {
      app.updateModifier(sign.id, modifier.id, { change, shared: modifier.shared && canShare(change) });
      return `${sign.name} with its modifier: ${describeChange(change)} (was ${describeChange(modifier.change)})`;
    };
  },

  add_modifier(app, a) {
    const sign = signMeant(app, a);
    const change = changeMeant(sign, a);
    notTwice(app, sign, change);
    return () => {
      app.addModifier(sign.id, change);
      return `${sign.name} has a new modifier: ${describeChange(change)}. ${sampleCount(sign) ? `Press Record next to it, on ${sign.name} in Train` : `Record ${sign.name} first, then the modifier, in Train`}`;
    };
  },

  remove_modifier(app, a) {
    const sign = signMeant(app, a);
    const modifier = modifierMeant(app, sign, a);
    // Undo is forgotten when the page closes, and a recording must never be lost that way.
    if (modifier.takes.length) throw new ByHand(`“${describeChange(modifier.change)}” on ${sign.name} has a recording. Remove it by hand, in Train`, sign, modifier);
    const elsewhere = app.signs.some((s) => s !== sign && modifiersFor(app.signs, s).includes(modifier));
    return () => {
      app.removeModifier(sign.id, modifier.id);
      return `${sign.name} no longer has the modifier ${describeChange(modifier.change)}${elsewhere ? `, and neither do your other ${kindOf(sign.intent)} signs` : ""}. Say “undo” to get it back`;
    };
  },

  sign_modifiers(app, a) {
    const sign = signMeant(app, a);
    const [example] = unusedChanges(app.signs, sign);
    const say = example ? `Say “${sayToAdd(sign, example)}”` : "It has them all";
    return () => {
      const possible = changesFor(sign.intent);
      if (!possible.length) return noModifiers(sign);
      if (a.show === "example") return `Yes. ${say}`;
      if (a.show === "can have") return `Modifiers on ${sign.name} can be ${listChanges(possible)}. ${say}`;
      const own = sign.modifiers ?? [];
      const all = modifiersFor(app.signs, sign);
      const works = [...own, ...all.filter((m) => !own.includes(m))].map((m) => (own.includes(m) ? describeModifier(m) : `${describeModifier(m)}, from ${app.signs.find((s) => s.modifiers?.includes(m))!.name}`));
      return works.length ? `Modifiers on ${sign.name}: ${works.join("; ")}` : `${sign.name} has no modifiers. ${say}`;
    };
  },
};

/** The signs as the earlier parts of a request will leave them. */
function signsAfter(app: Bandmate, earlier: readonly Call[]): Sign[] {
  let signs = app.signs;
  for (const { name, args: a } of earlier) {
    const then: Bandmate = withSigns(app, signs);
    if (name === "use_vocabulary") {
      const set = vocabularyNamed(app, a);
      signs = set?.signs ?? signs;
      continue;
    }
    if (!["rename_sign", "assign_sign", "add_modifier", "change_modifier", "remove_modifier"].includes(name)) continue;
    const sign = name === "rename_sign" || name === "assign_sign" ? signNamed(then, a.sign) : signMeant(then, a);
    const put = (patch: Partial<Sign>) => (signs = signs.map((s) => (s === sign ? { ...s, ...patch } : s)));
    if (name === "rename_sign") signs = renameSign(signs, sign.id, String(a.name));
    else if (name === "assign_sign") put({ intent: signIntent(then, a) });
    else if (name === "add_modifier") put({ modifiers: [...(sign.modifiers ?? []), newModifier(signs, sign, changeMeant(sign, a))!] });
    else {
      const modifier = modifierMeant(then, sign, a);
      put({ modifiers: name === "remove_modifier" ? sign.modifiers!.filter((m) => m !== modifier) : sign.modifiers!.map((m) => (m === modifier ? { ...m, change: changeMeant(sign, a) } : m)) });
    }
  }
  return signs;
}

const withSigns = (app: Bandmate, signs: Sign[]): Bandmate => Object.create(app, { signs: { value: signs } });
/** These depend on what a sign does and has, which an earlier part of the request may change. */
const ON_MODIFIERS = new Set(["add_modifier", "change_modifier", "remove_modifier", "sign_modifiers"]);

/** An undo in the same request would leave a removed modifier with no way back. */
export const undoWithModifier = (name: string, earlier: readonly Call[]) =>
  [name, ...earlier.map((c) => c.name)].includes("undo") && [name, ...earlier.map((c) => c.name)].some((n) => ON_MODIFIERS.has(n) && n !== "sign_modifiers");

export const isSignAction = (name: string) => name in DO;

/** Why a sign action can't be done now, what it could mean when that isn't clear, or null. */
export function signProblem(app: Bandmate, name: string, a: Given, earlier: readonly Call[]): string | Choice[] | null {
  let then = app;
  if (ON_MODIFIERS.has(name) && earlier.length) {
    try {
      then = withSigns(app, signsAfter(app, earlier));
    } catch {
      return "ask me for the modifier by itself, after the rest"; // "put that on sign one": what it will do isn't known yet
    }
  }
  try {
    DO[name](then, a, earlier);
    return null;
  } catch (e) {
    if (e instanceof ByHand) app.showModifier(e.sign.id, e.modifier.id); // nothing changes, but its button is in view
    return e instanceof Which ? e.choices : (e as Error).message;
  }
}

export const runSignAction = (app: Bandmate, name: string, a: Given): string => DO[name](app, a, [])();

/** For the AI: the modifiers a sign has and could have. */
export function signModifiers(app: Bandmate, sign: Sign): string {
  const has = modifiersFor(app.signs, sign).map((m) => describeChange(m.change));
  const can = changesFor(sign.intent);
  return `${has.length ? `; modifiers: ${has.join(", ")}` : ""}${can.length ? `; modifiers can be ${listChanges(can)}` : ""}`;
}

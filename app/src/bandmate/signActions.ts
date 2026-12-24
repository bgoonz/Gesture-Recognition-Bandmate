// The one place where Kazoo's sign actions meet the code for signs. When signs change, this
// file is what has to follow.
import type { SignAction } from "../core/controls/actions";
import type { Call } from "../core/controls/calls";
import { tidy } from "../core/controls/words";
import { describeIntent, PATTERN_IDS, PATTERN_LAYER, type Intent, type Layer, type PatternId } from "../core/intents/intents";
import { NAMED_PROGRESSIONS, parseProgression, type Progression, type ProgressionName } from "../core/music/progression";
import { changesFor, describeChange, canShare } from "../core/signs/modifiers";
import { findSign, spokenKey } from "../core/signs/names";
import { isBuiltIn, REST_ID, type Sign } from "../core/signs/types";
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
    case "layer":
      if (!a.layer) throw new Error("say which layer: drums, percussion, bass, riff or chords");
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
const ADDS = new Set(["set_chord", "chord_off", "drone", "rhythm", "play_progression", "play_part", "drum_beat", "change_drums", "play_kept_part", "launch_scene", "mute_layer", "save_section", "play_section"]);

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

const DO: Record<string, (app: Bandmate, a: Given, earlier: readonly Call[]) => () => string> = {
  use_vocabulary(app, a) {
    const wanted = String(a.name).toLowerCase();
    const all = app.vocabularies();
    const set = all.find((x) => x.name.toLowerCase() === wanted) ?? all.find((x) => x.name.toLowerCase().includes(wanted));
    if (!set) throw new Error(`no sign set called ${a.name}; you have ${all.map((x) => x.name).join(", ")}`);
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
    const sign = signNamed(app, a.sign);
    const [modifier, ...others] = sign.modifiers ?? [];
    if (!modifier) throw new Error(`${sign.name} has no modifier yet. Add and record one in Train`);
    if (others.length) throw new Error(`${sign.name} has more than one modifier, so pick it in Train`);
    const wanted = tidy(String(a.change)).replace(/\b(?:one|two|four|eight)\b/g, (w) => ({ one: "1", two: "2", four: "4", eight: "8" })[w]!);
    const choices = changesFor(sign.intent);
    const said = choices.map((c) => tidy(describeChange(c)).replace(/\bone\b/g, "1"));
    const exact = said.indexOf(wanted);
    const change = choices[exact >= 0 ? exact : said.findIndex((s) => ` ${s} `.includes(` ${wanted} `))];
    if (!change) throw new Error(`that modifier can be ${choices.slice(0, 6).map(describeChange).join(", ")}`);
    return () => {
      app.updateModifier(sign.id, modifier.id, { change, shared: modifier.shared && canShare(change) });
      return `${sign.name} with its modifier: ${describeChange(change)} (was ${describeChange(modifier.change)})`;
    };
  },
};

export const isSignAction = (name: string) => name in DO;

/** Why a sign action can't be done now, or null. */
export function signProblem(app: Bandmate, name: string, a: Given, earlier: readonly Call[]): string | null {
  try {
    DO[name](app, a, earlier);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

export const runSignAction = (app: Bandmate, name: string, a: Given): string => DO[name](app, a, [])();

// Runs Kazoo's tool calls against the app, and describes the app's state to the AI.
import type { Run } from "../core/ai/assistant";
import { toCommands } from "../core/controls/actions";
import type { Call } from "../core/controls/calls";
import { control } from "../core/controls/catalogue";
import { settingValues } from "../core/controls/tools";
import type { Choice, Command } from "../core/controls/types";
import { record } from "../core/controls/undo";
import { describeIntent, KNOBS, LAYERS, PATTERN_IDS, PATTERN_LABELS, PATTERN_LAYER, type Intent, type Layer, type PatternId } from "../core/intents/intents";
import { spokenKey } from "../core/signs/names";
import { findSaved, newName } from "../core/music/savedNames";
import { pickProgression } from "../core/music/progression";
import { layerOf } from "../core/music/playing";
import { ROMAN } from "../core/music/theory";
import { drumPart, parsePart, PART_KINDS, type Part, type PartKind } from "../core/rhythm/part";
import { BASIC_KIT, INSTRUMENTS, type Instrument } from "../core/strudel/drums";
import type { SignProblem } from "../core/signs/tuning";
import { newId, REST_ID } from "../core/signs/types";
import type { Bandmate } from "./Bandmate";
import { goTo } from "./sections";
import { isSignAction, namedOrGiven, noSection, runSignAction, signModifiers, signProblem, undoWithModifier } from "./signActions";

const num = (v: unknown) => {
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`"${v}" is not a number`);
  return n;
};
function bool(v: unknown): boolean {
  if (typeof v !== "boolean") throw new Error("say on or off");
  return v;
}

function knobIndex(v: unknown): number {
  const i = KNOBS.findIndex((k) => k.toLowerCase() === String(v).toLowerCase());
  if (i < 0) throw new Error(`say which knob: ${KNOBS.join(", ")}`);
  return i;
}

/** A number of bars from a tool's arguments, or undefined when it isn't given. */
function barCount(v: unknown): number | undefined {
  if (v === undefined) return undefined;
  const n = Math.round(num(v));
  if (n < 1 || n > 32) throw new Error("give 1 to 32 bars");
  return n;
}

/** What a tool call adds, as something a sign can do: for "put that on sign two". */
function addedBy(app: Bandmate, name: string, a: Record<string, unknown>): Intent | null {
  switch (name) {
    case "set_chord": return { type: "SET_CHORD", degree: Number(a.degree) - 1 };
    case "chord_off": return { type: "CHORD_OFF" };
    case "drone": return { type: "DRONE_TOGGLE" };
    case "rhythm": return a.pattern === "all" ? { type: "RHYTHM_STOP" } : { type: "RHYTHM_TOGGLE", pattern: a.pattern as PatternId };
    case "play_progression": return app.progression.current && { type: "PROGRESSION_TOGGLE", progression: app.progression.current };
    case "play_part":
    case "drum_beat":
    case "change_drums":
    case "play_kept_part": {
      const part = app.player.parts().at(-1);
      return part ? { type: "PART_TOGGLE", part } : null;
    }
    case "launch_scene": return { type: "SET_SCENE", scene: Number(a.scene) };
    case "loop_that": return { type: "LOOP_THAT", ...(a.bars !== undefined && { bars: num(a.bars) }) };
    case "remove_loop_layer": return { type: "LOOP_LESS" };
    case "mute_layer": return { type: "LAYER_TOGGLE", layer: a.layer as Layer };
    case "save_section":
    case "play_section": {
      const section = app.sections.named(String(a.name));
      return section ? { type: "PLAY_SECTION", name: section.name } : null;
    }
    default: return null;
  }
}

/** Commands to controls go through the gate, whichever tool they came from. */
function runControls(app: Bandmate, commands: Command[], { source, changes }: Run): string {
  const before = app.settings;
  const done = app.controls.run(commands, source);
  record(changes, done.changes, before);
  if (done.changes.some((c) => c.control === "time_signature")) app.expectConfirmation();
  return done.reply;
}

export function executeTool(app: Bandmate, name: string, a: Record<string, unknown>, run: Run): string {
  const commands = toCommands(name, a);
  if (commands) return runControls(app, commands, run);
  const result = isSignAction(name) ? runSignAction(app, name, a) : app.timed(run.when, () => runTool(app, name, a, run));
  if (name !== "status" && name !== "help") app.controls.touched = null; // "again" and "a bit more" are no longer about a setting
  app.lastAdded = addedBy(app, name, a) ?? app.lastAdded;
  return result;
}

/** Why a tool can't do this now, or null: what only the app knows, checked before anything in the request runs. */
export function toolProblem(app: Bandmate, name: string, a: Record<string, unknown>, earlier: readonly Call[]): string | readonly Choice[] | null {
  if (undoWithModifier(name, earlier)) return "ask me for the undo and the modifier one at a time";
  if (isSignAction(name)) return signProblem(app, name, a, earlier);
  if (name === "play_kept_part" && !app.keptPart(a)) return `no kept part called ${a.name}`;
  if (name === "play_section" && !app.sections.named(String(a.name)) && !saves(earlier, a.name)) return noSection(app, a.name);
  if (name === "rename_saved") {
    try {
      savedThing(app, a);
    } catch (e) {
      return (e as Error).message;
    }
  }
  if (name === "change_drums") {
    const drums = drumsAfter(app, earlier);
    return drums && !drums.kit ? writtenDrums(drums, a) : null;
  }
  if (name === "play_part") {
    try {
      newPart(app, a);
    } catch (e) {
      return (e as Error).message;
    }
  }
  return null;
}

const saves = (earlier: readonly Call[], name: unknown) => earlier.some((c) => c.name === "save_section" && spokenKey(String(c.args.name)) === spokenKey(String(name)));

/** What "rename X to Y" is about, and how to do it. Throws when there is no X, or Y is taken. */
function savedThing(app: Bandmate, { name, new_name }: Record<string, unknown>): { from: string; rename: (to: string) => void } {
  const [spoken, to] = [String(name), String(new_name)];
  const section = app.sections.named(spoken);
  const part = section ? undefined : app.keptPart({ name });
  if (section) {
    newName(app.sections.all(), to, section);
    return { from: section.name, rename: (n) => app.sections.rename(section, n) };
  }
  if (!part) throw new Error(`no kept part or section called ${spoken}`);
  newName(app.keptParts(), to, part);
  return { from: part.name, rename: (n) => app.renamePart(part.id, n) };
}

/** Drums that were written can't be changed by instrument. */
function writtenDrums({ name }: Pick<Part, "name">, a: Record<string, unknown>): string {
  const [add, remove] = [instruments(a.add), instruments(a.remove)];
  return `"${name}" was written as a whole. Ask me to rewrite the drums ${add.length ? `with ${add.join(" and ")}` : `without ${remove.join(" and ")}`}`;
}

/** The drums that will be playing once the earlier calls of a request have run. */
function drumsAfter(app: Bandmate, earlier: readonly Call[]): Pick<Part, "name" | "kit"> | undefined {
  let drums: Pick<Part, "name" | "kit"> | undefined = app.player.parts().find((p) => p.kind === "drums");
  for (const { name, args: a } of earlier) {
    if (name === "drum_beat") drums = (Array.isArray(a.instruments) && a.instruments.length) || !app.lastDrums ? { name: "drums", kit: BASIC_KIT } : app.lastDrums;
    else if (name === "play_part" && a.kind === "drums") drums = { name: String(a.name) };
    else if (name === "play_kept_part") {
      const kept = app.keptPart(a);
      if (kept?.kind === "drums") drums = kept;
    } else if (name === "stop_all" || (name === "stop_part" && (!a.kind || a.kind === "all" || a.kind === "drums"))) drums = undefined;
  }
  return drums;
}

const newPart = (app: Bandmate, a: Record<string, unknown>) => parsePart(a, { id: newId("part"), meter: app.settings.meter, request: app.request });

const instruments = (v: unknown): Instrument[] => {
  const list = Array.isArray(v) ? v : [];
  const unknown = list.find((i) => !INSTRUMENTS.includes(i));
  if (unknown !== undefined) throw new Error(`no ${unknown}; the kit has ${INSTRUMENTS.join(", ")}`);
  return list;
};

/** A new layer starts as loud as it was written, whatever the last one was turned down to. */
function playNew(app: Bandmate, part: Part) {
  if (!app.player.parts().some((p) => p.kind === part.kind)) app.layers.setLevel(part.kind, 100);
  app.playPart(part, "Kazoo");
  app.expectConfirmation();
}

function playDrums(app: Bandmate, kit: Instrument[]): string {
  const part = drumPart(kit, { id: newId("part"), meter: app.settings.meter, request: app.request });
  playNew(app, part);
  return `${part.name} ${from(app)}`;
}

/** When a rhythm or a part that is changed now will be heard. */
const at = (app: Bandmate) => (app.quantize === "none" && app.clock.running ? "right away" : "at the next bar");
const from = (app: Bandmate) => (at(app) === "right away" ? "right away" : "from the next bar");

/** "The drums" means everything a drummer's percussionist plays, built in or written. */
function stopDrums(app: Bandmate) {
  app.player.stopParts("drums");
  app.player.stopParts("percussion");
  app.player.stop("shaker");
  app.player.stop("congas");
}

/** Record which controls something else changed, so that undo can put them back. */
function recording(app: Bandmate, { changes }: Run, ids: string[], change: () => string): string {
  const before = app.settings;
  const reply = change();
  const value = (id: string, settings: Bandmate["settings"]) => control(id).get({ settings });
  record(changes, ids.map((id) => ({ control: id, old: value(id, before), new: value(id, app.settings) })).filter((c) => c.old !== c.new), before);
  return reply;
}

/** "The loop" is a chord loop when nothing was looped by hand. */
const theLoop = (app: Bandmate, layer: Layer): Layer => (layer === "loop" && !app.loops.layers.length && !app.layers.isMuted("loop") && (app.progression.current || app.layers.isMuted("chords")) ? "chords" : layer);

const SIGN_TUNING = ["sign_sensitivity", "hold_ms"];

function runTool(app: Bandmate, name: string, a: Record<string, unknown>, run: Run): string {
  switch (name) {
    case "play_part": {
      const part = newPart(app, a);
      playNew(app, part);
      return `${part.name} ${from(app)}`;
    }
    case "drum_beat": {
      const kit = instruments(a.instruments);
      const last = app.lastDrums;
      if (!kit.length && app.layers.bringBack("drums")) {
        app.expectConfirmation();
        return `drums back ${from(app)}`;
      }
      if (kit.length || !last) return playDrums(app, kit.length ? kit : BASIC_KIT);
      app.playPart(last, "Kazoo");
      app.expectConfirmation();
      return `${last.name} ${from(app)}`;
    }
    case "change_drums": {
      const drums = app.player.parts().find((p) => p.kind === "drums");
      const add = instruments(a.add);
      const remove = instruments(a.remove);
      if (!drums) return add.length ? playDrums(app, add) : "no drum beat is playing";
      if (!drums.kit) throw new Error(writtenDrums(drums, a));
      const kit = [...drums.kit.filter((i) => !remove.includes(i)), ...add];
      if (kit.length) return playDrums(app, kit);
      stopDrums(app);
      app.expectConfirmation();
      return `drums stop ${at(app)}`;
    }
    case "play_kept_part": {
      const part = app.keptPart(a);
      if (!part) throw new Error(`no kept part called ${a.name}`);
      app.playPart(part, "Kazoo");
      app.expectConfirmation();
      return `${part.name}, one you kept, ${from(app)}`;
    }
    case "stop_part":
      for (const kind of PART_KINDS) if (!a.kind || a.kind === "all" || a.kind === kind) app.layers.remember(kind);
      if (a.kind === "drums") stopDrums(app);
      else app.player.stopParts(a.kind === "all" ? undefined : (a.kind as PartKind | undefined));
      app.expectConfirmation();
      return `${!a.kind || a.kind === "all" ? "everything I wrote" : a.kind} ${a.kind === "drums" ? "stop" : "stops"} ${at(app)}`;
    case "keep_part":
      return app.keepPart(a.kind as PartKind | undefined, a.name as string | undefined);
    case "rhythms_only": {
      const id = a.pattern as PatternId;
      if (!PATTERN_IDS.includes(id)) throw new Error(`no rhythm ${a.pattern}`);
      PATTERN_IDS.forEach((p) => (p === id ? app.player.start(p) : app.player.stop(p)));
      app.expectConfirmation();
      return `just the ${PATTERN_LABELS[id].toLowerCase()} ${from(app)}`;
    }
    case "drop_out":
      return app.arranger.dropOut(a.bars === 0 ? undefined : barCount(a.bars));
    case "come_back":
      app.expectConfirmation();
      return app.arranger.comeBack();
    case "fade_out":
      return app.arranger.fadeOut(barCount(a.bars) ?? 4);
    case "ramp_knob": {
      const k = knobIndex(a.knob);
      return app.arranger.rampKnob(k, Math.max(0, Math.min(127, num(a.value))), barCount(a.bars) ?? 4);
    }
    case "remove_last_chord":
      if (!app.progression.current) return "no chord loop is playing";
      app.progression.removeLast();
      return `chords ${app.describeProgression(app.progression.current)}`;
    case "status":
      return app.nowPlaying();
    case "help":
      return `Try: ${app.suggestions().slice(0, 4).map((x) => `"${x}"`).join(", ")}`;
    case "set_chord": {
      const degree = Math.round(num(a.degree)) - 1;
      if (degree < 0 || degree > 6) throw new Error("degree must be 1 to 7");
      app.runIntent({ type: "SET_CHORD", degree }, "Kazoo");
      return `chord ${ROMAN[degree]} (${app.engine.chordFor(degree).name})`;
    }
    case "play_progression": {
      const { mode } = app.settings;
      const p = namedOrGiven(app, a) ?? pickProgression(mode, app.progression.current);
      app.playProgression(p, "Kazoo");
      app.expectConfirmation();
      return `${app.describeProgression(p)} from the next bar`;
    }
    case "loop_that": {
      const layers = app.loops.layers.length;
      const said = app.loops.loopThat(barCount(a.bars));
      if (app.loops.layers.length > layers) app.expectConfirmation();
      return said;
    }
    case "remove_loop_layer":
      if (app.loops.layers.length) app.expectConfirmation();
      return app.loops.lessLayers();
    case "stop_loop":
      if (!app.loops.layers.length) return app.progression.current ? runTool(app, "stop_progression", {}, run) : "no loop is playing";
      app.layers.mute("loop");
      app.expectConfirmation();
      return "the loop stops at the next bar. Say “bring back the loop” to hear it again";
    case "stop_progression":
      app.layers.remember("chords");
      if (!app.progression.current) {
        app.runIntent({ type: "CHORD_OFF" }, "Kazoo");
        return "chord off";
      }
      app.stopProgression("Kazoo");
      app.expectConfirmation();
      return "chords stop at the next bar";
    case "chord_off":
      app.runIntent({ type: "CHORD_OFF" }, "Kazoo");
      return "chord off";
    case "drone":
      if (bool(a.on) !== app.droneOn) app.runIntent({ type: "DRONE_TOGGLE" }, "Kazoo");
      return `drone ${bool(a.on) ? "on" : "off"}`;
    case "rhythm": {
      const on = bool(a.on);
      if (a.pattern === "all") {
        if (!on && app.player.list().length) {
          app.runIntent({ type: "RHYTHM_STOP" }, "Kazoo");
          app.expectConfirmation();
        }
        if (on) {
          PATTERN_IDS.forEach((p) => app.player.start(p));
          app.expectConfirmation();
        }
        return `all rhythms ${on ? "start" : "stop"} ${at(app)}`;
      }
      const id = a.pattern as PatternId;
      if (!PATTERN_IDS.includes(id)) throw new Error(`no rhythm ${a.pattern}`);
      if (!on) app.layers.remember(PATTERN_LAYER[id]);
      if (!on && (id === "bassGroove" || id === "arp")) app.player.stopParts(id === "arp" ? "riff" : "bass"); // "stop the bass" means whichever bass
      if (on !== app.player.isOn(id)) {
        app.runIntent({ type: "RHYTHM_TOGGLE", pattern: id }, "Kazoo");
        app.expectConfirmation();
      }
      return `${PATTERN_LABELS[id].toLowerCase()} ${on ? "start" : "stop"}${id === "congas" ? "" : "s"} ${at(app)}`;
    }
    case "set_knob": {
      const k = knobIndex(a.knob);
      app.setMacro(k, a.percent !== undefined ? (num(a.percent) / 100) * 127 : app.macroVals[k] + num(a.change ?? 0));
      return `${KNOBS[k]} ${Math.round((app.macroVals[k] / 127) * 100)}%`;
    }
    case "mute_layer": {
      const layer = theLoop(app, a.layer as Layer);
      const [is, isnt] = layer === "drums" || layer === "chords" ? ["are", "aren't"] : ["is", "isn't"];
      if (bool(a.muted)) {
        if (!app.layers.mute(layer)) return `the ${layer} ${isnt} playing`;
        app.expectConfirmation();
        return `${layer} muted ${layer === "chords" ? "at the next bar" : at(app)}`;
      }
      if (app.layers.bringBack(layer)) {
        app.expectConfirmation();
        return `${layer} back from ${layer === "chords" || at(app) !== "right away" ? "the next bar" : "now"}`;
      }
      const now = app.playing();
      if (now && layerOf(now, layer)) return `the ${layer} ${is} already playing`;
      if (layer === "bass") return runTool(app, "rhythm", { pattern: "bassGroove", on: true }, run); // the built-in one
      if (layer === "drums") return runTool(app, "drum_beat", {}, run);
      return `there ${is} no ${layer} to bring back`;
    }
    case "layer_level": {
      const kind = a.layer as PartKind;
      const { levels } = app.player;
      app.layers.setLevel(kind, a.percent !== undefined ? num(a.percent) : levels[kind] + num(a.change ?? 0));
      return `${kind} at ${levels[kind]}%`;
    }
    case "save_section": {
      const isNew = !app.sections.named(String(a.name));
      const section = app.sections.save(String(a.name));
      if (!section) return "nothing is playing, so there is nothing to save";
      return `${isNew ? "saved" : "saved over"} ${section.name}. Say “${goTo(section)}” to play it`;
    }
    case "play_section": {
      const section = app.sections.named(String(a.name));
      if (!section) throw new Error(noSection(app, a.name));
      app.expectConfirmation();
      return recording(app, run, ["time_signature"], () => {
        app.runIntent({ type: "PLAY_SECTION", name: section.name }, "Kazoo");
        return `${section.name} from the next bar`;
      });
    }
    case "rename_saved": {
      const { from: was, rename } = savedThing(app, a);
      rename(String(a.new_name));
      return `${was} is now called ${(app.sections.named(String(a.new_name)) ?? findSaved(app.keptParts(), String(a.new_name)))!.name}`;
    }
    case "launch_scene":
      app.runIntent({ type: "SET_SCENE", scene: Math.round(num(a.scene)) }, "Kazoo");
      return `scene ${a.scene}`;
    case "pause":
      return app.pause(bool(a.on));
    case "fix_signs":
      return recording(app, run, SIGN_TUNING, () => app.fixSigns(a.problem as SignProblem));
    case "undo_sign_fix":
      return recording(app, run, SIGN_TUNING, () => app.undoSignFix());
    case "set_mode":
      app.setMode(a.mode === "play" ? "play" : "train");
      return a.mode === "play" ? "now in Play" : "now in Train";
    case "settings_panel":
      app.showSettings(bool(a.open));
      return a.open ? "Settings is open" : "Settings is closed";
    case "show_actions":
      app.showActions(bool(a.on));
      return a.on ? "actions show in the MIDI log" : "actions are hidden from the MIDI log";
    case "clear_log":
      if (a.log === "midi") app.clearLog();
      else app.clearKazooLog();
      return a.log === "midi" ? "MIDI log cleared" : "Kazoo log cleared";
    case "undo":
      return app.undoKazoo();
    case "stop_all":
      app.runIntent({ type: "STOP_ALL" }, "Kazoo");
      return "stopped everything";
  }
  throw new Error(`unknown tool ${name}`);
}

export function aiState(app: Bandmate) {
  const s = app.settings;
  const c = app.engine.currentChord;
  return {
    key: `${s.tonic} ${s.mode}`,
    chord: c ? `${c.numeral} (${c.name})` : "none",
    progression: app.progression.current ? app.describeProgression(app.progression.current) : "none",
    loop: app.loops.describe() || "none",
    drone: app.droneOn,
    rhythms: app.player.list(),
    layers: app.player.parts().map(({ name, kind, meter, code }) => ({ name, kind, writtenIn: meter, code })),
    layerLevels: app.player.levels,
    mutedLayers: LAYERS.filter(app.layers.isMuted),
    sections: app.sections.all().map((x) => x.name),
    keptParts: app.keptParts().map((p) => `${p.name} (${p.kind})`),
    knobs: Object.fromEntries(KNOBS.map((k, i) => [k, app.macroVals[i]])),
    tempo: Math.round(app.clock.bpm),
    timeSignature: s.meter,
    followingDawClock: app.clock.following,
    dawConnected: app.dawConnected,
    vocabulary: app.vocabulary.name,
    settings: settingValues(s),
    vocabularies: app.vocabularies().map((v) => v.name),
    signs: app.signs.filter((x) => x.id !== REST_ID).map((x) => `${x.name}: ${describeIntent(x.intent)}${signModifiers(app, x)}`),
  };
}

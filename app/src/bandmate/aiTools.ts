// Runs Kazoo's tool calls against the app, and describes the app's state to the AI.
import type { SettingName, SignAction } from "../core/ai/tools";
import { describeIntent, KNOBS, PATTERN_IDS, PATTERN_LABELS, type Intent, type PatternId } from "../core/intents/intents";
import { NAMED_PROGRESSIONS, parseProgression, pickProgression, PROGRESSION_NAMES, type Progression, type ProgressionName } from "../core/music/progression";
import { ROMAN, TONICS, type Mode } from "../core/music/theory";
import { isMeter, METERS } from "../core/music/meter";
import { findSign } from "../core/signs/names";
import { drumPart, parsePart, type PartKind } from "../core/rhythm/part";
import { BASIC_KIT, INSTRUMENTS, type Instrument } from "../core/strudel/drums";
import { newId, REST_ID, type Sign } from "../core/signs/types";
import type { ChordSigns, Settings } from "../core/settings";
import type { Bandmate } from "./Bandmate";

const num = (v: unknown) => {
  const n = Number(v);
  if (!Number.isFinite(n)) throw new Error(`"${v}" is not a number`);
  return n;
};
const bool = (v: unknown) => v === true || v === "true" || v === "on" || v === "yes";

export function knobIndex(v: unknown): number {
  if (/nothing|none|off/i.test(String(v))) return -1;
  const i = KNOBS.findIndex((k) => k.toLowerCase() === String(v).toLowerCase());
  if (i < 0) throw new Error(`unknown knob ${v}`);
  return i;
}

/** A number of bars from a tool's arguments, or undefined when it isn't given. */
function barCount(v: unknown): number | undefined {
  if (v === undefined) return undefined;
  const n = Math.round(num(v));
  if (n < 1 || n > 32) throw new Error("give 1 to 32 bars");
  return n;
}

const SETTING_PATCH: Record<SettingName, (v: unknown) => Partial<Settings>> = {
  hold_ms: (v) => ({ dwell: num(v) }),
  strictness: (v) => ({ strict: num(v) }),
  motion_limit: (v) => ({ motion: num(v) }),
  height_knob: (v) => ({ heightKnob: knobIndex(v) }),
  tilt_knob: (v) => ({ tiltKnob: knobIndex(v) }),
  knob_sensitivity: (v) => ({ knobGain: num(v) }),
  chord_changes_land: (v) => ({ quant: /bar/.test(String(v)) ? "bar" : /beat/.test(String(v)) ? "beat" : "none" }),
  seventh_chords: (v) => ({ sevenths: bool(v) }),
  metronome: (v) => ({ metro: bool(v) }),
  chord_signs_during_loop: (v) => ({ chordSigns: String(v) as ChordSigns }),
  mute_browser_sound: (v) => ({ mute: bool(v) }),
};

/** The progression in a tool's arguments, or null when they don't say. */
function namedOrGiven(app: Bandmate, a: Record<string, unknown>): Progression | null {
  if (a.chords !== undefined) return parseProgression(a.chords);
  if (a.name === undefined) return null;
  if (!PROGRESSION_NAMES.includes(a.name as ProgressionName)) throw new Error(`no progression named ${a.name}`);
  return NAMED_PROGRESSIONS[a.name as ProgressionName][app.settings.mode];
}

function signNamed(app: Bandmate, name: unknown): Sign {
  const sign = findSign(app.signs, String(name));
  if (sign) return sign;
  const names = app.signs.filter((s) => s.id !== REST_ID).map((s) => s.name);
  throw new Error(names.length ? `no sign called ${name}; you have ${names.join(", ")}` : "no signs yet: teach one in Train first");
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
    default: return null;
  }
}

function signIntent(app: Bandmate, a: Record<string, unknown>): Intent {
  const whole = (v: unknown, max: number, what: string) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > max) throw new Error(`say which ${what}, 1 to ${max}`);
    return n;
  };
  switch (a.action as SignAction) {
    case "last_change":
      if (!app.lastAdded) throw new Error("I haven't added anything yet to put on a sign");
      return app.lastAdded;
    case "chord": return { type: "SET_CHORD", degree: whole(a.degree, 7, "chord") - 1 };
    case "chord_off": return { type: "CHORD_OFF" };
    case "drone": return { type: "DRONE_TOGGLE" };
    case "stop_rhythms": return { type: "RHYTHM_STOP" };
    case "scene": return { type: "SET_SCENE", scene: whole(a.scene, 8, "scene") };
    case "stop_all": return { type: "STOP_ALL" };
    case "nothing": return { type: "NONE" };
    case "rhythm": {
      // Just "the rhythm" means the one that's playing.
      const playing = app.player.list();
      const pattern = (a.pattern ?? (playing.length === 1 ? playing[0] : undefined)) as PatternId;
      if (!PATTERN_IDS.includes(pattern)) throw new Error("say which rhythm: shaker, congas, bass or arpeggio");
      return { type: "RHYTHM_TOGGLE", pattern };
    }
    case "progression": {
      const p = namedOrGiven(app, a) ?? app.progression.current;
      if (!p) throw new Error("say which chords, for example one four five");
      return { type: "PROGRESSION_TOGGLE", progression: p };
    }
  }
  throw new Error(`a sign can't do ${a.action}`);
}

export function executeTool(app: Bandmate, name: string, a: Record<string, unknown>): string {
  const result = runTool(app, name, a);
  app.lastAdded = addedBy(app, name, a) ?? app.lastAdded;
  return result;
}

const instruments = (v: unknown): Instrument[] => {
  const list = Array.isArray(v) ? v : [];
  const unknown = list.find((i) => !INSTRUMENTS.includes(i));
  if (unknown !== undefined) throw new Error(`no ${unknown}; the kit has ${INSTRUMENTS.join(", ")}`);
  return list;
};

function playDrums(app: Bandmate, kit: Instrument[]): string {
  const part = drumPart(kit, { id: newId("part"), meter: app.settings.meter, request: app.request });
  app.playPart(part, "Kazoo");
  app.expectConfirmation();
  return `${part.name} from the next bar`;
}

/** "The drums" means everything a drummer's percussionist plays, built in or written. */
function stopDrums(app: Bandmate) {
  app.player.stopParts("drums");
  app.player.stopParts("percussion");
  app.player.stop("shaker");
  app.player.stop("congas");
}

function runTool(app: Bandmate, name: string, a: Record<string, unknown>): string {
  switch (name) {
    case "play_part": {
      const part = parsePart(a, { id: newId("part"), meter: app.settings.meter, request: app.request });
      app.playPart(part, "Kazoo");
      app.expectConfirmation();
      return `${part.name} from the next bar`;
    }
    case "drum_beat": {
      const kit = instruments(a.instruments);
      const last = app.lastDrums;
      if (kit.length || !last) return playDrums(app, kit.length ? kit : BASIC_KIT);
      app.playPart(last, "Kazoo");
      app.expectConfirmation();
      return `${last.name} from the next bar`;
    }
    case "change_drums": {
      const drums = app.player.parts().find((p) => p.kind === "drums");
      const add = instruments(a.add);
      const remove = instruments(a.remove);
      if (!drums) return add.length ? playDrums(app, add) : "no drum beat is playing";
      if (!drums.kit) throw new Error(`"${drums.name}" was written as a whole. Ask me to rewrite the drums ${add.length ? `with ${add.join(" and ")}` : `without ${remove.join(" and ")}`}`);
      const kit = [...drums.kit.filter((i) => !remove.includes(i)), ...add];
      if (kit.length) return playDrums(app, kit);
      stopDrums(app);
      app.expectConfirmation();
      return "drums stop at the next bar";
    }
    case "play_kept_part": {
      const part = app.keptParts().find((p) => p.id === a.id || p.name.toLowerCase() === String(a.name).toLowerCase());
      if (!part) throw new Error(`no kept part called ${a.name}`);
      app.playPart(part, "Kazoo");
      app.expectConfirmation();
      return `${part.name}, one you kept, from the next bar`;
    }
    case "stop_part":
      if (a.kind === "drums") stopDrums(app);
      else app.player.stopParts(a.kind as PartKind | undefined);
      app.expectConfirmation();
      return `${a.kind ?? "everything I wrote"} stops at the next bar`;
    case "keep_part":
      return app.keepPart();
    case "rhythms_only": {
      const id = a.pattern as PatternId;
      if (!PATTERN_IDS.includes(id)) throw new Error(`no rhythm ${a.pattern}`);
      PATTERN_IDS.forEach((p) => (p === id ? app.player.start(p) : app.player.stop(p)));
      app.expectConfirmation();
      return `just the ${PATTERN_LABELS[id].toLowerCase()} from the next bar`;
    }
    case "drop_out":
      return app.arranger.dropOut(barCount(a.bars));
    case "come_back":
      app.expectConfirmation();
      return app.arranger.comeBack();
    case "fade_out":
      return app.arranger.fadeOut(barCount(a.bars) ?? 4);
    case "ramp_knob": {
      const k = knobIndex(a.knob);
      if (k < 0) throw new Error("say which knob");
      return app.arranger.rampKnob(k, Math.max(0, Math.min(127, num(a.value))), barCount(a.bars) ?? 4);
    }
    case "chord_signs":
      return app.setChordSigns(a.do as ChordSigns);
    case "remove_last_chord":
      if (!app.progression.current) return "no chord loop is playing";
      app.progression.removeLast();
      return `chords ${app.describeProgression(app.progression.current)}`;
    case "use_vocabulary": {
      const wanted = String(a.name).toLowerCase();
      const all = app.vocabularies();
      const v = all.find((x) => x.name.toLowerCase() === wanted) ?? all.find((x) => x.name.toLowerCase().includes(wanted));
      if (!v) throw new Error(`no vocabulary called ${a.name}; you have ${all.map((x) => x.name).join(", ")}`);
      app.useVocabulary(v.id);
      return `using the ${v.name} signs`;
    }
    case "status":
      return app.nowPlaying();
    case "help":
      return `Try: ${app.suggestions().slice(0, 4).map((x) => `"${x}"`).join(", ")}`;
    case "stop_listening":
      app.updateSettings({ kazoo: false });
      return "not listening any more; press V to turn me back on";
    case "transpose": {
      const i = (TONICS as readonly string[]).indexOf(app.settings.tonic);
      const tonic = TONICS[(((i + Math.round(num(a.semitones))) % 12) + 12) % 12];
      app.updateSettings({ tonic });
      return `key ${tonic} ${app.settings.mode}`;
    }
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
    case "stop_progression":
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
        return `all rhythms ${on ? "start" : "stop"} at the next bar`;
      }
      const id = a.pattern as PatternId;
      if (!PATTERN_IDS.includes(id)) throw new Error(`no rhythm ${a.pattern}`);
      if (!on && (id === "bassGroove" || id === "arp")) app.player.stopParts(id === "arp" ? "riff" : "bass"); // "stop the bass" means whichever bass
      if (on !== app.player.isOn(id)) {
        app.runIntent({ type: "RHYTHM_TOGGLE", pattern: id }, "Kazoo");
        app.expectConfirmation();
      }
      return `${PATTERN_LABELS[id].toLowerCase()} ${on ? "starts" : "stops"} at the next bar`;
    }
    case "set_knob": {
      const k = knobIndex(a.knob);
      if (k < 0) throw new Error("say which knob");
      app.setMacro(k, a.percent !== undefined ? (num(a.percent) / 100) * 127 : app.macroVals[k] + num(a.change ?? 0));
      return `${KNOBS[k]} ${Math.round((app.macroVals[k] / 127) * 100)}%`;
    }
    case "launch_scene":
      app.runIntent({ type: "SET_SCENE", scene: Math.round(num(a.scene)) }, "Kazoo");
      return `scene ${a.scene}${app.dawConnected ? "" : " (only does something with a DAW connected)"}`;
    case "set_key": {
      if (!(TONICS as readonly string[]).includes(String(a.tonic))) throw new Error(`unknown key ${a.tonic}`);
      app.updateSettings({ tonic: String(a.tonic), mode: (a.mode ?? app.settings.mode) as Mode });
      return `key ${app.settings.tonic} ${app.settings.mode}`;
    }
    case "set_meter": {
      if (a.meter === undefined) return `Which one? Say for example "change it to 6/8". I know ${METERS.join(", ")}`;
      if (!isMeter(a.meter)) throw new Error(`time signature must be one of ${METERS.join(", ")}`);
      if (a.meter === app.settings.meter) return `already in ${a.meter}`;
      app.updateSettings({ meter: a.meter });
      app.expectConfirmation();
      return `${a.meter} from the next bar`;
    }
    case "set_tempo":
      app.updateSettings({ bpm: Math.round(a.bpm !== undefined ? num(a.bpm) : app.settings.bpm * num(a.times ?? 1) + num(a.change ?? 0)) });
      return `tempo ${app.settings.bpm}${app.clock.following ? " (the DAW's clock is in charge while it plays)" : ""}`;
    case "rename_sign": {
      const sign = signNamed(app, a.sign);
      const spoken = String(a.name ?? "").trim();
      app.renameSign(sign.id, spoken.charAt(0).toUpperCase() + spoken.slice(1));
      return `${sign.name} is now called ${signNamed(app, spoken).name}`;
    }
    case "assign_sign": {
      const sign = signNamed(app, a.sign);
      const intent = signIntent(app, a);
      app.updateSign(sign.id, { intent });
      return `${sign.name}: ${describeIntent(intent)} (was ${describeIntent(sign.intent)})`;
    }
    case "undo":
      return app.undoKazoo();
    case "stop_all":
      app.runIntent({ type: "STOP_ALL" }, "Kazoo");
      return "stopped everything";
    case "change_setting": {
      const f = SETTING_PATCH[a.setting as SettingName];
      if (!f) throw new Error(`no setting ${a.setting}`);
      const value = () => settingValues(app.settings)[a.setting as SettingName];
      const was = value();
      app.updateSettings(f(a.value));
      return `${String(a.setting).replace(/_/g, " ")}: ${was} → ${value()}`;
    }
  }
  throw new Error(`unknown tool ${name}`);
}

/** Every setting Kazoo can change, by the name Kazoo knows it. */
function settingValues(s: Settings): Record<SettingName, string | number | boolean> {
  return {
    hold_ms: s.dwell, strictness: s.strict, motion_limit: s.motion,
    height_knob: KNOBS[s.heightKnob] ?? "nothing", tilt_knob: KNOBS[s.tiltKnob] ?? "nothing",
    knob_sensitivity: s.knobGain, chord_changes_land: { none: "right away", beat: "next beat", bar: "next bar" }[s.quant],
    seventh_chords: s.sevenths, metronome: s.metro, chord_signs_during_loop: s.chordSigns, mute_browser_sound: s.mute,
  };
}

export function aiState(app: Bandmate) {
  const s = app.settings;
  const c = app.engine.currentChord;
  return {
    key: `${s.tonic} ${s.mode}`,
    chord: c ? `${c.numeral} (${c.name})` : "none",
    progression: app.progression.current ? app.describeProgression(app.progression.current) : "none",
    drone: app.droneOn,
    rhythms: app.player.list(),
    layers: app.player.parts().map(({ name, kind, meter, code }) => ({ name, kind, writtenIn: meter, code })),
    keptParts: app.keptParts().map((p) => `${p.name} (${p.kind})`),
    knobs: Object.fromEntries(KNOBS.map((k, i) => [k, app.macroVals[i]])),
    tempo: Math.round(app.clock.bpm),
    timeSignature: s.meter,
    followingDawClock: app.clock.following,
    dawConnected: app.dawConnected,
    vocabulary: app.vocabulary.name,
    settings: settingValues(s),
    vocabularies: app.vocabularies().map((v) => v.name),
    signs: app.signs.filter((x) => x.id !== REST_ID).map((x) => `${x.name}: ${describeIntent(x.intent)}`),
  };
}

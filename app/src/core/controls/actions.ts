// Everything Kazoo can do besides change a control: the other half of the control list. The AI's
// tools, the argument checks, "what can you do" and the answers to "can you…" are made from it.
import { KNOBS, LAYERS, PATTERN_IDS } from "../intents/intents";
import { METERS } from "../music/meter";
import { MAX_BARS_PER_CHORD, MAX_STEPS, PROGRESSION_NAMES } from "../music/progression";
import { MAX_LOOP_BARS } from "../looper/phrase";
import { TONICS } from "../music/theory";
import { PART_KINDS } from "../rhythm/part";
import { CHORD_SIGNS } from "../settings";
import { DRUM_SOUNDS, INSTRUMENTS } from "../strudel/drums";
import { control } from "./catalogue";
import type { Arg, Args } from "./schema";
import { AI_SETTINGS, describeSettings } from "./tools";
import type { Command, ControlContext, NumberControl } from "./types";

export type Given = Record<string, unknown>;

export interface Action {
  id: string;
  area: "music" | "settings" | "signs" | "app";
  /** What it does, for the AI. */
  help: string;
  args: Args;
  /** Things to say that do it. */
  examples: readonly string[];
  /** A request that is about it but leaves out what to do: "change the drums". */
  asks?: RegExp;
  /** By voice, typing or AI: always, or only in Train. */
  voice: "always" | "train";
  /** Where to do it by hand. */
  where: string;
  /** Why it can't be done right now, or null. */
  ready?: (ctx: ControlContext) => string | null;
  /** It is really a change to controls. */
  commands?: (args: Given) => Command[];
  /** Why undo can't take it back. */
  final?: string;
}

const args = (properties: Record<string, Arg> = {}, required: readonly string[] = [], minProperties?: number): Args => ({ properties, required, ...(minProperties && { minProperties }), additionalProperties: false });
const oneOf = (values: readonly string[], description?: string): Arg => ({ type: "string", enum: values, ...(description && { description }) });
const whole = (minimum: number, maximum: number): Arg => ({ type: "integer", minimum, maximum });
const text = (description: string): Arg => ({ type: "string", description });
const ON: Arg = { type: "boolean" };
const BARS = whole(1, 32);
const DEGREE = whole(1, 7);
const MODIFIER = text("which of its modifiers, by what it does now, when the sign has more than one");
const KIT: Arg = { type: "array", items: oneOf(INSTRUMENTS) };
const CHORDS: Arg = {
  type: "array", minItems: 1, maxItems: MAX_STEPS, description: "The chords in order, as scale degrees of the current key, each lasting a number of bars (default 1)",
  items: { type: "object", ...args({ degree: DEGREE, bars: whole(1, MAX_BARS_PER_CHORD) }, ["degree"]) },
};

/** "Change the drums", "can you edit my beat": about `names`, without saying what to do. */
const about = (names: string) => new RegExp(`^(?:change|control|adjust|alter|edit|modify|tweak|handle|work|do|write|rewrite|vary) (?:${names})$`);

const amount = (v: unknown) => (v === undefined ? undefined : Number(v));
const tempo = control("tempo") as NumberControl;

const started = (ctx: ControlContext) => (ctx.started ? null : "press “Start camera + sound” first");
type Rest = Omit<Action, "id" | "help" | "args" | "area" | "voice" | "where"> & Partial<Pick<Action, "voice" | "where">>;
const listOf = (area: Action["area"], where: string, voice: Action["voice"], ready?: Action["ready"]) => (id: string, help: string, given: Args, rest: Rest): Action => ({ id, help, area, where, voice, ready, args: given, ...rest });

const playing = listOf("music", "with the buttons in Play", "always", started);
const music = listOf("music", "with the buttons in Play", "always");
const setting = listOf("settings", "it's in Settings", "always");
const sign = listOf("signs", "on the sign itself, in Train", "train");
const app = listOf("app", "with its own button on screen", "always");

export const SIGN_ACTIONS = ["last_change", "chord", "chord_off", "progression", "drone", "rhythm", "stop_rhythms", "scene", "stop_all", "nothing", "layer", "section", "loop_that", "remove_loop_layer"] as const;
export type SignAction = (typeof SIGN_ACTIONS)[number];

export const ACTIONS: readonly Action[] = [
  // ----- chords -----
  playing("set_chord", "Hold ONE chord of the current key, by scale degree (1 = I ... 7 = VII). Ends a progression. Never call it several times: use play_progression for more than one chord.", args({ degree: DEGREE }, ["degree"]), { examples: ["go to the four chord"], asks: about("chord") }),
  playing("play_progression", "Loop a chord progression, changing chord on bar lines in the current time signature, from the next bar until stopped. It layers with the rhythms; bass and arpeggio follow it. Give either chords or a name; with neither, the app picks a common one.",
    args({ chords: CHORDS, name: oneOf(PROGRESSION_NAMES) }), { examples: ["play a one four five", "play a twelve bar blues"], asks: about("chords|(?:chord )?progression|loop|chord loop") }),
  music("stop_progression", "Stop the chord progression and its chords on the next bar. Rhythms keep playing.", args(), { examples: ["stop the progression"] }),
  music("chord_off", "Stop the held chord (pad, keys, bass).", args(), { examples: ["chord off"] }),
  playing("drone", "Turn the drone (root + fifth of the key) on or off.", args({ on: ON }, ["on"]), { examples: ["drone on", "drone off"], asks: about("drone") }),
  music("remove_last_chord", "Take the last chord out of the loop.", args(), { examples: ["take out the last chord"] }),

  // ----- the looper: what the player just played, going round -----
  playing("loop_that", "Repeat the chords the player just played by hand, from the next bar, as a loop; while that loop plays, add what they played over it as another layer. It has already been heard, so nothing needs to be recorded first. bars: only when they say how many of the last bars; otherwise the app works out the phrase. To loop chords that are named, use play_progression.",
    args({ bars: whole(1, MAX_LOOP_BARS) }), { examples: ["loop that", "loop the last four bars"], where: "with “Loop that” in Play" }),
  music("remove_loop_layer", "Take the newest layer off the player's loop.", args(), { examples: ["take off the last layer"], where: "with its button in Play" }),
  music("stop_loop", "Stop the player's loop at the next bar.", args(), { examples: ["stop the loop"], where: "with its button in Play" }),

  // ----- rhythms, drums and written parts -----
  playing("rhythm", "Start or stop a rhythm pattern: shaker, congas, bassGroove (bass line following the chord), arp (arpeggio of the chord), or all.", args({ pattern: oneOf([...PATTERN_IDS, "all"]), on: ON }, ["pattern", "on"]), { examples: ["bring in the congas", "stop the shaker"], asks: about("rhythms?|congas|shaker|arpeggio|percussion") }),
  playing("rhythms_only", "Play just this one rhythm and stop the others at the next bar.", args({ pattern: oneOf(PATTERN_IDS) }, ["pattern"]), { examples: ["just the congas"] }),
  playing("drum_beat", "Start a plain drum beat with exactly these instruments, replacing the drums that are playing. Without instruments: the last beat again, or kick, snare and hi-hats. For a particular style (funky, sparse, busy, a named groove) write it with play_part instead.",
    args({ instruments: KIT }), { examples: ["give me a drum beat with kick and snare"] }),
  playing("change_drums", "Add instruments to the plain drum beat that is playing, or take some out. If the drums were written with play_part, rewrite them with play_part instead.",
    args({ add: KIT, remove: KIT }, [], 1), { examples: ["add a cowbell", "take out the hi-hats"], asks: about("drums?|beat|drum beat|drum part") }),
  playing("play_part", `Write or rewrite ONE layer of the piece in Strudel: drums, percussion, bass or riff. It starts on the next bar, replaces the layer of its kind and leaves every other layer playing. To change a layer (busier, simpler, add a sound), take its code from the state and send the whole edited code. One Strudel cycle is one bar of the current time signature, so 16ths are 16 per cycle in 4/4, 12 in 3/4 and 6/8, 10 in 5/8, 14 in 7/8, 20 in 5/4, 24 in 12/8.
Drums and percussion: s("...") with only these sounds: ${Object.keys(DRUM_SOUNDS).join(" ")}. If the user names instruments, use exactly those.
Bass and riff: n("...") where 0 is the root of whatever chord is playing, 2 its third, 4 its fifth, 6 its seventh, 7 the octave (-7 to 21), always in key; never write per-chord versions, and no note(), scale() or sound. Chord stabs are a riff: n("~ [0,2,4] ~ [0,2,4]").
Use mini-notation (~ rest, * repeat, [ ] group, < > one per bar, (3,8) euclid, ? chance, _ hold) and these methods: stack, cat, gain, velocity, clip, fast, slow, rev, ply, off, late, swingBy, every, firstOf, lastOf, sometimes, sometimesBy, rarely, often, degradeBy, euclid, struct, mask, iter, add(n("..")). No effects, no samples, no tempo, no other JavaScript.
If asked for music that evolves or develops, make it change over bars with < >, every, lastOf and sometimes. Leave space and vary velocity.
Examples: funky drums stack(s("bd ~ ~ bd ~ ~ bd ~ ~ ~ bd ~ ~ ~ ~ ~"), s("~ sd ~ sd"), s("hh*16").velocity("[1 .4 .7 .4]*4").lastOf(4, x=>x.degradeBy(.3))); sparse funk bass n("0 _ ~ 0 ~ ~ 7 ~ ~ ~ 4 _ ~ ~ <6 5> ~").`,
    args({ kind: oneOf(PART_KINDS), name: text("2 to 4 plain words, e.g. sparse funk bass"), code: text("one Strudel expression") }, ["kind", "name", "code"]), {
      examples: ["give me a funky bass line", "write a sparse riff"], asks: about("bass|bass ?line|riff|melody|parts?|music"),
      ready: (ctx) => started(ctx) ?? (ctx.hasAiKey ? null : "a new part is written by the AI, which needs an OpenRouter key in Settings"),
    }),
  music("stop_part", "Stop one layer at the next bar and keep everything else playing. drums also stops shaker, congas and percussion. all = every layer Kazoo wrote.", args({ kind: oneOf([...PART_KINDS, "all"]) }, ["kind"]), { examples: ["kill the drums", "stop the riff"] }),
  music("keep_part", "Keep a written part that is playing, so it can be asked for again. kind: which one (default the newest); name: what to call it.", args({ kind: oneOf(PART_KINDS), name: text("what to call it") }), { examples: ["keep this"] }),
  playing("play_kept_part", "Play a part the user kept earlier, by name.", args({ name: text("its name"), id: text("its id, when it is known") }, ["name"]), { examples: ["play the kept part sparse funk bass"], asks: about("kept parts?") }),

  // ----- over several bars -----
  playing("drop_out", "Everything stops at the next bar (a break) and comes back in by itself after that many bars. bars 0 = it stays out until come_back.", args({ bars: whole(0, 32) }, ["bars"]), { examples: ["drop out for four bars"] }),
  playing("come_back", "Bring back what was playing before the last drop out or fade out.", args(), { examples: ["come back in"] }),
  playing("fade_out", "Fade everything out over some bars (4 is usual), then stop.", args({ bars: BARS }, ["bars"]), { examples: ["fade out over eight bars"] }),
  music("ramp_knob", "Move a knob smoothly over some bars, e.g. to build up (Intensity to 127) or calm down.", args({ knob: oneOf(KNOBS), value: whole(0, 127), bars: BARS }, ["knob", "value"]), { examples: ["build over eight bars"] }),
  music("set_knob", "Set or nudge a sound knob (macro). Give percent to set it, or change -127..127 to nudge it (25 is a normal nudge).",
    args({ knob: oneOf(KNOBS), percent: whole(0, 100), change: whole(-127, 127) }, ["knob"], 2), { examples: ["louder", "brightness 80"], asks: about("knobs?|intensity|volume|brightness|space|reverb|movement|sound") }),
  playing("pause", "on: pause everything that is playing, exactly like the Stop sign. off: carry on with it from the next bar.", args({ on: ON }, ["on"]), { examples: ["pause", "carry on"] }),
  music("stop_all", "Panic: stop every sound immediately.", args(), { examples: ["stop"], where: "press Panic or Esc" }),
  playing("launch_scene", "Launch song section (scene) 1 to 8 in the DAW. Only does something when a DAW is connected over MIDI.", args({ scene: whole(1, 8) }, ["scene"]), {
    examples: ["scene three"], asks: about("scenes?"), ready: (ctx) => (ctx.dawConnected ? null : "scenes are in Logic, and it isn't connected"), final: "a scene that has started can't be taken back",
  }),

  // ----- layers and sections -----
  playing("mute_layer", "Mute one layer at the next bar, or bring back exactly what it was playing when it was muted or stopped. chords = the held chord or the chord loop. loop = what the player looped with loop_that. drums also covers percussion, shaker and congas.",
    args({ layer: oneOf(LAYERS), muted: ON }, ["layer", "muted"]), { examples: ["mute the bass", "bring back the bass"] }),
  music("layer_level", "Make ONE layer louder or quieter than the others: percent to set it (100 = as written, up to 150) or change to nudge it (25 is a normal nudge). For the chords, or for everything at once, use set_knob Intensity.",
    args({ layer: oneOf(PART_KINDS), percent: whole(0, 150), change: whole(-150, 150) }, ["layer"], 2), { examples: ["make the bass quieter", "turn the drums up"] }),
  playing("save_section", "Save everything that is playing as a section of the song, under a name (verse, chorus, bridge...). A name that exists is replaced.", args({ name: text("the section's name") }, ["name"]), { examples: ["save this as the chorus"] }),
  playing("play_section", "Go to a saved section at the next bar: it plays exactly what was saved, and nothing else.", args({ name: text("the section's name") }, ["name"]), { examples: ["go to the chorus"], asks: about("sections?") }),
  music("rename_saved", "Give a kept part or a saved section another name.", args({ name: text("its name now"), new_name: text("the new name") }, ["name", "new_name"]), { examples: ["rename the section chorus to big chorus"], where: "in Train, under Ask Kazoo" }),

  // ----- controls -----
  setting("set_key", "Change the key.", args({ tonic: oneOf(TONICS), mode: oneOf(["major", "minor"]) }, ["tonic"]), { examples: ["key of E minor"], commands: (a) => [{ do: "set", control: "key", value: a.mode === undefined ? a.tonic : `${a.tonic} ${a.mode}` }] }),
  setting("transpose", "Move the key up or down.", args({ semitones: whole(-11, 11) }, ["semitones"]), { examples: ["up a whole step"], commands: (a) => [{ do: "nudge", control: "key", by: amount(a.semitones) }] }),
  setting("set_meter", "Change the time signature of the rhythm patterns and bar lines (takes effect on the next bar).", args({ meter: oneOf(METERS) }, ["meter"]), { examples: ["switch to 6/8"], commands: (a) => [{ do: "set", control: "time_signature", value: a.meter }] }),
  setting("set_tempo", "Set the app's own tempo: bpm, or change in BPM, or times (0.5 = half time). When the DAW sends its clock, the DAW's tempo wins.",
    args({ bpm: whole(tempo.min, tempo.max), change: { type: "integer" }, times: { type: "number" } }, [], 1), {
      examples: ["tempo 120", "a bit faster"],
      commands: (a) => [a.bpm !== undefined ? { do: "set", control: "tempo", value: a.bpm } : { do: "nudge", control: "tempo", by: amount(a.change), times: amount(a.times) }],
    }),
  setting("chord_signs", "What the player's chord signs do from now on while a loop plays: add = each signed chord joins the end of the loop (with no loop yet, the first one starts it), swap = replaces the chord playing now, take over = normal.",
    args({ do: oneOf(CHORD_SIGNS) }, ["do"]), { examples: ["add my chords", "stop adding"], commands: (a) => [{ do: "set", control: "chord_signs_during_loop", value: a.do }] }),
  setting("stop_listening", "Turn off listening for Kazoo.", args(), { examples: ["stop listening"], commands: () => [{ do: "set", control: "kazoo_listening", value: false }] }),
  setting("change_setting", `Change an app setting. Settings:\n${describeSettings()}`,
    args({ setting: oneOf(AI_SETTINGS), value: { type: ["boolean", "number", "string"], description: "true or false, a number, or one of the quoted choices" } }, ["setting", "value"]), {
      examples: ["metronome on", "seventh chords off"], commands: (a) => [{ do: "set", control: String(a.setting), value: a.value }],
    }),
  setting("fix_signs", "One step against a problem with the signs: they fire while the player drums, or they get missed.", args({ problem: oneOf(["fires while drumming", "gets missed"]) }, ["problem"]), { examples: ["signs fire while I drum", "my signs get missed"] }),
  setting("undo_sign_fix", "Take back the last step against a problem with the signs.", args(), { examples: ["undo the sign fix"] }),

  // ----- signs: all of these go through bandmate/signActions.ts -----
  sign("use_vocabulary", "Switch to another of the user's saved sign vocabularies.", args({ name: text("its name") }, ["name"]), { examples: ["use the jazz signs"], asks: about("sign sets?"), where: "with the Sign set menu in Train" }),
  sign("rename_sign", "Give one of the user's recorded hand signs a new name. Its old names keep working.", args({ sign: text("the sign's current name"), name: text("the new name") }, ["sign", "name"]), { examples: ["sign one is called verse"], asks: /^(?:re)?name (?:signs?|sign \w+)$/ }),
  sign("assign_sign", "Change what one of the user's recorded hand signs does. last_change = the last thing Kazoo added (\"put that on sign two\"). rhythm, drone and progression become on/off switches; layer mutes a layer and brings it back; section goes to a saved section; loop_that repeats what was just played. Give pattern, degree, scene, chords, name, layer, section or bars when the action needs them. sign \"this sign\" = the one being shown to the camera. The built-in Stop sign can't be changed.",
    args({
      sign: text("the sign's name"), action: oneOf(SIGN_ACTIONS), pattern: oneOf(PATTERN_IDS), degree: DEGREE, scene: whole(1, 8), chords: CHORDS, name: oneOf(PROGRESSION_NAMES),
      layer: oneOf(LAYERS), section: text("the section's name"), bars: whole(1, MAX_LOOP_BARS),
    }, ["sign", "action"]), { examples: ["put the congas on sign one", "put that on sign two", "sign two mutes the bass"], asks: about("signs?|sign \\w+") }),
  sign("change_modifier", "Change what the recorded modifier of a sign does (a modifier is a move that starts from the sign). change is in words, e.g. minor, seventh, only this one, back in after 4 bars.",
    args({ sign: text("the sign's name"), change: text("what the modifier should do"), modifier: MODIFIER }, ["sign", "change"]), { examples: ["the modifier on sign one should be minor"], asks: about("modifiers?") }),

  // ----- the app -----
  app("set_mode", "Go to the Train screen (teach signs, set things up) or the Play screen (perform).", args({ mode: oneOf(["train", "play"]) }, ["mode"]), { examples: ["go to Play", "go to Train"], asks: about("mode|screen") }),
  app("settings_panel", "Open or close the Settings panel.", args({ open: ON }, ["open"]), { examples: ["open settings", "close settings"] }),
  app("show_actions", "Whether actions are shown between the notes in the MIDI log.", args({ on: ON }, ["on"]), { examples: ["show actions in the MIDI log", "hide actions"] }),
  app("clear_log", "Empty a log on screen.", args({ log: oneOf(["midi", "kazoo"]) }, ["log"]), { examples: ["clear the MIDI log", "clear the Kazoo log"], asks: /^(?:clear|empty|wipe) logs?$/, final: "a cleared log is gone" }),
  app("status", "Say what is playing.", args(), { examples: ["what's playing"] }),
  app("help", "Show the user some things they can say.", args(), { examples: ["what can you do"] }),
  app("undo", "Undo Kazoo's last change: put the chord, drone, rhythms, knobs, settings and signs back the way they were before it.", args(), { examples: ["undo"] }),

  // ----- modifiers: also through bandmate/signActions.ts -----
  sign("add_modifier", "Give a sign a new modifier: a move that starts from the sign and changes what it does. What it can do depends on the sign (the state lists it). The user then records the move by hand. change is in words, as for change_modifier.",
    args({ sign: text("the sign's name"), change: text("what the modifier should do") }, ["sign", "change"]), { examples: ["add a minor modifier to sign one", "give sign one a seventh modifier"], asks: /^(?:add|create|make|give|put)(?: me)?(?: (?:new|another|one|more|\w+))? modifiers?$/, where: "with “+ Add modifier” on the sign, in Train" }),
  sign("remove_modifier", "Take a modifier that has no recording yet off a sign; one with a recording is only removed by hand. modifier says which, in words, when the sign has more than one.",
    args({ sign: text("the sign's name"), modifier: MODIFIER }, ["sign"]), { examples: ["remove the modifier from sign one"], asks: /^(?:remove|delete|get rid of|take (?:off|away)|drop)(?: all)?(?: \w+)? modifiers?$/ }),
  app("sign_modifiers", "Say which modifiers a sign has, or which it can have.", args({ sign: text("the sign's name"), show: oneOf(["has", "can have", "example"]) }, ["sign", "show"]), { examples: ["what modifiers does sign one have", "what modifiers can sign one have"], where: "on the sign itself, in Train" }),
];

const BY_ID = new Map(ACTIONS.map((a) => [a.id, a]));
export const findAction = (id: string) => BY_ID.get(id);

/** The commands to controls in a call, or null when it is about something else. "control" comes from the local rules, which speak in commands. */
export const toCommands = (name: string, given: Given): Command[] | null => (name === "control" ? [given as unknown as Command] : (findAction(name)?.commands?.(given) ?? null));

/** Things that are only done by hand, for someone who asks for them. */
export const BY_HAND: readonly { id: string; hears: RegExp; where: string }[] = [
  { id: "delete", hears: /\b(?:delete|remove|clear|erase|forget|get rid of)(?: (?:the|my|this|that|a|all|last|every|of|these))* (?:signs?(?!(?: \w+)? s modifiers?\b)|kept parts?|sections?|synonyms?)\b|^(?:clear|erase|forget)(?: \w+){0,3} modifiers?\b|\b(?:delete|remove|erase|get rid of)(?: \w+){0,4} (?:sign sets?|sections?)$|^(?:delete|remove|erase|forget) (?:the |my )?(?:intro|verse|chorus|bridge|outro)\b|^(?:clear|delete|erase) (?:all|everything)$/, where: "deleting is only done by hand, in Train" },
  { id: "record", hears: /^(?:record|re record|teach|learn|add|create|make(?= (?:me |us )?(?:an?|another|new|some|more) ))(?: \w+){0,3} (?:signs?|synonyms?|sign sets?)\b(?! modifier| \w+(?: s)? modifier)|^(?:record|re record|teach|learn|train)(?: \w+){0,4} modifiers?\b|^train (?:the |a |my )?(?:new )?sign\b/, where: "a sign is recorded by hand, with its Record button in Train" },
  { id: "files", hears: /\b(?:save|load|open|export|import)\b.*\bfiles?\b|^(?:export|import)\b/, where: "files are saved and loaded by hand, in Train" },
  { id: "start", hears: /\b(?:start|open|turn on|switch on|stop|turn off|switch off|close)\b.*\bcamera\b/, where: "press “Start camera + sound” at the top" },
  { id: "ai_key", hears: /\b(?:ai|api|open ?router) key\b/, where: "type the AI key in Settings yourself" },
  { id: "tap_tempo", hears: /^(?:let me )?tap(?: (?:the|a|in|in a|in the))? tempo$/, where: "set a tempo instead, for example “tempo 120”" },
];

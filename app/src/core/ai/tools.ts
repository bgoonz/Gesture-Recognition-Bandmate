// Kazoo's preset functions. The AI can only act through these, so it only follows commands.
import { KNOBS, PATTERN_IDS } from "../intents/intents";
import { METERS } from "../music/meter";
import { MAX_BARS_PER_CHORD, MAX_STEPS, PROGRESSION_NAMES } from "../music/progression";
import { PART_KINDS } from "../rhythm/part";
import { DRUM_SOUNDS, INSTRUMENTS } from "../strudel/drums";
import { CHORD_SIGNS } from "../settings";
import { TONICS } from "../music/theory";

export const AI_MODELS: [id: string, label: string][] = [
  ["anthropic/claude-haiku-5.5", "Claude Haiku 5.5 (fast, cheapest)"],
  ["anthropic/claude-sonnet-5.5", "Claude Sonnet 5.5 (smarter, ~20× the cost)"],
];

export const SETTING_NAMES = {
  hold_ms: "How long a sign must be held before it counts, 0 to 1500 ms (default 200)",
  strictness: "Recognition strictness 0.6 to 2 (higher = fewer wrong triggers, more missed signs; default 1)",
  motion_limit: "Ignore hands moving faster than this many palm lengths per second, 0.5 to 20 (default 3)",
  height_knob: "What raising/lowering a held chord sign controls: Intensity, Brightness, Space, Movement or nothing",
  tilt_knob: "What tilting a held chord sign controls: Intensity, Brightness, Space, Movement or nothing",
  knob_sensitivity: "How far the knobs move per hand movement, 0.5 to 2 (default 1)",
  chord_changes_land: "When chord changes happen: 'right away', 'next beat' or 'next bar'",
  seventh_chords: "true/false: play 7th chords",
  metronome: "true/false: metronome click",
  chord_signs_during_loop: "What showing a chord sign does while a chord loop plays: 'take over' (ends the loop, default), 'add' (adds the chord to the end of the loop) or 'swap' (replaces the chord playing now)",
  mute_browser_sound: "true/false: mute the in-browser synth (when the DAW makes the sound)",
} as const;
export type SettingName = keyof typeof SETTING_NAMES;

export interface ToolDef {
  type: "function";
  function: { name: string; description: string; parameters: object };
}

const fn = (name: string, description: string, properties: object = {}, required: string[] = []): ToolDef => ({
  type: "function",
  function: { name, description, parameters: { type: "object", properties, required, additionalProperties: false } },
});

export const SIGN_ACTIONS = ["last_change", "chord", "chord_off", "progression", "drone", "rhythm", "stop_rhythms", "scene", "stop_all", "nothing"] as const;
export type SignAction = (typeof SIGN_ACTIONS)[number];

const BARS = { type: "integer", minimum: 1, maximum: 32 };
const CHORDS = {
  type: "array", minItems: 1, maxItems: MAX_STEPS, description: "The chords in order, as scale degrees of the current key, each lasting a number of bars (default 1)",
  items: { type: "object", properties: { degree: { type: "integer", minimum: 1, maximum: 7 }, bars: { type: "integer", minimum: 1, maximum: MAX_BARS_PER_CHORD } }, required: ["degree"], additionalProperties: false },
};

export const TOOLS: ToolDef[] = [
  fn("set_chord", "Hold ONE chord of the current key, by scale degree (1 = I ... 7 = VII). Ends a progression. Never call it several times in a row: use play_progression for more than one chord.", { degree: { type: "integer", minimum: 1, maximum: 7 } }, ["degree"]),
  fn("play_progression", "Loop a chord progression, changing chord on bar lines in the current time signature, from the next bar until stopped. It layers with the rhythms; bass and arpeggio follow it. Give either chords or a name; with neither, the app picks a common one.",
    {
      chords: CHORDS,
      name: { type: "string", enum: PROGRESSION_NAMES },
    }),
  fn("stop_progression", "Stop the chord progression and its chords on the next bar. Rhythms keep playing."),
  fn("chord_off", "Stop the held chord (pad, keys, bass)."),
  fn("drone", "Turn the drone (root + fifth of the key) on or off.", { on: { type: "boolean" } }, ["on"]),
  fn("rhythm", "Start or stop a rhythm pattern: shaker, congas, bassGroove (bass line following the chord), arp (arpeggio of the chord), or all.",
    { pattern: { type: "string", enum: [...PATTERN_IDS, "all"] }, on: { type: "boolean" } }, ["pattern", "on"]),
  fn("set_knob", "Set or nudge a sound knob (macro). Give percent to set it, or change -127..127 to nudge it (25 is a normal nudge).",
    { knob: { type: "string", enum: KNOBS }, percent: { type: "integer", minimum: 0, maximum: 100 }, change: { type: "integer", minimum: -127, maximum: 127 } }, ["knob"]),
  fn("launch_scene", "Launch song section (scene) 1 to 8 in the DAW. Only does something when a DAW is connected over MIDI.", { scene: { type: "integer", minimum: 1, maximum: 8 } }, ["scene"]),
  fn("set_key", "Change the key.", { tonic: { type: "string", enum: TONICS }, mode: { type: "string", enum: ["major", "minor"] } }, ["tonic"]),
  fn("transpose", "Move the key up or down.", { semitones: { type: "integer", minimum: -11, maximum: 11 } }, ["semitones"]),
  fn("set_meter", "Change the time signature of the rhythm patterns and bar lines (takes effect on the next bar).", { meter: { type: "string", enum: METERS } }, ["meter"]),
  fn("set_tempo", "Set the app's own tempo: bpm, or change in BPM, or times (0.5 = half time). When the DAW sends its clock, the DAW's tempo wins.",
    { bpm: { type: "integer", minimum: 40, maximum: 220 }, change: { type: "integer" }, times: { type: "number" } }),
  fn("drum_beat", "Start a plain drum beat with exactly these instruments, replacing the drums that are playing. Without instruments: the last beat again, or kick, snare and hi-hats. For a particular style (funky, sparse, busy, a named groove) write it with play_part instead.",
    { instruments: { type: "array", items: { type: "string", enum: INSTRUMENTS } } }),
  fn("change_drums", "Add instruments to the plain drum beat that is playing, or take some out. If the drums were written with play_part, rewrite them with play_part instead.",
    { add: { type: "array", items: { type: "string", enum: INSTRUMENTS } }, remove: { type: "array", items: { type: "string", enum: INSTRUMENTS } } }),
  fn("play_part", `Write or rewrite ONE layer of the piece in Strudel: drums, percussion, bass or riff. It starts on the next bar, replaces the layer of its kind and leaves every other layer playing. To change a layer (busier, simpler, add a sound), take its code from the state and send the whole edited code. One Strudel cycle is one bar of the current time signature, so 16ths are 16 per cycle in 4/4, 12 in 3/4 and 6/8, 10 in 5/8, 14 in 7/8, 20 in 5/4, 24 in 12/8.
Drums and percussion: s("...") with only these sounds: ${Object.keys(DRUM_SOUNDS).join(" ")}. If the user names instruments, use exactly those.
Bass and riff: n("...") where 0 is the root of whatever chord is playing, 2 its third, 4 its fifth, 6 its seventh, 7 the octave (-7 to 21), always in key; never write per-chord versions, and no note(), scale() or sound. Chord stabs are a riff: n("~ [0,2,4] ~ [0,2,4]").
Use mini-notation (~ rest, * repeat, [ ] group, < > one per bar, (3,8) euclid, ? chance, _ hold) and these methods: stack, cat, gain, velocity, clip, fast, slow, rev, ply, off, late, swingBy, every, firstOf, lastOf, sometimes, sometimesBy, rarely, often, degradeBy, euclid, struct, mask, iter, add(n("..")). No effects, no samples, no tempo, no other JavaScript.
If asked for music that evolves or develops, make it change over bars with < >, every, lastOf and sometimes. Leave space and vary velocity.
Examples: funky drums stack(s("bd ~ ~ bd ~ ~ bd ~ ~ ~ bd ~ ~ ~ ~ ~"), s("~ sd ~ sd"), s("hh*16").velocity("[1 .4 .7 .4]*4").lastOf(4, x=>x.degradeBy(.3))); sparse funk bass n("0 _ ~ 0 ~ ~ 7 ~ ~ ~ 4 _ ~ ~ <6 5> ~").`,
    {
      kind: { type: "string", enum: PART_KINDS },
      name: { type: "string", description: "2 to 4 plain words, e.g. sparse funk bass" },
      code: { type: "string", description: "one Strudel expression" },
    }, ["kind", "name", "code"]),
  fn("play_kept_part", "Play a part the user kept earlier, by name.", { name: { type: "string" } }, ["name"]),
  fn("stop_part", "Stop one layer at the next bar and keep everything else playing. drums also stops shaker, congas and percussion. Without kind: every layer Kazoo wrote.", { kind: { type: "string", enum: PART_KINDS } }),
  fn("keep_part", "Keep the written part that is playing, so it can be asked for again."),
  fn("rhythms_only", "Play just this one rhythm and stop the others at the next bar.", { pattern: { type: "string", enum: PATTERN_IDS } }, ["pattern"]),
  fn("drop_out", "Everything stops at the next bar (a break). With bars, it all comes back in by itself after that many.", { bars: BARS }),
  fn("come_back", "Bring back what was playing before the last drop out or fade out."),
  fn("fade_out", "Fade everything out over some bars (default 4), then stop.", { bars: BARS }),
  fn("ramp_knob", "Move a knob smoothly over some bars, e.g. to build up (Intensity to 127) or calm down.", { knob: { type: "string", enum: KNOBS }, value: { type: "integer", minimum: 0, maximum: 127 }, bars: BARS }, ["knob", "value"]),
  fn("chord_signs", "What the drummer's chord signs do from now on while a loop plays: add = each signed chord joins the end of the loop (with no loop yet, the first one starts it), swap = replaces the chord playing now, take over = normal.", { do: { type: "string", enum: CHORD_SIGNS } }, ["do"]),
  fn("remove_last_chord", "Take the last chord out of the loop."),
  fn("use_vocabulary", "Switch to another of the user's saved sign vocabularies.", { name: { type: "string" } }, ["name"]),
  fn("status", "Say what is playing."),
  fn("help", "Show the user some things they can say."),
  fn("stop_listening", "Turn off listening for Kazoo."),
  fn("stop_all", "Panic: stop every sound immediately."),
  fn("rename_sign", "Give one of the user's recorded hand signs a new name. Its old names keep working.", { sign: { type: "string", description: "the sign's current name" }, name: { type: "string" } }, ["sign", "name"]),
  fn("assign_sign", "Change what one of the user's recorded hand signs does. last_change = the last thing Kazoo added (\"put that on sign two\"). rhythm, drone and progression become on/off switches; give pattern, degree, scene, chords or name when the action needs them.",
    {
      sign: { type: "string", description: "the sign's name" },
      action: { type: "string", enum: SIGN_ACTIONS },
      pattern: { type: "string", enum: PATTERN_IDS },
      degree: { type: "integer", minimum: 1, maximum: 7 },
      scene: { type: "integer", minimum: 1, maximum: 8 },
      chords: CHORDS,
      name: { type: "string", enum: PROGRESSION_NAMES },
    }, ["sign", "action"]),
  fn("undo", "Undo Kazoo's last change: put the chord, drone, rhythms, knobs, settings and signs back the way they were before it."),
  fn("change_setting", `Change an app setting. Settings: ${Object.entries(SETTING_NAMES).map(([k, v]) => `${k}: ${v}`).join("; ")}.`,
    { setting: { type: "string", enum: Object.keys(SETTING_NAMES) }, value: { type: "string", description: "the new value, as text (numbers and true/false too)" } }, ["setting", "value"]),
];

export const SYSTEM_PROMPT = `You are Kazoo, the AI bandmate inside a gesture-controlled music app for a live drummer.
You only follow commands. Never choose music on your own, never add parts nobody asked for.
If a request is cut off or doesn't say what to play or change, call no tools and ask what they want in one short question.
If asked for a chord progression without the chords, choose one that fits the key and the words ("sad", "bluesy"); that is following a command.
You and the drummer build one evolving piece out of layers: drums, percussion, bass, riff, the chord progression, a drone, and the built-in rhythms.
Requests layer: leave everything that is already playing alone unless asked to change it.
Act by calling the tools; you may call several. Then reply in ONE short sentence (under 15 words) saying what you did.
If a request can't be done with the tools, say so in one sentence and name the closest thing you can do.
Things you cannot do: record new hand signs (that's the Train tab; you can rename and reassign recorded ones), make new sounds (the kit and instruments are fixed), change the DAW's own tempo, or anything outside this app.
"Louder/bigger/build" = nudge Intensity up about 25; "quieter/softer/bring it down" = down. "Darker/brighter" = Brightness. "More/less reverb/space" = Space.
Degree words: one=1, two=2, ..., "the four chord"=4, "the five"=5. Roman numerals map the same way.`;

export interface ToolCall {
  name: string;
  args: Record<string, unknown>;
}

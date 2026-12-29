// Every setting and every value in the top bar. A new one is added here and nowhere else.
import { HAND_KNOBS, NEWEST_LAYER } from "../intents/intents";
import { soundSource } from "../midi/soundSource";
import { MAX_NUDGE_MS } from "../scheduler/scheduler";
import { canSwing, METERS, type Meter } from "../music/meter";
import { TONICS, type Mode, type Tonic } from "../music/theory";
import { DEFAULT_SETTINGS, HEARING, type ChordSigns, type Hearing, type Settings } from "../settings";
import { INSTRUMENT_WORDS, INSTRUMENTS, type Instrument } from "../signs/instruments";
import { SENSITIVITY, toSensitivity, toStrict } from "../signs/tuning";
import { choice, number, onOff } from "./build";
import type { ChoiceControl, Control, Option } from "./types";

const TOP_BAR = "it's in the top bar";
const EVERYDAY = "it's in Settings, under Everyday";
const SETUP = "it's in Settings, under Set up once";
const DRUMS = "it's in Settings, under Your drums";
const PROBLEM = "it's in Settings, under Fix a problem";
const EXACT = "it's in Settings, under Exact numbers";
const BY_SOUND_SOURCE = "use “Sound comes from” in Settings";

const NOTE_WORDS: Record<Tonic, string[]> = {
  C: ["c", "b sharp"], "C#": ["c sharp", "c#", "d flat", "db"], D: ["d"], Eb: ["e flat", "eb", "d sharp", "d#"], E: ["e", "f flat"], F: ["f", "e sharp"],
  "F#": ["f sharp", "f#", "g flat", "gb"], G: ["g"], Ab: ["a flat", "ab", "g sharp", "g#"], A: ["a"], Bb: ["b flat", "bb", "a sharp", "a#"], B: ["b", "c flat"],
};
const MODES: readonly Mode[] = ["major", "minor"];

const key: ChoiceControl = {
  id: "key", kind: "choice", label: "Key", says: ["key"], section: "top bar", keys: ["tonic", "mode"], voice: "always", where: TOP_BAR,
  help: "The key everything is played in.",
  options: TONICS.flatMap((t) => MODES.map((m): Option => ({ value: `${t} ${m}`, label: `${t} ${m}`, says: NOTE_WORDS[t].map((w) => `${w} ${m}`) }))),
  summary: "any note from C to B, major or minor",
  complete: (words, current) => {
    const [tonic, mode] = current.split(" ");
    if (words === "major" || words === "minor") return `${tonic} ${words}`;
    const named = TONICS.find((t) => NOTE_WORDS[t].includes(words));
    return named && `${named} ${mode}`;
  },
  shift: (current, by) => {
    const [tonic, mode] = current.split(" ");
    const n = TONICS.length;
    return `${TONICS[(((TONICS.indexOf(tonic as Tonic) + Math.round(by)) % n) + n) % n]} ${mode}`;
  },
  get: ({ settings }) => `${settings.tonic} ${settings.mode}`,
  set: (ctx, value) => {
    const [tonic, mode] = String(value).split(" ");
    ctx.update({ tonic, mode: mode as Mode });
  },
  clean: ({ tonic, mode }) => ({
    tonic: (TONICS as readonly string[]).includes(tonic) ? tonic : DEFAULT_SETTINGS.tonic,
    mode: MODES.includes(mode) ? mode : DEFAULT_SETTINGS.mode,
  }),
};

const METER_WORDS: Record<Meter, string[]> = {
  "4/4": ["four four", "44", "common time"], "3/4": ["three four", "34", "waltz"], "6/8": ["six eight", "68"], "5/8": ["five eight", "58"],
  "7/8": ["seven eight", "78"], "5/4": ["five four", "54"], "12/8": ["twelve eight", "128"],
};

const INSTRUMENT_SAYS: Record<Instrument, string[]> = {
  drums: ["the drums"], guitar: ["the guitar"], bass: ["the bass", "bass guitar"], keys: ["the keys", "keyboard", "piano", "the piano"], other: ["something else"], none: ["nothing"],
};

const KNOB_SAYS: Partial<Record<(typeof HAND_KNOBS)[number], string[]>> = {
  Space: ["reverb"], Intensity: ["volume"], "Newest layer": ["latest layer", "last layer", "new layer", "newest part", "last part", "whatever is newest", "layer", "volume of the newest layer"],
};
const knobOptions = [
  ...HAND_KNOBS.map((k, i) => ({ value: k as string, label: i === NEWEST_LAYER ? "Newest layer's loudness" : k, says: KNOB_SAYS[k] ?? [], saved: i })),
  { value: "nothing", label: "nothing", says: ["none", "off", "no knob"], saved: -1 },
];

const soundComesFrom: ChoiceControl = {
  id: "sound_source", kind: "choice", label: "Sound comes from", says: ["sound comes from", "sound source", "sound"], section: "set up once",
  keys: ["midiOut", "clockIn", "mute"], voice: "train", where: SETUP,
  help: "Where the music is played: this computer, or Logic.",
  options: [
    { value: "computer", label: "This computer", says: ["computer", "the computer", "the browser"] },
    { value: "logic", label: "Logic", says: ["logic pro"] },
  ],
  ready: (ctx, value) => {
    if (value !== "logic" || ctx.logic === "found") return null;
    if (ctx.logic === "not started") return "press “Start camera + sound” first";
    if (ctx.logic === "blocked") return "this browser won't let Bandmate use MIDI";
    return ctx.logic === "choose" ? "more than one connection could be Logic, so pick it in Settings" : "no connection to Logic was found";
  },
  get: ({ settings }) => soundSource(settings),
  set: (ctx, value) => ctx.soundFrom(value as "computer" | "logic"),
};

export const CONTROLS: readonly Control[] = [
  // ----- top bar -----
  number("bpm", {
    id: "tempo", label: "Tempo", says: ["tempo", "bpm", "speed"], section: "top bar", voice: "always", where: TOP_BAR,
    help: "Beats per minute.",
    min: 40, max: 220, step: 1, unit: "", nudge: 6, scales: true, alone: true,
    up: ["faster", "quicker", "speed up", "speed it up"], down: ["slower", "slow down", "slow it down"],
    ready: (ctx) => (ctx.followingLogic ? "the tempo is following Logic" : null),
  }),
  key,
  choice("meter", METERS.map((m) => ({ value: m, label: m, says: METER_WORDS[m] })), {
    id: "time_signature", label: "Time signature", says: ["time signature", "meter"], section: "top bar", voice: "always", where: TOP_BAR,
    help: "The time signature of the rhythms. It changes on the next bar.",
    note: () => "from the next bar",
  }),
  choice("quant", [
    { value: "right away", label: "right away", says: ["immediately", "instantly", "now", "straight away"], saved: "none" },
    { value: "next bar", label: "on the next bar", says: ["the next bar", "on the bar", "bar"], saved: "bar", once: "beat" }, // "next beat" was a choice once
  ], {
    id: "chord_changes_land", label: "Changes land", says: ["changes land", "changes should land", "changes should happen", "changes", "chord changes", "chords change", "chords should change", "chords land"], section: "top bar", voice: "always", where: TOP_BAR,
    help: "When a sign's change happens: right away, or in time on the next bar.",
  }),
  onOff("kazoo", {
    id: "kazoo_listening", label: "Kazoo listening", says: ["kazoo listening", "listening"], section: "top bar", voice: "always", where: TOP_BAR,
    help: "Whether Kazoo listens for its name.",
    note: (on) => (on ? undefined : "press V to turn it back on"),
    get: ({ settings }) => settings.kazoo && settings.micAsked,
    set: (ctx, on) => ctx.update({ kazoo: on as boolean, micAsked: true }),
  }),

  // ----- Settings: Everyday -----
  number("strict", {
    id: "sign_sensitivity", label: "Signs fire", says: ["signs fire", "sign sensitivity", "sensitivity"], section: "everyday", voice: "always", where: EVERYDAY,
    help: "How easily signs fire. Lower is strict: fewer accidental signs. Higher is relaxed: fewer missed signs.",
    ...SENSITIVITY, unit: "%", nudge: 10, alone: true, up: ["more relaxed", "looser"], down: ["stricter", "more strict"], slider: { low: "strict", high: "relaxed" },
  }, { shown: toSensitivity, saved: toStrict }),
  onOff("bothHands", {
    id: "both_hands", label: "Use both hands for signs", says: ["use both hands for signs", "both hands", "two hands"], opposite: ["one hand", "one hand for signs"], section: "everyday", voice: "always", where: EVERYDAY,
    help: "A sign can take both hands. When this is off, only the hand closest to the camera counts.",
    hint: (s) => (s.bothHands ? "Keep both hands in view while you record a two-handed sign." : "Only the hand closest to the camera counts. The other one is ignored."),
  }),
  onOff("sevenths", {
    id: "seventh_chords", label: "7th chords", says: ["seventh chords", "7th chords", "sevenths", "7ths", "seventh chord", "7th chord", "seventh", "7th"], opposite: ["plain chords"], plural: true, section: "everyday", voice: "always", where: EVERYDAY,
    help: "Adds the seventh to every chord.",
  }),
  onOff("metro", {
    id: "metronome", label: "Metronome", says: ["metronome", "metro nome", "metro gnome", "click", "click track"], section: "everyday", voice: "always", where: EVERYDAY,
    help: "A click on every beat.",
  }),
  number("swing", {
    id: "swing", label: "Swing", says: ["swing"], section: "everyday", voice: "always", where: EVERYDAY,
    help: "How late the second half of each beat comes: 0 is straight, 100 is triplets. For drums, bass and riffs in 4/4, 3/4 and 5/4.",
    min: 0, max: 100, step: 5, unit: "%", nudge: 20, slider: { low: "straight", high: "swung" },
    ready: ({ settings }, value) => (value && !canSwing(settings.meter) ? `swing is for 4/4, 3/4 and 5/4, and this is ${settings.meter}` : null),
  }),
  choice("heightKnob", knobOptions, {
    id: "height_knob", label: "Raising my hand controls", says: ["raising my hand controls", "raising my hand", "raising", "hand height", "height"], section: "everyday", voice: "always", where: EVERYDAY,
    help: "The knob that moves when you raise your hand while holding a chord sign.",
  }),
  choice("tiltKnob", knobOptions, {
    id: "tilt_knob", label: "Tilting my hand controls", says: ["tilting my hand controls", "tilting my hand", "tilting", "hand tilt", "tilt"], section: "everyday", voice: "always", where: EVERYDAY,
    help: "The knob that moves when you tilt your hand while holding a chord sign.",
    hint: () => "Raising and tilting work while you hold a chord sign.",
  }),

  // ----- Settings: Your drums -----
  onOff("followTempo", {
    id: "follow_my_tempo", label: "Follow my tempo", says: ["follow my tempo", "following my tempo", "follow my drumming", "follow me", "tempo following"], opposite: ["keep the tempo steady"], section: "your drums", voice: "always", where: DRUMS,
    help: "The app speeds up and slows down with the drummer, heard by the microphone. Only while the app sets the tempo, not while Logic plays.",
    hint: () => "Clap, tap or play four even beats to count in. While music plays, it bends with you. Logic can't follow: while Logic plays, its tempo wins.",
  }),
  onOff("hitTriggers", {
    id: "drum_triggers", label: "Hits play things", says: ["hits play things", "drum triggers", "hit triggers", "drum hits"], section: "your drums", voice: "always", where: DRUMS,
    help: "A hit that was taught in Train, such as a rimshot, or a MIDI drum pad does something, such as going to the next section.",
    hint: () => "Such as a rimshot for the next section. Teach your hits in Train, under Drum hits. The microphone's sound stays on this computer and isn't recorded.",
  }),

  // ----- Settings: Set up once -----
  choice("instrument", INSTRUMENTS.map((i) => ({ value: i, label: INSTRUMENT_WORDS[i].label, says: INSTRUMENT_SAYS[i] })), {
    id: "instrument", label: "I play", says: ["i play", "my instrument", "instrument"], section: "set up once", voice: "always", where: SETUP,
    help: "What you play, so that training asks for each sign with it in your hands.",
    hint: ({ instrument }) => {
      const { inHand } = INSTRUMENT_WORDS[instrument];
      return `${inHand ? `Training also asks for each sign ${inHand}.` : "Training skips the steps that need an instrument."} Signs you've already taught keep working.`;
    },
  }),
  choice("recordingPrompts", [
    { value: "voice", label: "Voice and beeps", says: ["voice", "spoken"] },
    { value: "beeps", label: "Beeps only", says: ["beeps", "only beeps"] },
    { value: "off", label: "Silent", says: ["silent", "off", "none"] },
  ], {
    id: "recording_prompts", label: "Recording prompts", says: ["recording prompts", "training prompts"], plural: true, section: "set up once", voice: "always", where: SETUP,
    help: "How recording a sign guides you, so you don't have to look at the screen.",
  }),
  soundComesFrom,
  onOff("recorded", {
    id: "recorded_instruments", label: "Recorded instruments", says: ["recorded instruments", "real instruments", "recorded sounds", "real sounds"], opposite: ["synth sounds", "synth instruments"], plural: true, section: "set up once", voice: "always", where: SETUP,
    help: "This computer plays drums, bass and riffs from recordings of real instruments. When this is off, a synth makes them.",
    hint: ({ recorded }) => (recorded ? "Drums, bass and riffs are recordings of real instruments. Untick to compare with the synth." : "A synth makes the drums, bass and riffs. Tick to compare with real instruments."),
  }),
  choice("hearing", [
    { value: "browser", label: "the browser, over the internet", says: ["the browser online", "online", "the internet", "the cloud", "google"] },
    { value: "browser here", label: "the browser, on this computer", says: ["the browser on this computer", "the browser offline"] },
    { value: "own", label: "Kazoo's own hearing, on this computer", says: ["its own hearing", "own hearing", "your own hearing", "kazoo s own hearing", "your own ears", "itself", "yourself"] },
  ], {
    id: "hearing", label: "Kazoo hears with", says: ["hearing", "speech recognition"], section: "set up once", voice: "train", where: SETUP,
    help: "What turns speech into words. On this computer, no audio leaves it and no internet is needed.",
    note: (how) => (how === "browser" ? undefined : "once its download is done"),
    ready: (ctx, how) => {
      if (ctx.hearing.includes(how as Hearing)) return null;
      return how === "browser" ? "this browser has no speech recognition" : "this browser can't recognize speech on the computer";
    },
    set: (ctx, how) => ctx.setHearing(how as Hearing),
    clean: (saved) => {
      // It used to be "speech on this computer", on or off.
      if ((saved as { localSpeech?: unknown }).localSpeech === true && saved.hearing === DEFAULT_SETTINGS.hearing) return { hearing: "browser here" };
      return { hearing: HEARING.includes(saved.hearing) ? saved.hearing : DEFAULT_SETTINGS.hearing };
    },
  }),
  choice("mic", [{ value: "", label: "the computer's usual one", says: ["the usual one"] }], {
    id: "microphone", label: "Kazoo's microphone", says: ["microphone", "mic"], section: "set up once", voice: "never", where: SETUP,
    help: "The microphone Kazoo listens to.",
    open: true, clean: undefined,
  }),

  // ----- Settings: Fix a problem -----
  onOff("signZone", {
    id: "sign_zone", label: "Signs count only above a line", says: ["signs count only above a line", "signs only above a line", "sign zone", "sign line"], section: "fix a problem", voice: "always", where: PROBLEM,
    help: "Hands below a line in the picture are ignored, so drumming down there can't set off a sign.",
    hint: ({ signZone }) => (signZone ? "Raise your hand above the dashed line to make a sign. Hands below it are drawn grey." : "Try this if drum strokes still set off signs."),
  }),
  number("zoneLine", {
    id: "sign_zone_line", label: "Height of the line", says: ["height of the line", "line height"], section: "fix a problem", voice: "always", where: PROBLEM,
    help: "How high a hand must be for its signs to count, from the bottom of the picture.",
    min: 10, max: 90, step: 5, unit: "%", nudge: 10, up: ["higher"], down: ["lower"], slider: { low: "low", high: "high" },
  }),

  // ----- Settings: Exact numbers -----
  number("hitSensitivity", {
    id: "hit_sensitivity", label: "Hit sensitivity", says: ["hit sensitivity", "drum sensitivity"], section: "exact numbers", voice: "always", where: EXACT,
    help: "How soft a hit may be and still count. Lower means that only loud hits count.",
    min: 0, max: 100, step: 5, unit: "%", nudge: 10, slider: { low: "loud hits", high: "soft hits too" },
  }),
  number("dwell", {
    id: "hold_ms", label: "Hold before a sign counts", says: ["hold before a sign counts", "hold time", "sign hold"], section: "exact numbers", voice: "always", where: EXACT,
    help: "How long a sign must be held before it counts.",
    min: 0, max: 1500, step: 25, unit: " ms", nudge: 50, up: ["longer"], down: ["shorter"],
  }),
  number("motion", {
    id: "motion_limit", label: "Ignore hands moving faster than", says: ["ignore hands moving faster than", "motion limit", "hand speed limit", "hand speed"], section: "exact numbers", voice: "always", where: EXACT,
    help: "Hands moving faster than this are not read as signs.",
    min: 0.5, max: 20, step: 0.5, unit: " palms/s", nudge: 1, up: ["faster"], down: ["slower"],
  }),
  number("knobGain", {
    id: "knob_sensitivity", label: "Knob sensitivity", says: ["knob sensitivity", "sensitivity"], section: "exact numbers", voice: "always", where: EXACT,
    help: "How far the knobs move per hand movement.",
    min: 0.5, max: 2, step: 0.1, unit: "", nudge: 0.2, slider: {},
  }),
  number("nudge", {
    id: "timing_nudge", label: "Timing nudge", says: ["timing nudge", "nudge", "sound timing"], section: "exact numbers", voice: "always", where: EXACT,
    help: "Sends the music a little earlier or later. If Bandmate sounds late against your playing, go below 0.",
    hint: () => "If Bandmate sounds late against your playing or Logic, go below 0. It moves everything that lands in time; a change that lands right away can't come earlier.",
    min: -MAX_NUDGE_MS, max: MAX_NUDGE_MS, step: 5, unit: " ms", nudge: 10, up: ["later"], down: ["earlier"], slider: { low: "earlier", high: "later" },
  }),
  choice("chordSigns", [
    { value: "take over", label: "takes over (the loop ends)", says: ["takes over", "end the loop", "ends the loop", "normal"] },
    { value: "add", label: "joins the end of the loop", says: ["joins", "join", "joins the loop", "join the loop"] },
    { value: "swap", label: "replaces the chord playing now", says: ["swaps", "replace", "replaces", "replaces the chord", "replace the chord"] },
  ], {
    id: "chord_signs_during_loop", label: "A chord sign during a loop", says: ["a chord sign during a loop", "chord sign during a loop", "chord signs during a loop", "chord signs"], section: "exact numbers", voice: "always", where: EXACT,
    help: "What a chord sign does while a chord loop plays.",
    repeats: true, // "add my chords" with no loop playing: the next chord sign starts one, each time it is asked
    set: (ctx, how) => ctx.setChordSigns(how as ChordSigns),
  }),
  choice("aiModel", [
    { value: "anthropic/claude-haiku-5.5", label: "Claude Haiku 5.5 (fast, cheapest)", says: ["haiku", "claude haiku", "the fast one", "the cheap one"] },
    { value: "anthropic/claude-sonnet-5.5", label: "Claude Sonnet 5.5 (smarter, ~20× the cost)", says: ["sonnet", "claude sonnet", "the smart one"] },
  ], {
    id: "ai_model", label: "AI model", says: ["ai model", "model"], section: "exact numbers", voice: "train", where: EXACT,
    help: "The AI that works out requests in your own wording.",
  }),
  choice("midiOut", [{ value: "", label: "nothing", says: ["nothing"] }], {
    id: "midi_output", label: "Send MIDI to", says: ["send midi to", "midi output", "midi out"], section: "sound, one by one", voice: "never", where: BY_SOUND_SOURCE,
    help: "The MIDI connection the notes go to.",
    open: true, clean: undefined,
  }),
  choice("clockIn", [{ value: "auto", label: "auto (“Bandmate Clock”)", says: [] }, { value: "", label: "nothing (own clock)", says: ["nothing"] }], {
    id: "clock_input", label: "Follow the clock from", says: ["follow the clock from", "clock input", "midi clock"], section: "sound, one by one", voice: "never", where: BY_SOUND_SOURCE,
    help: "The MIDI connection whose tempo is followed.",
    open: true, clean: undefined,
  }),
  onOff("mute", {
    id: "mute_browser_sound", label: "Mute browser sound", says: ["mute browser sound", "browser sound"], section: "sound, one by one", voice: "never", where: BY_SOUND_SOURCE,
    help: "Silences this computer, for when Logic makes the sound.",
  }),
];

/** Settings without a control of their own, and why. */
export const NOT_CONTROLS: Partial<Record<keyof Settings, string>> = {
  switches: "a foot switch or pad is chosen by pressing it",
  micAsked: "remembers that the microphone question was answered; Kazoo listening sets it",
};

const BY_ID = new Map(CONTROLS.map((c) => [c.id, c]));
export const findControl = (id: string) => BY_ID.get(id);

/** For ids written in the code: a wrong one is a bug. */
export function control(id: string): Control {
  const c = BY_ID.get(id);
  if (!c) throw new Error(`no control ${id}`);
  return c;
}

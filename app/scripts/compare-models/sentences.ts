// What to say to each model: only sentences that Kazoo's own rules leave to the AI (a test checks
// that), as people say them and as speech recognition writes them down.
//
// `want` is what may happen: calls joined by ";", other right answers after "|", and "" for none
// (it should ask, or say it can't). In a call, "k=v" is a value, "k>n" and "k<n" a range, and
// arguments that aren't named don't matter.

export interface Sentence {
  say: string;
  want: string;
  /** The AI writes music for this, which may take longer. */
  writes?: true;
}
const group = (rows: [say: string, want: string][], more: Partial<Sentence> = {}): Sentence[] => rows.map(([say, want]) => ({ say, want, ...more }));

/** What Kazoo is doing when it is said; see core/ai/tools.ts and aiState() in bandmate/aiTools.ts. */
export const STATE = {
  key: "D major", chord: "I (D)", progression: "I V vi IV", drone: false, rhythms: ["congas"],
  layers: [{ name: "sparse funk bass", kind: "bass", writtenIn: "4/4", code: 'n("0 _ ~ 0 ~ ~ 7 ~ ~ ~ 4 _ ~ ~ <6 5> ~")' }, { name: "drums", kind: "drums", writtenIn: "4/4", code: 's("bd hh sd hh")' }],
  layerLevels: { drums: 1, percussion: 1, bass: 1, riff: 1 }, mutedLayers: [], sections: ["Verse", "Chorus"], keptParts: ["night riff (riff)"],
  knobs: { Intensity: 64, Brightness: 64, Space: 50, Movement: 40 }, tempo: 90, timeSignature: "4/4", followingDawClock: false, dawConnected: false,
  vocabulary: "Main", vocabularies: ["Main", "Gig set"], signs: ["Sign 1: chord I", "Sign 2: nothing yet"],
};

const UP = "set_knob knob=Intensity change>0 | set_knob knob=Intensity percent>50";
const DOWN = "set_knob knob=Intensity change<0 | set_knob knob=Intensity percent<50";
const NO_BASS = "stop_part kind=bass | mute_layer layer=bass muted=true";
const NO_DRUMS = "stop_part kind=drums | mute_layer layer=drums muted=true";

export const SENTENCES: readonly Sentence[] = [
  // Loose wordings
  ...group([
    ["thicken things up", UP],
    ["strip it back a little", DOWN],
    ["give it some more energy", UP],
    ["make it feel sleepier", `${DOWN} | set_tempo change<0 | set_knob knob=Intensity change<0; set_tempo change<0 | set_tempo bpm<90`],
    ["half as loud", "set_knob knob=Intensity change<0 | set_knob knob=Intensity percent<40"],
    ["make it sound more distant", "set_knob knob=Space change>0 | set_knob knob=Space percent>40"],
    ["it is too dry in here", "set_knob knob=Space change>0 | set_knob knob=Space percent>40"],
    ["all the reverb you have got", "set_knob knob=Space percent=100 | set_knob knob=Space change>70"],
    ["that is too bright", "set_knob knob=Brightness change<0 | set_knob knob=Brightness percent<50"],
    ["take the tempo down a notch", "set_tempo change<0 | set_tempo bpm<90"],
    ["slow it way down", "set_tempo change<0 | set_tempo bpm<80 | set_tempo times<1"],
    ["silence the drums for now but keep the rest", NO_DRUMS],
    ["bring the bass back into the mix", "mute_layer layer=bass muted=false | layer_level layer=bass change>0"],
    ["make the drums sit further back in the mix", "layer_level layer=drums change<0 | layer_level layer=drums percent<100"],
    ["fade to nothing over sixteen", "fade_out bars=16"],
    ["build up the energy across the next eight bars", "ramp_knob knob=Intensity value>90 bars=8"],
    ["turn the click thing on", "change_setting setting=metronome value=true"],
    ["get rid of that clicking sound", "change_setting setting=metronome value=false"],
    ["stop talking over me and quit listening", "stop_listening"],
    ["quit adding my chords to the loop", "chord_signs do=take over"],
    ["call this part the verse", "save_section name=verse"],
    ["let's save where we are as the big ending", "save_section name=big ending"],
    ["play me something bluesy with four chords", "play_progression"],
    ["what can I ask you to do", "help"],
  ]),
  // Misheard
  ...group([
    ["bring in the bungos and the shaker", "rhythm pattern=congas on=true; rhythm pattern=shaker on=true | rhythm pattern=shaker on=true; play_part kind=percussion"],
    ["let us play in seven", "set_meter meter=7/8"],
    ["can you muse the bass", NO_BASS],
    ["take the base player out for now", NO_BASS],
    ["make the drums choir", "layer_level layer=drums change<0 | layer_level layer=drums percent<100"],
    ["give us a blue sea chord thing to loop", "play_progression"],
    ["take the tempo to a hundred intend", "set_tempo bpm=110"],
    ["put a drone under neath", "drone on=true"],
    ["more reefer on everything", "set_knob knob=Space change>0"],
    ["change the key two e miner", "set_key tonic=E mode=minor"],
  ]),
  // Two requests at once
  ...group([
    ["put us in g and bring the drone in", "set_key tonic=G; drone on=true"],
    ["hit the four and make it brighter", "set_chord degree=4; set_knob knob=Brightness change>0"],
    ["start the drone in the background and slow to eighty", "drone on=true; set_tempo bpm=80"],
    ["let's go somewhere sadder, like e minor", "set_key tonic=E mode=minor"],
    ["pull the drums out and drown it in echo", "stop_part kind=drums; set_knob knob=Space change>0 | mute_layer layer=drums muted=true; set_knob knob=Space change>0 | stop_part kind=drums; set_knob knob=Space percent>60 | mute_layer layer=drums muted=true; set_knob knob=Space percent>60"],
    ["quit with the hand drums and turn the click thing on", "rhythm pattern=congas on=false; change_setting setting=metronome value=true"],
  ]),
  // Cut off, or not for Kazoo: do nothing
  ...group([
    ["bring in the", ""],
    ["can you make the", ""],
    ["maybe we should um", ""],
    ["actually the band said the bass was too loud last night", ""],
    ["what a great crowd tonight", ""],
    ["we should take it from the second chorus again", ""],
    ["did you see the drummer from that other band", ""],
    ["my hands are cold", ""],
  ]),
  // Things it can't do
  ...group([
    ["order me a pizza", ""],
    ["play wonderwall by oasis", ""],
    ["make a trumpet sound", ""],
    ["email the band the set list", ""],
    ["record what I am playing", ""],
    ["kill the lights", ""],
    ["teach yourself a new hand shape from me", ""],
    ["turn the lights down a bit", ""],
  ]),
  // Music to write
  ...group(
    [
      ["write me a funky slap bass line", "play_part kind=bass"],
      ["i want a melody that floats over the top", "play_part kind=riff"],
      ["kick on one and three, snare on two and four, and hats on all the eighths", "play_part kind=drums | drum_beat"],
      ["a drum fill every fourth bar", "play_part kind=drums"],
      ["rattle something quietly underneath", "play_part kind=percussion | rhythm pattern=shaker on=true"],
      ["write a bass line that walks between the chords", "play_part kind=bass"],
    ],
    { writes: true },
  ),
];

// Sentences as people say them and as recognizers write them, and the commands they lead to.
// Written before looking at what the code did with them. Add every real miss found in use.
import { describe, expect, it } from "vitest";
import { shortTools } from "./fakeTalk";
import { WakeParser } from "./wake";

const check = (rows: [string, string][]) => it.each(rows)("%s", (text, calls) => expect(shortTools(text)).toBe(calls));

describe("other ways to ask", () =>
  check([
    ["could you bring in the congas", "rhythm congas true"],
    ["I'd like the shaker please", "rhythm shaker true"],
    ["let's have the congas", "rhythm congas true"],
    ["let's hear the congas", "rhythm congas true"],
    ["how about some congas", "rhythm congas true"],
    ["why don't you bring in the shaker", "rhythm shaker true"],
    ["can you maybe bring in the shaker", "rhythm shaker true"],
    ["okay so bring in the congas now", "rhythm congas true"],
    ["give me the congas please", "rhythm congas true"],
    ["go ahead and stop the congas", "rhythm congas false"],
    ["get rid of the congas", "rhythm congas false"],
    ["cut the shaker", "rhythm shaker false"],
    ["I'd like you to stop the shaker", "rhythm shaker false"],
    ["go ahead and start the drone", "drone true"],
    ["let's go to the four chord", "set_chord 4"],
    ["could we go to the five chord", "set_chord 5"],
    ["take it to the four chord", "set_chord 4"],
    ["give me the two chord", "set_chord 2"],
    ["go ahead and play a one four five", "play_progression 145"],
    ["loop one five six four", "play_progression 1564"],
    ["make it louder", "set_knob Intensity 25"],
    ["I want it louder", "set_knob Intensity 25"],
    ["we need more intensity", "set_knob Intensity 25"],
    ["turn up the volume", "set_knob Intensity 25"],
    ["turn the volume up", "set_knob Intensity 25"],
    ["can you lower the volume", "set_knob Intensity -25"],
    ["make it a bit quieter", "set_knob Intensity -25"],
    ["raise the brightness", "set_knob Brightness 25"],
    ["let's make it darker", "set_knob Brightness -25"],
    ["turn down the reverb", "set_knob Space -25"],
    ["can we have more reverb", "set_knob Space 25"],
    ["could you make it faster", "set_tempo 6"],
    ["can you speed it up", "set_tempo 6"],
    ["slow down a bit", "set_tempo -6"],
    ["let's go a lot faster", "set_tempo 18"],
    ["make the tempo 100", "set_tempo 100"],
    ["take the tempo down to 80", "set_tempo 80"],
    ["bring the tempo up a little", "set_tempo 6"],
    ["let's do half time", "set_tempo 0.5"],
    ["let's do it in six eight", "set_meter 6/8"],
    ["let's try seven eight", "set_meter 7/8"],
    ["let's change the key to G", "set_key g"],
    ["let's play in E minor", "set_key E minor"],
    ["put it in A minor", "set_key A minor"],
    ["I'd like a drum beat with kick and snare", "drum_beat kick,snare"],
    ["could I get a cowbell", "change_drums cowbell"],
    ["would you mind turning off the metronome", "change_setting metronome false"],
    ["do you think you could turn on the metronome", "change_setting metronome true"],
    ["I need the metronome on", "change_setting metronome true"],
    ["just turn on the metronome", "change_setting metronome true"],
    ["let's drop out for two bars", "drop_out 2"],
    ["drop everything for two bars", "drop_out 2"],
    ["everybody back in", "come_back"],
    ["let's fade out", "fade_out"],
    ["build it up over four bars", "ramp_knob Intensity 127 4"],
    ["keep that one", "keep_part"],
    ["can you show me the settings", "settings_panel true"],
    ["take me to play mode", "set_mode play"],
    ["let's go to the play screen", "set_mode play"],
    ["I want to go to train mode", "set_mode train"],
    ["let's pause for a second", "pause true"],
    ["let's carry on", "pause false"],
  ]));

describe("misheard", () =>
  check([
    ["metro gnome on", "change_setting metronome true"],
    ["turn on the metronom", "change_setting metronome true"],
    ["turn of the metronome", "change_setting metronome false"],
    ["turn of the congas", "rhythm congas false"],
    ["temple 120", "set_tempo 120"],
    ["temple up ten", "set_tempo 10"],
    ["set the temper to 100", "set_tempo 100"],
    ["seventh cords on", "change_setting seventh_chords true"],
    ["seven chords on", "change_setting seventh_chords true"],
    ["cords change right away", "change_setting chord_changes_land right away"],
    ["whole time 300", "change_setting hold_ms 300"],
    ["nob sensitivity 2", "change_setting knob_sensitivity 2"],
    ["science fire 80", "change_setting sign_sensitivity 80"],
    ["science fire while I drum", "fix_signs fires while drumming"],
    ["my science get missed", "fix_signs gets missed"],
    ["bring in the kongas", "rhythm congas true"],
    ["bring in the conga's", "rhythm congas true"],
    ["just the conga", "rhythms_only congas"],
    ["drown off", "drone false"],
    ["turn on the drown", "drone true"],
    ["add a cow bell", "change_drums cowbell"],
    ["take out the high hats", "change_drums hi-hats"],
    ["go to the for chord", "set_chord 4"],
    ["go to the to chord", "set_chord 2"],
    ["play a one for five", "play_progression 145"],
    ["play a two five won", "play_progression 251"],
    ["play a 1 4 5", "play_progression 145"],
    ["key of E miner", "set_key E minor"],
    ["key of bee flat", "set_key b flat"],
    ["key of see minor", "set_key C minor"],
    ["switch to six ate", "set_meter 6/8"],
    ["seven ate", "set_meter 7/8"],
    ["fate out over eight bars", "fade_out 8"],
    ["brake for four bars", "drop_out 4"],
    ["re verb all the way down", "set_knob Space 0"],
    ["seen three", "launch_scene 3"],
    ["scene for", "launch_scene 4"],
    ["paws", "pause true"],
    ["undue that", "undo"],
    ["and do that", "undo"], // Kazoo's own hearing
    ["bring in the condos", "rhythm congas true"],
    ["clear the mini log", "clear_log midi"],
    ["open the setting", "settings_panel true"],
  ]));

describe("several commands", () =>
  check([
    ["metronome on and tempo 100 and bring in the congas", "change_setting metronome true; set_tempo 100; rhythm congas true"],
    ["stop the congas and turn on the drone", "rhythm congas false; drone true"],
    ["tempo 120 and key of G and seventh chords on", "set_tempo 120; set_key g; change_setting seventh_chords true"],
    ["louder and a bit faster", "set_knob Intensity 25; set_tempo 6"],
    ["go to play and bring in the congas", "set_mode play; rhythm congas true"],
    ["open the settings and turn on the metronome", "settings_panel true; change_setting metronome true"],
    ["turn off the drone and the congas", "drone false; rhythm congas false"],
    ["bring in the congas then go to the five chord", "rhythm congas true; set_chord 5"],
    ["mute the shaker and make it quieter", "rhythm shaker false; set_knob Intensity -25"],
    ["go to the four chord and turn on the drone and tempo 90", "set_chord 4; drone true; set_tempo 90"],
    ["kill the drums and the bass", "stop_part drums; rhythm bassGroove false"],
    ["clear the MIDI log and hide actions", "clear_log midi; show_actions false"],
    ["drone on and make it feel like the ocean", "AI"],
    ["bring in the congas and do something about the lights", "AI"],
  ]));

describe("with a timing word", () =>
  check([
    ["bring in the congas on the next bar", "rhythm congas true"],
    ["bring in the shaker right away", "rhythm shaker true"],
    ["go to the four chord right now", "set_chord 4"],
    ["go to the five chord on the next bar", "set_chord 5"],
    ["metronome on right away", "change_setting metronome true"],
    ["play a one four five from the next bar", "play_progression 145"],
    ["changes right away", "change_setting chord_changes_land right away"],
    ["chord changes on the next bar", "change_setting chord_changes_land next bar"],
  ]));

describe("a second look, at what the rules above could get wrong", () =>
  check([
    ["put the bass in", "rhythm bassGroove true"],
    ["bring the congas back in", "rhythm congas true"],
    ["can't you bring in the congas", "rhythm congas true"],
    ["won't you turn on the metronome", "change_setting metronome true"],
    ["throw in a cowbell", "change_drums cowbell"],
    ["I would like some shaker", "rhythm shaker true"],
    ["we want the drone on", "drone true"],
    ["do you mind stopping the congas", "rhythm congas false"],
    ["remove the shaker", "rhythm shaker false"],
    ["increase the reverb", "set_knob Space 25"],
    ["double time", "set_tempo 2"],
    ["let's go double time", "set_tempo 2"],
    ["stop everything", "stop_all"],
    ["stop everything for four bars", "drop_out 4"],
    ["the four chord", "set_chord 4"],
    ["turn off the congas and the shaker", "rhythm congas false; rhythm shaker false"],
    ["turn off the metronome and bring in the congas", "change_setting metronome false; rhythm congas true"],
    ["bring in the congas and turn off the drone", "rhythm congas true; drone false"],
    ["play a one four five and one", "play_progression 1451"],
    ["key of B flat minor", "set_key Bb minor"],
    ["science is fun", "AI"],
    ["I lost my temper", "AI"],
    ["I want to be a rock star", "AI"],
    ["why don't we take a break", "AI"],
    ["let's have a break", "AI"],
    ["can you hear me", "AI"],
    ["that was the best beat of my life", "AI"],
    ["we need more cowbell", "change_drums cowbell"],
  ]));

describe("modifiers", () =>
  check([
    ["add a modifier to sign two that makes it minor", "add_modifier sign two minor"],
    ["could you give the four chord a seventh modifier", "add_modifier the four chord seventh"],
    ["let's add a minor modifier to sign two", "add_modifier sign two minor"],
    ["add a modify her to sign two that makes it minor", "add_modifier sign two minor"],
    ["add a minor modifire to sign two", "add_modifier sign two minor"],
    ["make sign two's modifier a seventh", "change_modifier sign two seventh"],
    ["get rid of the minor modifier on sign two", "remove_modifier sign two minor"],
    ["take the modifier off sign two", "remove_modifier sign two"],
    ["what modifiers does sign two have", "sign_modifiers sign two has"],
    ["what modifiers can the stop sign have", "sign_modifiers the stop sign can have"],
    ["add a minor modifier to sign two and bring in the congas", "add_modifier sign two minor; rhythm congas true"],
    ["bring in the congas and remove the modifier from sign two", "rhythm congas true; remove_modifier sign two"],
    ["put the congas on sign two and turn on the drone", "assign_sign sign two rhythm congas; drone true"],
  ]));

describe("its name, as recognizers write it", () => {
  const heard = (text: string) => new WakeParser().feed(text, true, 0);
  it.each(["Kazoo", "ka zoo", "kazu", "gazoo", "casoo", "car zoo", "kazoos", "Kazoom", "khazoo", "kazew", "cazoo", "kuzoo", "hey kazoo", "okay kazoo"])("%s", (name) => {
    expect(heard(`${name}, bring in the congas`)).toEqual({ kind: "command", text: "bring in the congas" });
  });
  it.each(["casino", "cuckoo", "the zoo", "bamboo", "cashew", "kung fu"])("not %s", (word) => expect(heard(`${word} bring in the congas`)).toBeNull());
});

describe("requests whose other half used to be dropped", () =>
  check([
    ["let everything drop out for eight and then come back", "drop_out 8"],
    ["mute just the bass please", "rhythm bassGroove false"],
    ["mute everything but the bass", "rhythms_only bassGroove"],
    ["bring in the congas with a shaker on top", "AI"],
    ["play a sad chord loop in a minor", "AI"],
    ["loop one five sex four", "play_progression 1564"],
  ]));

import { describe, expect, it } from "vitest";
import { shortTools } from "./fakeTalk";
import { nearestCommand } from "./repair";

// What people say, and what recognizers write. Add every real mishearing found in use.
describe("sentences", () => {
  it.each([
    // layers and sections
    ["turn the bass down a little", "layer_level bass -15"],
    ["drums a lot louder", "layer_level drums 50"],
    ["quieter drums", "layer_level drums -25"],
    ["mute the chords", "mute_layer chords true"],
    ["bring the riff back in", "mute_layer riff false"],
    ["save this as the chorus", "save_section chorus"],
    ["call this verse two", "save_section verse two"],
    ["keep this as funky bass", "keep_part bass funky bass"],
    ["take it to the bridge", "play_section bridge"],
    ["back to the verse and louder", "play_section verse; set_knob Intensity 25"],
    ["swing it", "change_setting swing 60"],
    ["add a bit of swing", "change_setting swing 30"],
    ["no swing", "change_setting swing 0"],
    ["recorded instruments off", "change_setting recorded_instruments false"],
    ["real instruments on", "change_setting recorded_instruments true"],
    // several commands
    ["bring in the congas and the shaker", "rhythm congas true; rhythm shaker true"],
    ["bring in the congas and go to the four chord", "rhythm congas true; set_chord 4"],
    ["stop the congas and the shaker", "rhythm congas false; rhythm shaker false"],
    ["play the bass then louder", "rhythm bassGroove true; set_knob Intensity 25"],
    ["play a one four five and bring in the shaker", "rhythm shaker true; play_progression 145"],
    ["bring in the congas and make it sad", "AI"],
    // rhythms
    ["just the congas", "rhythms_only congas"],
    ["stop everything but the shaker", "rhythms_only shaker"],
    ["bring in everything", "rhythm all true"],
    ["stop the rhythms", "rhythm all false"],
    ["give me a funky bass line", "AI"],
    ["bring in the bass line", "rhythm bassGroove true"],
    ["keep this", "keep_part"],
    ["stop the riff", "stop_part riff"],
    // drums
    ["give me a drum beat", "drum_beat"],
    ["give me a drum beat with kick, snare and hi-hats", "drum_beat kick,snare,hi-hats"],
    ["give me a drum beat with a kick drum, a clap and a cowbell in 7/8", "set_meter 7/8; drum_beat kick,clap,cowbell"],
    ["play a beat using congas and shaker", "drum_beat shaker,congas"],
    ["add a cowbell", "change_drums cowbell"],
    ["add congas to the drums", "change_drums congas"],
    ["take out the hi hats", "change_drums hi-hats"],
    ["kill the drums", "stop_part drums"],
    ["stop the drums", "stop_part drums"],
    ["bring the drums back in", "drum_beat"],
    ["kill the drums and play a one four five", "stop_part drums; play_progression 145"],
    ["give me a drum beat with kick and snare and a two five one", "drum_beat kick,snare; play_progression 251"],
    ["give me a funky drum beat with kick and snare", "AI"],
    ["make the drums busier", "AI"],
    ["change the time signature", "set_meter"],
    ["change the time signature to seven eight", "set_meter 7/8"],
    ["change the time signature to 5/4", "set_meter 5/4"],
    // tempo
    ["a bit faster", "set_tempo 6"],
    ["slow it down", "set_tempo -6"],
    ["tempo up ten", "set_tempo 10"],
    ["set the tempo to 95", "set_tempo 95"],
    ["half time", "set_tempo 0.5"],
    // key
    ["key of E minor", "set_key E minor"],
    ["switch to B flat major", "set_key Bb major"],
    ["put it in the key of G sharp", "set_key Ab"],
    ["up a whole step", "transpose 2"],
    // knobs
    ["set brightness to 80", "set_knob Brightness 80"],
    ["reverb all the way down", "set_knob Space 0"],
    ["volume up", "set_knob Intensity 25"],
    // settings
    ["seventh chords on", "change_setting seventh_chords true"],
    ["turn off the metronome", "change_setting metronome false"],
    ["chords should change on the next bar", "change_setting chord_changes_land next bar"],
    ["changes on the next beat", "change_setting chord_changes_land next beat"], // the answer says which timings exist
    ["make tilt control space", "change_setting tilt_knob Space"],
    // sign sets
    ["use the jazz signs", "use_vocabulary jazz"],
    ["switch to the jazz night sign set", "use_vocabulary jazz night"],
    // over several bars
    ["drop out", "drop_out"],
    ["drop out for four bars", "drop_out 4"],
    ["come back in", "come_back"],
    ["fade out over eight bars", "fade_out 8"],
    ["build over eight bars", "ramp_knob Intensity 127 8"],
    // loop and signs
    ["add my chords", "chord_signs add"],
    ["stop adding", "chord_signs take over"],
    ["take out the last chord", "remove_last_chord"],
    // talking
    ["what can I say", "help"],
    ["what's playing", "status"],
    ["stop", "stop_all"],
    // misheard
    ["bring in the base", "rhythm bassGroove true"],
    ["bring in the shaper", "rhythm shaker true"],
    ["go to the four cord", "set_chord 4"],
    ["drown on", "drone true"],
    // left to the AI
    ["it keeps firing by accident", "AI"],
    ["something sad in four chords", "AI"],
  ])("%s", (text, calls) => expect(shortTools(text)).toBe(calls));

  it("names the nearest command after a miss", () => {
    expect(nearestCommand("do something with congas")).toBe("bring in the congas");
    expect(nearestCommand("hello there")).toBeNull();
  });
});

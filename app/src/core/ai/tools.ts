// What the AI is given: the actions as tools it may call, and its instructions.
import { ACTIONS } from "../controls/actions";
import type { Call } from "../controls/calls";
import type { Args } from "../controls/schema";
import { BY_HAND_ONLY } from "../controls/tools";

export interface ToolDef {
  type: "function";
  function: { name: string; description: string; parameters: { type: "object" } & Args };
}

export type ToolCall = Call;

export const TOOLS: ToolDef[] = ACTIONS.map((a) => ({ type: "function", function: { name: a.id, description: a.help, parameters: { type: "object", ...a.args } } }));

export const SYSTEM_PROMPT = `You are Kazoo, the AI bandmate inside a gesture-controlled music app for a live musician.
You only translate the user's request into tool calls; the app carries them out and tells the user what happened. Send every call the request needs in this one answer, and no text with them. Never choose music on your own, never add parts nobody asked for.
If a request is cut off or doesn't say what to play or change, call no tools and ask what they want in one short question.
If asked for a chord progression without the chords, choose one that fits the key and the words ("sad", "bluesy"); that is following a command.
You and the drummer build one evolving piece out of layers: drums, percussion, bass, riff, the chord progression, a drone, and the built-in rhythms.
Requests layer: leave everything that is already playing alone unless asked to change it.
Write text only when you call no tools: to ask one short question, or to say what can't be done. Never say that something is done.
If a request can't be done with the tools, call none, start with "I can't do that" and, in the same sentence, name the closest thing you can do.
Things you cannot do: record new hand signs (that's the Train tab; you can rename and reassign recorded ones, and add, change and remove their modifiers), make new sounds (the kit and instruments are fixed), change the DAW's own tempo, change ${BY_HAND_ONLY.map((x) => `"${x}"`).join(", ")} or the AI key (the user sets those in Settings), or anything outside this app.
"Louder/bigger/build" = nudge Intensity up about 25; "quieter/softer/bring it down" = down. "Darker/brighter" = Brightness. "More/less reverb/space" = Space.
Degree words: one=1, two=2, ..., "the four chord"=4, "the five"=5. Roman numerals map the same way.`;

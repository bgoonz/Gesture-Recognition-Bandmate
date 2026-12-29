// Talking about signs: "sign one is called position one", "put the congas on position one",
// "position one should turn the drone on and off", "put that on sign two".
import { findSign } from "../signs/names";
import type { Sign } from "../signs/types";
import { DEGREE, findProgression } from "./progressionWords";
import { isPartOfSong, layerNamed } from "./layerWords";
import { findLoopCommand } from "./loopWords";
import { patternIn } from "./patternWords";
import type { ToolCall } from "./tools";

const POLITE = /^(?:okay|ok|so|now|please|can you|could you|i want you to|i want|i d like|let s)\s+/;
const RENAME = [
  /^(?:rename|change the name of) (sign \w+|.+?) (?:to|as) (.+)$/,
  /^(.+?) (?:is|should be|will be) (?:now )?(?:called|named) (.+)$/,
  /^(?:call|name) (sign \w+|this sign) (.+)$/,
];
const LINK = /^(?:put|assign|reassign|map|bind|attach|associate|link|connect|set|change|switch) (.+)$/;
const DOES = /^(?:make |have |let |set )?(.+?) (?:(?:should|could|will|can|to|now|just|also) )*(?:turns?|toggles?|starts?|plays?|does|do|controls?|triggers?|means?|goes to|go to|brings? in|jumps? to|be|is) (.+)$/;
const MUTES = /^(?:make |have |let )?(.+?) (?:(?:should|could|will|can|to|now|just|also) )*(?:mutes?(?: and unmutes?)?|unmutes?|silences?|brings? back) (.+)$/;
const LOOPS = /^(?:make |have |let )?(.+?) (?:(?:should|could|will|can|to|now|just|also) )*(?:loops?|repeats?) (.+)$/;
/** The sign in front of the camera, however it is said. */
export const SHOWN = /\b(?:the |my )?(?:sign (?:that )?i (?:m|am) (?:now )?(?:showing|making|holding|doing|signing)(?: (?:you|now|right now))?|current sign|sign i m on)\b/g;
const LAST = /^(?:that|this|it|what (?:you|kazoo|we) just \w+|the last (?:thing|one)(?: you \w+)?|the thing you just \w+)$/;

/** What a sign should do, as arguments of assign_sign; null when it isn't clear. */
function parseAction(raw: string): Record<string, unknown> | null {
  const a = raw.replace(/\b(?:on (?:and|or) off|off and on)\b/g, " ").replace(/\s+/g, " ").trim().replace(/^on (?=the )/, "");
  if (LAST.test(a)) return { action: "last_change" };
  const loop = findLoopCommand(a);
  if (loop?.name === "loop_that") return { action: "loop_that", ...loop.args };
  if (loop?.name === "remove_loop_layer") return { action: loop.name };
  if (/^(?:nothing|do nothing)$/.test(a)) return { action: "nothing" };
  if (/^(?:the )?chords? off$|^stop the chords?$/.test(a)) return { action: "chord_off" };
  if (/^(?:the )?drone$/.test(a)) return { action: "drone" };
  if (/^(?:stop|stop everything|stop all|panic|everything off)$/.test(a)) return { action: "stop_all" };
  if (/^stop (?:the |all )*rhythms?$/.test(a)) return { action: "stop_rhythms" };
  const muted = a.match(/^(?:mute|muting|unmute) (.+)$/);
  const layer = muted ? layerNamed(muted[1]) : [layerNamed(a)].find((l) => l === "drums" || l === "percussion" || l === "riff");
  if (layer) return { action: "layer", layer };
  const section = a.replace(/^(?:go(?:es)? to|jumps? to|play|start) /, "").replace(/^(?:the|my) /, "");
  if (isPartOfSong(section) && !/^section /.test(section)) return { action: "section", section };
  const scene = a.match(/^(?:the )?(?:scene|section) (\w+)$/);
  if (scene) return { action: "scene", scene: Number(scene[1]) || (scene[1] === "eight" ? 8 : DEGREE[scene[1]]) };
  const chord = a.match(/^(?:the )?(?:chord )?(\w+)(?: chord)?$/);
  if (chord && DEGREE[chord[1]]) return { action: "chord", degree: DEGREE[chord[1]] };
  const pattern = a.match(/^(?:the |a )?([a-z]+)(?: groove| line| rhythm)?$/) && patternIn(a);
  if (pattern) return pattern === "all" ? { action: "rhythm" } : { action: "rhythm", pattern };
  if (/^(?:the |that |this )?(?:chords|loop)$/.test(a)) return { action: "progression" };
  const progression = findProgression(` ${a} `);
  if (progression?.call.name === "play_progression" && !progression.rest.replace(/\b(?:a|the|that|this)\b/g, "").trim()) return { action: "progression", ...progression.call.args };
  return null;
}

/** A command about a sign, or null. `t` is lower-case words. */
export function findSignCommand(t: string, signs: readonly Sign[]): ToolCall | null {
  let s = t.trim();
  while (POLITE.test(s)) s = s.replace(POLITE, "");
  s = s.replace(SHOWN, "this sign");
  // "sign four" may not exist: still ours, so the answer can say so.
  const isSign = (x: string) => !!findSign(signs, x) || /^sign \w+$|^this sign$/.test(x);

  for (const re of RENAME) {
    const m = s.match(re);
    if (m && isSign(m[1])) return { name: "rename_sign", args: { sign: m[1], name: m[2] } };
  }
  const assign = (sign: string, action: string): ToolCall | null => {
    const args = isSign(sign) ? parseAction(action) : null;
    return args && { name: "assign_sign", args: { sign, ...args } };
  };
  const link = s.match(LINK);
  if (link) {
    const words = link[1].split(" ");
    for (let i = words.length - 2; i > 0; i--) {
      if (!["to", "on", "onto", "with", "as"].includes(words[i])) continue;
      const [left, right] = [words.slice(0, i).join(" "), words.slice(i + 1).join(" ")];
      const found = assign(right, left) ?? assign(left, right);
      if (found) return found;
    }
  }
  const mutes = s.match(MUTES);
  const layer = mutes && isSign(mutes[1]) && layerNamed(mutes[2]);
  if (layer) return { name: "assign_sign", args: { sign: mutes[1], action: "layer", layer } };
  const loops = s.match(LOOPS);
  const looped = loops && isSign(loops[1]) && findLoopCommand(`loop ${loops[2].replace(/\bplay$/, "played")}`);
  if (looped) return { name: "assign_sign", args: { sign: loops[1], action: looped.name, ...looped.args } };
  const does = s.match(DOES);
  return does && assign(does[1], does[2]);
}

// Human-readable MIDI for the log.
import { noteName } from "../music/theory";
import { CONTRACT, DRUMS, ROLE_BY_CHANNEL, type Role } from "./contract";

export interface Decoded {
  role: Role | "?";
  hex: string;
  text: string;
}

export const hex = (bytes: number[]) => bytes.map((b) => b.toString(16).toUpperCase().padStart(2, "0")).join(" ");

export function decode(bytes: number[]): Decoded {
  const [s, d1 = 0, d2 = 0] = bytes;
  const type = s & 0xf0;
  const ch = (s & 0x0f) + 1;
  const role = ROLE_BY_CHANNEL[ch - 1] ?? "?";
  const nn = (n: number) => `${noteName(n).padEnd(4)}(${String(n).padStart(3)})`;
  const chs = `ch${String(ch).padEnd(2)}`;
  const base = { role, hex: hex(bytes) };
  if (type === 0x90 && d2 > 0) {
    if (role === "control") {
      const what =
        d1 === CONTRACT.stopAllNote
          ? "stop all"
          : d1 >= CONTRACT.sceneNoteBase && d1 < CONTRACT.sceneNoteBase + CONTRACT.sceneCount
            ? `scene ${d1 - CONTRACT.sceneNoteBase + 1}`
            : "";
      return { ...base, text: `Note On  ${chs} ${String(d1).padStart(3)}       vel ${d2}  ${what}` };
    }
    if (role === "perc") return { ...base, text: `Note On  ${chs} ${(DRUMS[d1] ?? String(d1)).padEnd(10)} vel ${d2}` };
    return { ...base, text: `Note On  ${chs} ${nn(d1)} vel ${d2}` };
  }
  if (type === 0x80 || type === 0x90) {
    const what = role === "control" ? String(d1).padStart(3) : role === "perc" ? (DRUMS[d1] ?? String(d1)) : nn(d1);
    return { ...base, text: `Note Off ${chs} ${what}` };
  }
  if (type === 0xb0) {
    const what = d1 === 123 ? "  All Notes Off" : d1 >= 20 && d1 <= 23 ? `  macro ${d1 - 19}` : "";
    return { ...base, text: `CC       ${chs} #${d1} = ${d2}${what}` };
  }
  return { ...base, text: `status ${s}` };
}

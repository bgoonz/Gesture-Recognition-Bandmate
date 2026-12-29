// A foot switch, a pad or a pedal that types a key, for the two things that must never be
// misheard: stop everything, and talk to Kazoo. Each is chosen once, by pressing it.
import { CC, NOTE_OFF, NOTE_ON } from "./contract";

const PROGRAM = 0xc0;

/** What a press is: a MIDI message from one port, or a key (many pedals act as a keyboard). */
export type Switch =
  | { kind: "midi"; port: string; message: "note" | "cc" | "program"; channel: number; number: number }
  | { kind: "key"; code: string };

export type SwitchRole = "panic" | "talk";
export type Switches = Record<SwitchRole, Switch | null>;
export const SWITCH_ROLES: readonly SwitchRole[] = ["panic", "talk"];

const MESSAGES = ["note", "cc", "program"];
/** Esc already stops everything, and the others only go with another key. */
const NOT_A_SWITCH = /^(?:Escape|Tab|(?:Shift|Control|Alt|Meta)(?:Left|Right))$/;
/** A pedal that switches over at each press sends "down" only every other time: panic counts "up" too, unless it is just the foot coming off. */
const FOOT_OFF_MS = 1500;

function cleanSwitch(raw: unknown): Switch | null {
  const s = raw as Partial<Record<string, unknown>> | null | undefined;
  if (s?.kind === "key" && typeof s.code === "string") return { kind: "key", code: s.code };
  const byte = (v: unknown, max: number) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;
  if (s?.kind === "midi" && typeof s.port === "string" && MESSAGES.includes(s.message as string) && byte(s.channel, 15) && byte(s.number, 127)) return raw as Switch;
  return null;
}

/** Saved data may be old or edited by hand. */
export function cleanSwitches(raw: unknown): Switches {
  const s = raw as Partial<Switches> | null | undefined;
  return { panic: cleanSwitch(s?.panic), talk: cleanSwitch(s?.talk) };
}

export function describeSwitch(s: Switch): string {
  if (s.kind === "key") return `the ${s.code.replace(/^(?:Key|Digit)/, "").replace(/([a-z])([A-Z])/g, "$1 $2")} key`;
  const what = { note: "note", cc: "control", program: "program" }[s.message];
  return `${what} ${s.number} on ${s.port}`;
}

const same = (a: Switch | null, b: Switch) => JSON.stringify(a) === JSON.stringify(b);

/** A MIDI message as a press or a release. Null for everything that isn't one. A program change only ever comes as a press. */
export function readMidi(port: string, data: ArrayLike<number>): { sw: Switch; down: boolean } | null {
  const [status, number = 0, value = 0] = Array.from(data);
  const type = status & 0xf0;
  const sw = (message: "note" | "cc" | "program"): Switch => ({ kind: "midi", port, message, channel: status & 0x0f, number });
  if (type === NOTE_ON || type === NOTE_OFF) return { sw: sw("note"), down: type === NOTE_ON && value > 0 };
  if (type === CC) return { sw: sw("cc"), down: value >= 64 };
  if (type === PROGRAM) return { sw: sw("program"), down: true };
  return null;
}

/** Whether this message comes from a chosen switch. */
export function isSwitch(switches: Switches, port: string, data: ArrayLike<number>): boolean {
  const p = readMidi(port, data);
  return !!p && SWITCH_ROLES.some((r) => same(switches[r], p.sw));
}

/** Turns presses into "stop everything" and "talk", and learns which switch is which. */
export class SwitchBoard {
  /** The one that takes the next press. */
  learning: SwitchRole | null = null;
  private readonly down: Record<SwitchRole, boolean> = { panic: false, talk: false };
  private panicAt = -Infinity;

  constructor(
    private readonly o: {
      switches: () => Switches;
      panic: () => void;
      /** Held down, or let go. */
      talk: (on: boolean) => void;
      learned: (switches: Switches) => void;
      now: () => number;
    },
  ) {}

  /** Returns true if it meant something here. */
  key(code: string, down: boolean): boolean {
    if (this.learning && NOT_A_SWITCH.test(code)) return false;
    return this.press({ kind: "key", code }, down);
  }

  midi(port: string, data: ArrayLike<number>): boolean {
    const p = readMidi(port, data);
    return !!p && this.press(p.sw, p.down);
  }

  private press(sw: Switch, down: boolean): boolean {
    const { learning } = this;
    if (learning) {
      if (!down) return false;
      this.learning = null;
      const was = this.o.switches();
      const other = learning === "panic" ? "talk" : "panic";
      this.o.learned({ ...was, [learning]: sw, ...(same(was[other], sw) && { [other]: null }) } as Switches);
      this.down[learning] = true; // this press only chose it
      this.panicAt = this.o.now();
      return true;
    }
    const role = SWITCH_ROLES.find((r) => same(this.o.switches()[r], sw));
    if (!role) return false;
    const program = sw.kind === "midi" && sw.message === "program"; // no release: each press switches over
    const again = down && this.down[role] && sw.kind === "midi" && sw.message === "note"; // a pad that never sends its release
    const on = program ? !this.down[role] : down && !again;
    if (on === this.down[role]) return true; // a key repeating, or a pedal sending every position
    this.down[role] = on;
    if (role === "talk") this.o.talk(on);
    else if (on || again || this.o.now() - this.panicAt > FOOT_OFF_MS) {
      this.panicAt = this.o.now();
      this.o.panic();
    }
    return true;
  }

  /** The port was unplugged, or the window lost the keyboard: no release will come. */
  letGo(gone: (s: Switch) => boolean) {
    for (const role of SWITCH_ROLES) {
      const s = this.o.switches()[role];
      if (!s || !this.down[role] || !gone(s)) continue;
      this.down[role] = false;
      if (role === "talk") this.o.talk(false);
    }
  }
}

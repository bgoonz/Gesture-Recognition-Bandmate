// Soundcheck: what has to be right before a gig, a line for each, with a tick or the one thing to
// do about it. The facts come from bandmate/soundcheck.ts; nothing here touches the browser.

export type LineId = "camera" | "signs" | "sound" | "logic" | "tempo" | "switches" | "kazoo" | "backup" | "offline";
/** Buttons a line can offer; the screen knows what they do. */
export type Fix = "start" | "play chord" | "heard it" | "heard nothing" | "teach" | "settings" | "save signs" | "install";

export interface Line {
  id: LineId;
  label: string;
  /** ok: a tick. todo: something to try. problem: something to fix. */
  state: "ok" | "todo" | "problem";
  text: string;
  fixes: Fix[];
}

export interface Facts {
  phase: "idle" | "starting" | "running";
  /** What the app says is wrong with the camera, if anything. */
  cameraAlert: string | null;
  /** How bright the picture is, 0 to 255; null before there is one. */
  brightness: number | null;
  /** The recorded signs, and whether each has been shown since this screen opened. */
  signs: readonly { name: string; shown: boolean }[];
  /** "Just playing" is recorded. */
  restRecorded: boolean;
  chord: "not played" | "played" | "heard" | "not heard";
  /** Where the sound comes from: Logic by MIDI, or null for this computer. */
  logic: null | { port: string; connected: boolean; clockPort: string; followsClock: boolean; bpm: number | null };
  /** The foot switches and pads that were chosen, and whether each has been pressed. */
  switches: readonly { name: string; pressed: boolean }[];
  /** null: listening is off. */
  kazoo: null | { heard: boolean; error: string | null; needsInternet: boolean; online: boolean };
  backedUp: boolean;
  offline: { state: "off" | "saving" | "ready" | "failed"; update: boolean; canInstall: boolean };
}

/** Below and above these, hands are hard to make out. */
export const TOO_DARK = 45;
export const TOO_BRIGHT = 225;

const ok = (text: string, fixes: Fix[] = []) => ({ state: "ok" as const, text, fixes });
const todo = (text: string, ...fixes: Fix[]) => ({ state: "todo" as const, text, fixes });
const problem = (text: string, ...fixes: Fix[]) => ({ state: "problem" as const, text, fixes });

function camera({ phase, cameraAlert, brightness }: Facts) {
  if (cameraAlert) return problem(cameraAlert);
  if (phase === "idle") return todo("Turn on the camera and the sound.", "start");
  if (phase === "starting" || brightness === null) return todo("Starting…");
  if (brightness < TOO_DARK) return problem("Too dark to see your hands well. Put a light in front of you.");
  if (brightness > TOO_BRIGHT) return problem("Too bright. Turn the camera away from the light.");
  return ok("The picture is clear.");
}

function signs({ phase, signs, restRecorded }: Facts) {
  if (!signs.length) return problem("No signs yet.", "teach");
  const left = signs.filter((s) => !s.shown).length;
  if (left) return todo(phase === "running" ? "Show each one once. They make no sound here." : "Start the camera first.");
  if (!restRecorded) return problem("“Just playing” isn't recorded, so playing may set off a sign.", "teach");
  return ok(signs.length === 1 ? "Your sign works." : `All ${signs.length} signs work.`);
}

function sound({ phase, chord, logic }: Facts) {
  if (phase === "idle") return todo("Start first.");
  if (chord === "not played") return todo(logic ? "Play a chord through Logic." : "Play a chord on this computer.", "play chord");
  if (chord === "played") return todo("Did you hear it?", "heard it", "heard nothing", "play chord");
  if (chord === "heard") return ok("You heard the chord.", ["play chord"]);
  return problem(logic ? "In Logic, check that the Bandmate tracks are armed and not muted." : "Check the volume, and which speakers this computer uses.", "play chord", "settings");
}

function connection({ phase, logic }: Facts & { logic: NonNullable<Facts["logic"]> }) {
  if (logic.connected) return ok(`Notes go to “${logic.port}”.`);
  if (phase === "idle") return todo("Start first.");
  return problem(`“${logic.port}” isn't there, so this computer plays instead. Open Audio MIDI Setup and turn on the IAC Driver.`, "settings");
}

function tempo({ logic }: { logic: NonNullable<Facts["logic"]> }) {
  if (logic.bpm !== null) return ok(`Logic's tempo arrives: ${logic.bpm}.`);
  if (!logic.clockPort) return problem("No “Bandmate Clock” bus found. Add it in Audio MIDI Setup, or Bandmate keeps its own tempo.", "settings");
  return todo("Press Play in Logic for a moment.");
}

function switches({ switches }: Facts) {
  const left = switches.filter((s) => !s.pressed);
  return left.length ? todo(`Press ${left.map((s) => s.name).join(", then ")}.`) : ok(switches.length === 1 ? "It works." : "Both work.");
}

function kazoo({ phase, kazoo }: Facts & { kazoo: NonNullable<Facts["kazoo"]> }) {
  if (kazoo.needsInternet && !kazoo.online) return problem("Kazoo needs the internet to hear you. In Settings, turn on “Recognize speech on this computer”, or play without Kazoo.", "settings");
  if (kazoo.error) return problem(kazoo.error);
  if (kazoo.heard) return ok(kazoo.needsInternet ? "Kazoo hears you, for as long as there is internet." : "Kazoo hears you.");
  return todo(phase === "idle" ? "Start first." : "Say “Kazoo, what can you do?”");
}

function offline({ offline: o }: Facts) {
  const install: Fix[] = o.canInstall ? ["install"] : [];
  if (o.state === "saving") return todo("Saving the app on this computer. Stay online for a moment.");
  if (o.state === "failed") return problem("The app isn't saved on this computer yet. Go online, then reload this page.");
  return ok(o.update ? "Ready. A newer version is waiting: it stays out of the way until you choose it before Start." : "Opens and plays with no internet.", install);
}

/** One line for each thing that applies to this setup, in the order to do them. */
export function soundcheck(f: Facts): Line[] {
  const { logic, kazoo: listening } = f;
  return [
    { id: "camera", label: "Camera and light", ...camera(f) },
    { id: "signs", label: "Your signs", ...signs(f) },
    ...(logic ? [{ id: "logic" as const, label: "Logic", ...connection({ ...f, logic }) }] : []),
    { id: "sound", label: "Sound", ...sound(f) },
    ...(logic?.followsClock ? [{ id: "tempo" as const, label: "Logic's tempo", ...tempo({ logic }) }] : []),
    ...(f.switches.length ? [{ id: "switches" as const, label: "Foot switch or pad", ...switches(f) }] : []),
    ...(listening ? [{ id: "kazoo" as const, label: "Kazoo", ...kazoo({ ...f, kazoo: listening }) }] : []),
    { id: "backup", label: "Backup", ...(f.backedUp ? ok("Your signs are saved to a file.") : todo("Your signs are only in this browser. Save them to a file.", "save signs")) },
    ...(f.offline.state === "off" ? [] : [{ id: "offline" as const, label: "No internet needed", ...offline(f) }]),
  ];
}

export const allOk = (lines: readonly Line[]) => lines.every((l) => l.state === "ok");

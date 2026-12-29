// What a control is: one setting or top-bar value, described once. The screen, the voice rules,
// the AI's tool, the saved-value checks and the answers all read these.
import type { ChordSigns, Hearing, Settings } from "../settings";

export type Value = boolean | number | string;

/** What a control may see and do. The app supplies it, so this folder never touches the browser. */
export interface ControlContext {
  readonly settings: Readonly<Settings>;
  readonly mode: "train" | "play";
  /** Logic is playing and its tempo is in charge. */
  readonly followingLogic: boolean;
  /** Whether Logic can be reached; "choose" when several connections could be it. */
  readonly logic: "found" | "choose" | "none" | "blocked" | "not started";
  /** The ways of hearing this browser has. */
  readonly hearing: readonly Hearing[];
  /** "Start camera + sound" was pressed. */
  readonly started: boolean;
  readonly dawConnected: boolean;
  readonly hasAiKey: boolean;
  /** What only the app knows: why this action can't be done now, or null. `earlier`: what comes before it in the request, which may change that. Choices when it could mean several things. */
  check(name: string, args: Record<string, unknown>, earlier: readonly { name: string; args: Record<string, unknown> }[]): string | readonly Choice[] | null;
  update(patch: Partial<Settings>): void;
  setChordSigns(how: ChordSigns): void;
  soundFrom(source: "computer" | "logic"): void;
  setHearing(hearing: Hearing): void;
}

/** One of the things a request could mean: what to call it, and the arguments that mean only that. */
export interface Choice {
  label: string;
  args: Record<string, unknown>;
}

/** Enough of the context to read a value. */
export type Reading = Pick<ControlContext, "settings">;

interface Base {
  id: string;
  /** Its exact name on screen. */
  label: string;
  /** What people call it, lower case. */
  says: string[];
  /** One sentence on what it does. */
  help: string;
  /** Shown under it on screen. */
  hint?: (s: Readonly<Settings>) => string;
  section: "top bar" | "everyday" | "your drums" | "set up once" | "fix a problem" | "exact numbers" | "sound, one by one";
  /** The saved settings it owns. */
  keys: readonly (keyof Settings)[];
  /** By voice, typing or AI: always, only in Train, or never. */
  voice: "always" | "train" | "never";
  /** Where to do it by hand. */
  where: string;
  /** "7th chords are on". */
  plural?: true;
  /** Setting the value it already has still does something. */
  repeats?: true;
  /** Added to the reply after a change. */
  note?: (value: Value) => string | undefined;
  /** Why it can't be set to this right now, or null. */
  ready?: (ctx: ControlContext, value: Value) => string | null;
  get: (ctx: Reading) => Value;
  set: (ctx: ControlContext, value: Value) => void;
  /** Its saved data pulled into range; that may be old or edited by hand. */
  clean?: (saved: Settings) => Partial<Settings>;
}

export interface OnOffControl extends Base {
  kind: "on/off";
  /** What people ask for instead when they want it off. */
  opposite?: string[];
}

export interface NumberControl extends Base {
  kind: "number";
  min: number;
  max: number;
  /** One step on screen. */
  step: number;
  default: number;
  /** Written right after the number: "%", " ms". */
  unit: string;
  /** How far "up" or "a bit more" goes. */
  nudge: number;
  /** Other words for more and less of it. */
  up?: string[];
  down?: string[];
  /** Those words mean this control even when it isn't named. */
  alone?: true;
  /** It can be halved and doubled. */
  scales?: true;
  /** Shown as a slider, if given; with a word at each end. */
  slider?: { low?: string; high?: string };
}

export interface Option {
  value: string;
  label: string;
  /** Other ways to say it, lower case. */
  says: string[];
}

export interface ChoiceControl extends Base {
  kind: "choice";
  options: readonly Option[];
  /** The options in words, when there are too many to list. */
  summary?: string;
  /** Any text is a value (names of ports). */
  open?: true;
  /** A whole value from part of one: "E" is E minor when the key is minor. */
  complete?: (words: string, current: string) => string | undefined;
  /** What moving it up or down by a number means, if anything. */
  shift?: (current: string, by: number) => string;
}

export type Control = OnOffControl | NumberControl | ChoiceControl;

/** Who asks. Only the screen may touch everything. */
export type Source = "voice" | "typed" | "ai" | "screen";

/** set: to `value`; nudge: `by` an amount, or `times` as much; reset: back to the default; get: only say what it is. */
export interface Command {
  do: "set" | "nudge" | "toggle" | "reset" | "get";
  control: string;
  value?: unknown;
  by?: number;
  times?: number;
}

export interface Change {
  control: string;
  old: Value;
  new: Value;
}

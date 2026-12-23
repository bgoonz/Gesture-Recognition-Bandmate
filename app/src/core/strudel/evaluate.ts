// Runs a line of Strudel (https://strudel.cc) without running any JavaScript: the code is parsed,
// and only the functions listed here can be called. So the AI can write real Strudel, but
// nothing it writes can reach the page. One Strudel cycle is one bar.
// Strudel only works out what to play and when; the app's own clock, MIDI and sounds play it.
import * as strudel from "@strudel/core";
import { mini } from "@strudel/mini";
import { parse, type Expression, type SpreadElement, type Super } from "acorn";

type Pattern = strudel.Pattern;
const { Pattern } = strudel;

const FUNCTIONS = ["s", "sound", "n", "stack", "cat", "slowcat", "fastcat", "seq", "sequence", "randcat", "arrange"];
const SIGNALS = ["silence", "sine", "cosine", "saw", "tri", "square", "rand", "perlin", "irand"];
const METHODS = [
  "s", "sound", "n", "bank", "stack", "gain", "velocity", "legato", "clip", "add", "sub", "range", "segment",
  "fast", "slow", "hurry", "rev", "palindrome", "iter", "iterBack", "ply", "early", "late", "off", "echo", "linger", "zoom", "ribbon", "swing", "swingBy", "press",
  "every", "firstOf", "lastOf", "when", "chunk", "superimpose", "layer", "brak", "inside", "outside", "within",
  "sometimes", "often", "rarely", "almostAlways", "almostNever", "always", "never", "sometimesBy", "degrade", "degradeBy",
  "euclid", "euclidRot", "euclidLegato", "struct", "mask", "restart",
];
/** Strudel functions that can be handed over by name: every(4, rev). */
const BY_NAME = ["rev", "brak", "palindrome", "degrade", "press"];

const library = strudel as unknown as Record<string, unknown>;
type Value = Pattern | number | ((x: Pattern) => Pattern);
type Scope = Record<string, Pattern>;
type Method = (...args: Value[]) => Pattern;

const MAX_CODE = 2000;
const MAX_REPEAT = 64;

function text(code: string): Pattern {
  for (const [, n] of code.matchAll(/[*!,(]\s*(\d+(?:\.\d+)?)/g)) if (Number(n) > MAX_REPEAT) throw new Error(`${n} repeats is too many`);
  return mini(code);
}

function run(node: Expression | SpreadElement | Super, scope: Scope): Value {
  switch (node.type) {
    case "Literal":
      if (typeof node.value === "string") return text(node.value);
      if (typeof node.value === "number") {
        if (node.value > MAX_REPEAT) throw new Error(`${node.value} is too big`);
        return node.value;
      }
      break;
    case "TemplateLiteral":
      if (!node.expressions.length) return text(node.quasis[0].value.cooked ?? "");
      break;
    case "UnaryExpression":
      if (node.operator === "-") return -(run(node.argument, scope) as number);
      break;
    case "ParenthesizedExpression":
      return run(node.expression, scope);
    case "Identifier":
      if (Object.hasOwn(scope, node.name)) return scope[node.name];
      if (SIGNALS.includes(node.name)) return library[node.name] as Pattern;
      if (BY_NAME.includes(node.name)) return (x) => call(x, node.name, []);
      throw new Error(`"${node.name}" isn't available`);
    case "ArrowFunctionExpression": {
      const [param] = node.params;
      const { body } = node;
      if (node.params.length !== 1 || param.type !== "Identifier" || body.type === "BlockStatement") break;
      return (x) => pattern(run(body, { ...scope, [param.name]: x }));
    }
    case "CallExpression": {
      const { callee } = node;
      const args = node.arguments.map((a) => run(a, scope));
      if (callee.type === "Identifier") {
        if (!FUNCTIONS.includes(callee.name)) throw new Error(`${callee.name}() isn't available`);
        return pattern((library[callee.name] as Method)(...args));
      }
      if (callee.type === "MemberExpression" && !callee.computed && callee.property.type === "Identifier") return call(pattern(run(callee.object, scope)), callee.property.name, args);
      break;
    }
  }
  throw new Error("only Strudel patterns can be used here, no other code");
}

function call(target: Pattern, name: string, args: Value[]): Pattern {
  if (!METHODS.includes(name)) throw new Error(`.${name}() isn't available`);
  return pattern((target as unknown as Record<string, Method>)[name](...args));
}

function pattern(v: unknown): Pattern {
  if (!(v instanceof Pattern)) throw new Error("that isn't a pattern");
  return v;
}

/** The pattern a line of Strudel describes. Throws with a reason the AI can act on. */
export function evaluate(code: string): Pattern {
  if (code.length > MAX_CODE) throw new Error("the code is too long");
  let body;
  try {
    body = parse(code.trim().replace(/^\$\s*:\s*/, "").replace(/;$/, ""), { ecmaVersion: 2022 }).body;
  } catch (e) {
    throw new Error(`the Strudel code doesn't parse: ${(e as Error).message}`);
  }
  if (body.length !== 1 || body[0].type !== "ExpressionStatement") throw new Error("give one Strudel expression");
  return pattern(run(body[0].expression, {}));
}

export interface StrudelEvent {
  /** Where it begins, in 16ths after the start of the asked-for 16th (0 up to, not including, 1). */
  offset: number;
  /** In 16ths. */
  length: number;
  velocity: number; // MIDI, 1 to 127
  sound?: string;
  n?: number;
}

/** What begins during 16th number `step` of bar `bar`, for a pattern whose bars are `steps` 16ths long. */
export function eventsAt(p: Pattern, bar: number, step: number, steps: number): StrudelEvent[] {
  const from = strudel.Fraction(bar * steps + step).div(steps); // exact, so no triplet falls between two 16ths
  const to = strudel.Fraction(bar * steps + step + 1).div(steps);
  return p.queryArc(from, to).flatMap((h) => {
    if (!h.whole || !h.hasOnset()) return [];
    const v = (typeof h.value === "object" && h.value ? h.value : {}) as Record<string, unknown>;
    const level = Number(v.gain ?? 1) * Number(v.velocity ?? 1);
    const hold = Number(v.clip ?? v.legato ?? 1);
    return [{
      offset: h.whole.begin.sub(from).valueOf() * steps,
      length: h.whole.end.sub(h.whole.begin).valueOf() * steps * (hold > 0 ? hold : 1),
      velocity: Math.max(1, Math.min(127, Math.round(100 * (Number.isFinite(level) ? level : 1)))),
      sound: typeof v.s === "string" ? v.s : undefined,
      n: v.n === undefined ? undefined : Number(v.n),
    }];
  });
}

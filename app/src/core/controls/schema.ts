// The arguments of an action, described once: the AI is shown this description, and what comes
// back is checked against it. It is the part of JSON Schema that the actions use.
import { orList } from "./wording";

interface Described {
  description?: string;
}
export type Arg = Described &
  (
    | { type: "integer" | "number"; minimum?: number; maximum?: number }
    | { type: "string"; enum?: readonly string[] }
    | { type: "boolean" }
    /** Any single value. */
    | { type: readonly ["boolean", "number", "string"] }
    | { type: "array"; items: Arg; minItems?: number; maxItems?: number }
    | ({ type: "object" } & Args)
  );

export interface Args {
  properties: Record<string, Arg>;
  required: readonly string[];
  /** At least this many of them must be given. */
  minProperties?: number;
  additionalProperties: false;
}

/** What is wrong with a value, or null. `name` is what it is for. */
function wrongValue(name: string, arg: Arg, value: unknown): string | null {
  switch (arg.type) {
    case "integer":
    case "number": {
      const { minimum: min = -Infinity, maximum: max = Infinity } = arg;
      if (typeof value === "number" && Number.isFinite(value) && value >= min && value <= max && (arg.type === "number" || Number.isInteger(value))) return null;
      return Number.isFinite(min) && Number.isFinite(max) ? `${name} goes from ${min} to ${max}` : `${name} is a number`;
    }
    case "string":
      if (arg.enum) return arg.enum.includes(value as string) ? null : `${name} is ${orList(arg.enum)}`;
      return typeof value === "string" && value.trim() ? null : `${name} is missing`;
    case "boolean":
      return typeof value === "boolean" ? null : `${name} is on or off`;
    case "array":
      if (!Array.isArray(value)) return `${name} is a list`;
      if (value.length < (arg.minItems ?? 0) || value.length > (arg.maxItems ?? Infinity)) return `give ${arg.minItems ?? 0} to ${arg.maxItems} ${name}`;
      return value.map((v) => wrongValue(name, arg.items, v)).find(Boolean) ?? null;
    case "object":
      return typeof value === "object" && value !== null && !Array.isArray(value) ? (missing(arg, value) ?? wrongArgs(arg, value)) : `${name} is not complete`;
    default:
      return ["boolean", "number", "string"].includes(typeof value) ? null : `${name} is missing`;
  }
}

/** What is not given but has to be, or null. */
export function missing({ properties, required, minProperties = 0 }: Args, given: object): string | null {
  const absent = required.filter((k) => !(k in given));
  if (absent.length) return `it doesn't say ${absent.join(" and ")}`;
  return Object.keys(given).length < minProperties ? `it doesn't say ${orList(Object.keys(properties))}` : null;
}

/** What is wrong with the arguments that were given, or null. */
export function wrongArgs({ properties }: Args, given: object): string | null {
  for (const [name, value] of Object.entries(given)) {
    const wrong = name in properties ? wrongValue(name, properties[name], value) : `there is no “${name}”`;
    if (wrong) return wrong;
  }
  return null;
}

// The parts of Strudel this app uses. The packages ship without types.
declare module "@strudel/core" {
  export interface Fraction {
    valueOf(): number;
    add(x: Fraction | number): Fraction;
    sub(x: Fraction | number): Fraction;
    div(x: Fraction | number): Fraction;
  }
  export function Fraction(x: number): Fraction;
  export interface Hap {
    whole?: { begin: Fraction; end: Fraction };
    value: unknown;
    hasOnset(): boolean;
  }
  export class Pattern {
    queryArc(begin: Fraction | number, end: Fraction | number): Hap[];
  }
  export const silence: Pattern;
}
declare module "@strudel/mini" {
  import type { Pattern } from "@strudel/core";
  export function mini(...code: string[]): Pattern;
}

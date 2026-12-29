// The desktop app's native side has its own clock. This works out how far it is from the page's,
// from questions like "what time is it there?": the answer was read somewhere between asking and
// hearing back, so the quickest answers say the most.

interface Reading {
  offset: number;
  roundTrip: number;
}

/** Enough to have a quick answer among them, few enough to follow the clocks after the computer slept. */
const KEEP = 8;

export class ClockSync {
  private readings: Reading[] = [];

  /** `there` was read between `asked` and `heard` on the page's clock. All in ms. */
  add(asked: number, there: number, heard: number) {
    const roundTrip = heard - asked;
    const offset = there - (asked + heard) / 2;
    const { best } = this;
    // Further off than the round trips can explain: one of the clocks stopped or jumped. Start over.
    if (best && Math.abs(offset - best.offset) > (roundTrip + best.roundTrip) / 2 + 1) this.readings = [];
    this.readings.push({ offset, roundTrip });
    if (this.readings.length > KEEP) this.readings.shift();
  }

  private get best(): Reading | undefined {
    return this.readings.reduce<Reading | undefined>((a, b) => (a && a.roundTrip <= b.roundTrip ? a : b), undefined);
  }

  toThere(here: number) {
    return here + (this.best?.offset ?? 0);
  }

  toHere(there: number) {
    return there - (this.best?.offset ?? 0);
  }
}

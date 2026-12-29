// Where the beat is and how fast it goes, as a probability for every tempo near the current one and
// every place in the beat. Each hit makes the combinations likelier in which it falls somewhere
// drummers play. This is the bar-pointer idea behind today's beat trackers (BeatNet and others),
// fed with hits we find ourselves instead of a neural network.

/** Tempos are this factor apart. */
const STEP = 1.008;
/** Tempos up to a fifth slower or faster are considered: never half or double, nor triplets taken for beats. */
const REACH = 25;
const TEMPOS = 2 * REACH + 1;
/** Places in a beat. */
const PLACES = 72;
/** Where drummers hit, as part of a beat, and how often: on it, halfway, 16ths, triplets. */
const PLAYED: readonly [number, number][] = [[0, 1], [0.5, 0.9], [0.25, 0.1], [0.75, 0.1], [1 / 3, 0.03], [2 / 3, 0.05]];
/** How far from there a hit falls, in ms. */
const SPREAD_MS = 20;
/** A hit anywhere at all: fills, flams, a dropped stick. */
const STRAY = 0.3;
/** How much the tempo wanders per beat (standard deviation, as a factor). */
const WANDER = 0.007;
/** The chance per beat that the drummer goes somewhere else altogether. */
const LEAP = 0.0002;

const wrap = (x: number) => x - Math.floor(x);
/** The shorter way round from a to b, in beats. */
export const apart = (a: number, b: number) => wrap(b - a + 0.5) - 0.5;

export class BeatBelief {
  /** For tempo i and place j: how likely, at i * PLACES + j. */
  private p = new Float64Array(TEMPOS * PLACES);
  private spare = new Float64Array(TEMPOS * PLACES);
  private readonly periods = new Float64Array(TEMPOS);
  /** The logarithm of how likely a hit is. */
  private readonly likely = new Float64Array(TEMPOS * PLACES);
  private at = 0;

  /** Start from what is known: the tempo, and the place in the beat (0 to 1) at time `at`. */
  start(bpm: number, place: number, at: number, { tempoSpread = 0.03, placeSpread = 0.06 } = {}) {
    this.at = at;
    this.center(60000 / bpm);
    for (let i = 0; i < TEMPOS; i++) {
      const a = Math.exp(-0.5 * (((i - REACH) * (STEP - 1)) / tempoSpread) ** 2);
      for (let j = 0; j < PLACES; j++) this.p[i * PLACES + j] = a * Math.exp(-0.5 * (apart(place, j / PLACES) / placeSpread) ** 2) + 1e-12;
    }
    this.normalize();
  }

  /** Consider the tempos around this one (ms per beat). */
  private center(period: number) {
    for (let i = 0; i < TEMPOS; i++) {
      this.periods[i] = period * STEP ** (REACH - i);
      const spread = Math.max(1 / PLACES, SPREAD_MS / this.periods[i]);
      for (let j = 0; j < PLACES; j++) {
        this.likely[i * PLACES + j] = Math.log(PLAYED.reduce((sum, [place, often]) => sum + often * Math.exp(-0.5 * (apart(place, j / PLACES) / spread) ** 2), STRAY));
      }
    }
  }

  /** `strength` 0 to 1: loud hits say more about where the beat is. */
  hit(at: number, strength = 1) {
    const elapsed = at - this.at;
    if (elapsed <= 0) return;
    this.at = at;
    this.move(elapsed);
    const weight = 0.35 + 0.65 * strength;
    for (let i = 0; i < this.p.length; i++) this.p[i] *= Math.exp(weight * this.likely[i]);
    this.normalize();
  }

  /** Time passes: every tempo moves on through the beat, and may have wandered. */
  private move(elapsed: number) {
    const { p, spare, periods } = this;
    for (let i = 0; i < TEMPOS; i++) {
      const shift = wrap(elapsed / periods[i]) * PLACES;
      const whole = Math.floor(shift);
      const part = shift - whole;
      for (let j = 0; j < PLACES; j++) {
        const from = (j - whole + PLACES) % PLACES;
        spare[i * PLACES + j] = p[i * PLACES + from] * (1 - part) + p[i * PLACES + ((from - 1 + PLACES) % PLACES)] * part;
      }
    }
    // In a long silence nothing more is lost after a few beats.
    const beats = Math.min(8, elapsed / periods[REACH]);
    const spread = Math.max(0.15, (WANDER * Math.sqrt(beats)) / (STEP - 1));
    const reach = Math.ceil(spread * 3);
    const kernel = Array.from({ length: 2 * reach + 1 }, (_, k) => Math.exp(-0.5 * ((k - reach) / spread) ** 2));
    const sum = kernel.reduce((a, b) => a + b, 0);
    p.fill((LEAP * beats) / p.length);
    for (let i = 0; i < TEMPOS; i++) {
      for (let k = -reach; k <= reach; k++) {
        const from = Math.max(0, Math.min(TEMPOS - 1, i + k)) * PLACES;
        const share = kernel[k + reach] / sum;
        for (let j = 0; j < PLACES; j++) p[i * PLACES + j] += spare[from + j] * share;
      }
    }
  }

  private normalize() {
    let sum = 0;
    for (let i = 0; i < this.p.length; i++) sum += this.p[i];
    for (let i = 0; i < this.p.length; i++) this.p[i] /= sum;
  }

  /** Follow the tempo when it has moved well away from the middle of what is considered. */
  private recenter(tempo: number) {
    const by = tempo - REACH;
    if (Math.abs(by) < 6) return;
    const was = this.p.slice();
    for (let i = 0; i < TEMPOS; i++) {
      const from = i + by;
      for (let j = 0; j < PLACES; j++) this.p[i * PLACES + j] = from >= 0 && from < TEMPOS ? was[from * PLACES + j] : 1e-12;
    }
    this.center(this.periods[tempo]);
    this.normalize();
  }

  /** The likeliest beat at the time of the last hit, and how sure that is (0 to 1). */
  best(): { bpm: number; place: number; sure: number } {
    const { p } = this;
    let top = 0;
    for (let i = 1; i < p.length; i++) if (p[i] > p[top]) top = i;
    const tempo = Math.floor(top / PLACES);
    const place = top % PLACES;
    let sure = 0;
    let periods = 0;
    let places = 0;
    for (let i = Math.max(0, tempo - 6); i <= Math.min(TEMPOS - 1, tempo + 6); i++) {
      for (let k = -6; k <= 6; k++) {
        const v = p[i * PLACES + ((place + k + PLACES) % PLACES)];
        sure += v;
        periods += v * this.periods[i];
        places += v * k;
      }
    }
    const found = { bpm: (60000 * sure) / periods, place: wrap((place + places / sure) / PLACES), sure };
    if (sure > 0.5) this.recenter(tempo);
    return found;
  }
}

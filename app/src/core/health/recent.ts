/** Numbers from the last `ms` milliseconds, for rates and percentiles. */
export class Recent {
  private items: { t: number; v: number }[] = [];

  constructor(readonly ms: number) {}

  add(v: number, t: number) {
    this.items.push({ t, v });
    // Trim now and then rather than on every number.
    if (this.items.length > 64 && this.items[0].t < t - 2 * this.ms) this.items = this.items.filter((x) => x.t > t - this.ms);
  }

  clear() {
    this.items = [];
  }

  values(now: number): number[] {
    return this.items.filter((x) => x.t > now - this.ms).map((x) => x.v);
  }

  count(now: number): number {
    return this.values(now).length;
  }

  max(now: number): number {
    return Math.max(0, ...this.values(now));
  }

  /** The value that a share `p` (0..1) of the numbers stays under; null when there are none. */
  percentile(p: number, now: number): number | null {
    const v = this.values(now).sort((a, b) => a - b);
    return v.length ? v[Math.min(v.length - 1, Math.floor(p * v.length))] : null;
  }
}

/**
 * Turns audio time (seconds) into performance.now() time. A message from the audio thread is never
 * early, only late, so the smallest gap seen lately is the true one.
 */
export class AudioTime {
  private gaps: number[] = [];

  /** A message sent at audio time `seconds` arrived at `now`. */
  arrived(seconds: number, now: number) {
    this.gaps.push(now - seconds * 1000);
    if (this.gaps.length > 200) this.gaps.shift();
  }

  toPage(seconds: number): number {
    return seconds * 1000 + Math.min(...this.gaps);
  }
}

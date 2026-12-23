// Runs on the browser's audio thread. Sends the guitar out in 40 ms blocks and plays the band
// back against the same sample clock, so the two can't drift apart.

const BLOCK = 1920;
const LEAD = 5; // the band's answer to block n is for block n + LEAD
const SLOTS = 64;
const RING = SLOTS * BLOCK;
const MS = sampleRate / 1000;
const SAFETY = 15 * MS;
const SETTLE_BLOCKS = 50;
const WATCH_BLOCKS = 125;
const MAX_SHIFT = 200 * MS;
const MAX_DEVICE_DELAY = 0.1; // browsers sometimes report nonsense

class BandPlayer extends AudioWorkletProcessor {
  constructor() {
    super();
    this.gains = [];
    this.monitor = 0;
    this.playing = false;
    this.peak = 0;
    this.quanta = 0;
    this.port.onmessage = ({ data }) => this[data.do](data);
  }

  stop() {
    this.playing = false;
  }

  // deviceDelay: how long sound takes to get in and out of the computer, in seconds.
  start({ instruments, deviceDelay }) {
    this.stems = Array.from({ length: instruments }, () => new Float32Array(RING));
    this.current = Array(instruments).fill(0);
    this.arrived = Array(SLOTS).fill(-1); // which block each part of the ring holds
    this.block = new Int16Array(BLOCK);
    this.filled = 0;
    this.sequence = 0;
    this.clock = 0;
    this.deviceDelay = Math.min(MAX_DEVICE_DELAY, deviceDelay) * sampleRate;
    this.shift = 40 * MS; // how much later than "with the guitar" the band plays
    this.slack = [];
    this.answers = 0;
    this.late = 0;
    this.lateLately = 0;
    this.playing = true;
  }

  mix({ gains, monitor }) {
    this.gains = gains;
    this.monitor = monitor;
  }

  answer({ sequence, parts }) {
    if (!this.playing) return;
    const block = sequence + LEAD;
    const at = (block * BLOCK) % RING;
    parts.forEach((part, i) => {
      for (let n = 0; n < BLOCK; n++) this.stems[i][at + n] = part[n] / 32768;
    });
    this.arrived[block % SLOTS] = block;
    const slack = block * BLOCK + this.shift - this.clock;
    this.answers++;
    if (this.answers <= SETTLE_BLOCKS) this.settle(slack);
    else this.watch(slack);
  }

  // The first two seconds show how fast answers come back. Play as early as that safely allows:
  // early enough to make up for the sound card, if there is room.
  settle(slack) {
    this.slack.push(slack);
    if (this.slack.length < SETTLE_BLOCKS) return;
    this.shift = this.bestShift();
    this.slack = [];
  }

  // Then check every five seconds, so that a hiccup never leaves the band behind for good.
  watch(slack) {
    if (slack < 0) {
      this.late++;
      this.lateLately++;
    }
    this.slack.push(slack);
    const struggling = this.lateLately >= 3;
    if (!struggling && this.slack.length < WATCH_BLOCKS) return;
    if (struggling) this.shift = Math.min(MAX_SHIFT, this.shift + 20 * MS);
    else if (this.shift - this.bestShift() > 40 * MS) this.shift = this.bestShift();
    this.slack = [];
    this.lateLately = 0;
  }

  bestShift() {
    const nearWorst = [...this.slack].sort((a, b) => a - b)[2];
    return Math.min(MAX_SHIFT, Math.max(-this.deviceDelay, this.shift + SAFETY - nearWorst));
  }

  process([input], [[left, right]]) {
    for (let n = 0; n < left.length; n++) {
      let guitar = 0;
      for (const channel of input) guitar += channel[n];
      this.peak = Math.max(this.peak, Math.abs(guitar));
      const sound = guitar * this.monitor + (this.playing ? this.step(guitar) : 0);
      left[n] = right[n] = Math.max(-1, Math.min(1, sound));
    }
    if (++this.quanta % 19 === 0) this.report();
    return true;
  }

  // One sample: keep the guitar's, return the band's.
  step(guitar) {
    this.block[this.filled++] = Math.max(-1, Math.min(1, guitar)) * 32767;
    if (this.filled === BLOCK) {
      this.port.postMessage({ sequence: this.sequence++, pcm: this.block }, [this.block.buffer]);
      this.block = new Int16Array(BLOCK);
      this.filled = 0;
    }
    const at = Math.floor(this.clock++ - this.shift);
    const block = Math.floor(at / BLOCK);
    const here = at >= 0 && this.arrived[block % SLOTS] === block;
    let sound = 0;
    for (let i = 0; i < this.stems.length; i++) {
      // A missing block fades out instead of clicking.
      this.current[i] = here ? this.stems[i][at % RING] * (this.gains[i] ?? 1) : this.current[i] * 0.995;
      sound += this.current[i];
    }
    return sound;
  }

  report() {
    const settled = this.playing && this.answers > SETTLE_BLOCKS;
    this.port.postMessage({
      peak: this.peak,
      late: this.late ?? 0,
      answers: this.answers ?? 0,
      behind: settled ? (this.shift + this.deviceDelay) / sampleRate : null,
    });
    this.peak = 0;
  }
}

registerProcessor("band-player", BandPlayer);

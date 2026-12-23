// Run from services/jam-partner:  node --test live/tests/
import assert from "node:assert/strict";
import { test } from "node:test";

const BLOCK = 1920;
const QUANTUM = 128;
const MS = 48;

globalThis.sampleRate = 48000;
globalThis.AudioWorkletProcessor = class {
  port = { postMessage: (message) => this.sent(message) };
};
let BandPlayer;
globalThis.registerProcessor = (_, processor) => (BandPlayer = processor);
await import("../static/band-player.js");

// Plays for some seconds. Each block's answer comes back after roundTrip(block) ms.
function play(seconds, roundTrip, deviceDelay = 0.05) {
  const player = new BandPlayer();
  const coming = [];
  const heard = [];
  let now = 0;
  let behind = null;
  player.sent = (message) => {
    if (message.pcm) coming.push({ sequence: message.sequence, due: now + roundTrip(message.sequence) * MS });
    else behind = message.behind;
  };
  player.start({ instruments: 1, deviceDelay });
  player.mix({ gains: [1], monitor: 0 });
  for (; now < seconds * sampleRate; now += QUANTUM) {
    for (const answer of coming.filter(({ due }) => due <= now)) {
      coming.splice(coming.indexOf(answer), 1);
      player.answer({ sequence: answer.sequence, parts: [new Int16Array(BLOCK).fill(8192)] });
    }
    const left = new Float32Array(QUANTUM);
    player.process([[new Float32Array(QUANTUM)]], [[left, new Float32Array(QUANTUM)]]);
    heard.push(left[0]);
  }
  return { behind: behind * 1000, late: player.late, heard };
}

test("on a good connection the band is not behind", () => {
  const { behind, late, heard } = play(10, () => 40);
  assert.ok(behind <= 1, `${behind} ms`);
  assert.equal(late, 0);
  assert.ok(heard.slice(-1000).every((sample) => sample > 0.2));
});

test("a long stall at the start does not leave the band behind", () => {
  const { behind, heard } = play(20, (block) => (block < 40 ? 4000 - block * 40 : 40));
  assert.ok(behind <= 1, `${behind} ms`);
  assert.ok(heard.slice(-1000).every((sample) => sample > 0.2));
});

test("a slow connection moves the band later, but never far", () => {
  const slow = play(20, () => 220);
  assert.ok(slow.behind > 50 && slow.behind < 150, `${slow.behind} ms`);
  assert.ok(slow.heard.slice(-1000).every((sample) => sample > 0.2));
  assert.ok(play(20, () => 3000).behind <= 300);
});

test("a wrong device delay from the browser is not believed", () => {
  assert.ok(play(10, () => 40, 4).behind <= 300);
});

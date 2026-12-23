// The browser synth's effects, as light as they can be: they run the whole time music plays.

/** An effect with its own input, mixed with the untouched sound. */
export interface Effect {
  input: GainNode;
  output: GainNode;
  /** How much of the effect is heard: 0 (none) to 1 (nothing else). */
  setWet(wet: number, seconds?: number): void;
}

/** Move a setting there within about `seconds`, without a click. */
export const glide = (param: AudioParam, to: number, seconds: number, ctx: BaseAudioContext) => {
  param.cancelScheduledValues(ctx.currentTime);
  param.setTargetAtTime(to, ctx.currentTime, seconds / 3);
};

function mixed(ctx: AudioContext, wet: number, first: AudioNode, last: AudioNode = first): Effect {
  const input = new GainNode(ctx);
  const output = new GainNode(ctx);
  // Equal power, so turning an effect up doesn't change the loudness.
  const levels = (w: number) => [Math.cos((w * Math.PI) / 2), Math.sin((w * Math.PI) / 2)];
  const [dry, effect] = levels(wet).map((gain) => new GainNode(ctx, { gain }));
  input.connect(dry).connect(output);
  input.connect(first);
  last.connect(effect).connect(output);
  return {
    input,
    output,
    setWet: (w, seconds = 0.2) => levels(w).forEach((level, i) => glide([dry, effect][i].gain, level, seconds, ctx)),
  };
}

/** A room, from noise that dies away over `seconds`. */
export function reverb(ctx: AudioContext, seconds: number, wet: number): Effect {
  const room = new AudioBuffer({ length: Math.round(seconds * ctx.sampleRate), numberOfChannels: 2, sampleRate: ctx.sampleRate });
  for (let ch = 0; ch < 2; ch++) {
    const samples = room.getChannelData(ch);
    for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * Math.exp((-6.9 * i) / samples.length);
  }
  const predelay = new DelayNode(ctx, { delayTime: 0.03 });
  const space = new ConvolverNode(ctx, { buffer: room });
  predelay.connect(space);
  return mixed(ctx, wet, predelay, space);
}

export function echo(ctx: AudioContext, seconds: number, feedback: number, wet: number): Effect {
  const delay = new DelayNode(ctx, { delayTime: seconds });
  delay.connect(new GainNode(ctx, { gain: feedback })).connect(delay);
  return mixed(ctx, wet, delay);
}

/** Two copies drifting against each other, left and right. `rate` is how fast (Hz). */
export function chorus(ctx: AudioContext, rate: number, wet: number): Effect & { rate: AudioParam } {
  const drift = new OscillatorNode(ctx, { frequency: rate });
  const split = new GainNode(ctx);
  const sides = new ChannelMergerNode(ctx, { numberOfInputs: 2 });
  [1, -1].forEach((direction, side) => {
    const delay = new DelayNode(ctx, { delayTime: 0.004 });
    drift.connect(new GainNode(ctx, { gain: direction * 0.0024 })).connect(delay.delayTime);
    split.connect(delay).connect(sides, 0, side);
  });
  drift.start();
  return { ...mixed(ctx, wet, split, sides), rate: drift.frequency };
}

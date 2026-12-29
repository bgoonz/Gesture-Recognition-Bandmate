// Runs on the audio thread: passes on what the microphone hears, a tenth of a second at a time.
declare const sampleRate: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void;

const PIECE = Math.round(sampleRate / 10);

class MicTap extends AudioWorkletProcessor {
  private piece = new Float32Array(PIECE);
  private filled = 0;

  process([[channel]]: Float32Array[][]) {
    for (const x of channel ?? []) {
      this.piece[this.filled++] = x;
      if (this.filled < PIECE) continue;
      this.port.postMessage(this.piece, [this.piece.buffer]);
      this.piece = new Float32Array(PIECE); // the old one is empty once it is handed over
      this.filled = 0;
    }
    return true;
  }
}
registerProcessor("mic-tap", MicTap);

export {};

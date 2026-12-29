// The commands of the desktop app's native side (desktop/src-tauri/src/midi.rs).
import { Channel, invoke } from "@tauri-apps/api/core";

export interface NativePort {
  id: string;
  name: string;
}
export interface NativePorts {
  inputs: NativePort[];
  outputs: NativePort[];
}
export interface NativeMessage {
  bytes: number[];
  /** On the native clock; null: right away. */
  at: number | null;
}
export type NativeEvent = ({ type: "ports" } & NativePorts) | { type: "message"; port: string; bytes: number[]; at: number } | { type: "silenced" };

export interface MidiBridge {
  connect(onEvent: (e: NativeEvent) => void): Promise<NativePorts>;
  /** Pass on what comes in at these ports, and at no others. */
  listen(ports: string[]): Promise<void>;
  play(port: string, messages: NativeMessage[]): Promise<void>;
  /** Tells the native side the page is still there; returns the time on its clock. */
  alive(): Promise<number>;
}

export const midiBridge: MidiBridge = {
  connect: (onEvent) => invoke("midi_connect", { events: new Channel(onEvent) }),
  listen: (ports) => invoke("midi_listen", { ports }),
  play: (port, messages) => invoke("midi_play", { port, messages }),
  alive: () => invoke("midi_alive"),
};

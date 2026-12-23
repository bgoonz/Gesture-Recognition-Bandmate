// Gives the control list (core/controls) this app to work on.
import { run, type Outcome } from "../core/controls/gate";
import type { Command, ControlContext, Source, Value } from "../core/controls/types";
import { logicPort } from "../core/midi/soundSource";
import { localSpeechSupported } from "../services/speech";
import { useAppStore } from "../state/store";
import type { Bandmate } from "./Bandmate";

function contextFor(app: Bandmate): ControlContext {
  return {
    get settings() {
      return app.settings;
    },
    get mode() {
      return useAppStore.getState().mode;
    },
    get followingLogic() {
      return app.clock.following;
    },
    get logic() {
      if (!app.midi.access) return useAppStore.getState().phase === "running" ? "blocked" : "not started";
      return logicPort(app.connectedOutputs(), app.settings.midiOut).kind;
    },
    get localSpeechSupported() {
      return localSpeechSupported();
    },
    update: (patch) => app.updateSettings(patch),
    setChordSigns: (how) => app.setChordSigns(how),
    soundFrom: (source) => (source === "logic" ? void app.soundFromLogic() : app.soundFromComputer()),
    setLocalSpeech: (on) => void app.setLocalSpeech(on),
  };
}

export class Controls {
  readonly context: ControlContext;

  constructor(app: Bandmate) {
    this.context = contextFor(app);
  }

  /** Every change to a control goes through here: all of the commands, or none. */
  run(commands: readonly Command[], source: Source): Outcome {
    return run(commands, source, this.context);
  }

  /** From a button, field or menu on screen. */
  set(control: string, value: Value) {
    this.run([{ do: "set", control, value }], "screen");
  }
}

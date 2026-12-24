// Gives the control list (core/controls) this app to work on.
import { control } from "../core/controls/catalogue";
import { run, type Outcome } from "../core/controls/gate";
import { touch, type Touched } from "../core/controls/touched";
import type { Command, ControlContext, Source, Value } from "../core/controls/types";
import { logicPort } from "../core/midi/soundSource";
import { localSpeechSupported } from "../services/speech";
import { useAppStore } from "../state/store";
import type { Bandmate } from "./Bandmate";
import { toolProblem } from "./aiTools";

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
    get started() {
      return useAppStore.getState().phase !== "idle";
    },
    get dawConnected() {
      return app.dawConnected;
    },
    get hasAiKey() {
      return useAppStore.getState().hasAiKey;
    },
    check: (name, args, earlier) => toolProblem(app, name, args, earlier),
    update: (patch) => app.updateSettings(patch),
    setChordSigns: (how) => app.setChordSigns(how),
    soundFrom: (source) => (source === "logic" ? void app.soundFromLogic() : app.soundFromComputer()),
    setLocalSpeech: (on) => void app.setLocalSpeech(on),
  };
}

export class Controls {
  readonly context: ControlContext;
  /** The control that was changed last. */
  touched: Touched | null = null;

  constructor(app: Bandmate) {
    this.context = contextFor(app);
  }

  /** Every change to a control goes through here: all of the commands, or none. */
  run(commands: readonly Command[], source: Source): Outcome {
    const outcome = run(commands, source, this.context);
    this.touched = touch(this.touched, commands, source, outcome, performance.now(), (id) => control(id).get(this.context));
    return outcome;
  }

  /** From a button, field or menu on screen. */
  set(id: string, value: Value) {
    this.run([{ do: "set", control: id, value }], "screen");
  }
}

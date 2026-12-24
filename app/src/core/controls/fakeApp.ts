// For tests: an app with nothing but its settings.
import { DEFAULT_SETTINGS, type Settings } from "../settings";
import { sanitizeSettings } from "./sanitize";
import type { ControlContext } from "./types";

export interface FakeApp extends ControlContext {
  settings: Settings;
  /** What it was told to do besides changing a setting. */
  did: string[];
}

export function fakeApp(settings: Partial<Settings> = {}, rest: Partial<Omit<ControlContext, "settings">> = {}): FakeApp {
  const app: FakeApp = {
    settings: { ...DEFAULT_SETTINGS, ...settings },
    did: [],
    mode: "train",
    followingLogic: false,
    logic: "found",
    localSpeechSupported: true,
    started: true,
    dawConnected: true,
    hasAiKey: true,
    check: () => null,
    update: (patch) => {
      app.settings = sanitizeSettings({ ...app.settings, ...patch });
    },
    setChordSigns: (chordSigns) => {
      app.did.push(`chord signs: ${chordSigns}`);
      app.update({ chordSigns });
    },
    soundFrom: (source) => {
      app.did.push(`sound: ${source}`);
      app.update(source === "logic" ? { midiOut: "Logic", clockIn: "auto", mute: true } : { midiOut: "", mute: false });
    },
    setLocalSpeech: (localSpeech) => app.update({ localSpeech }),
    ...rest,
  };
  return app;
}

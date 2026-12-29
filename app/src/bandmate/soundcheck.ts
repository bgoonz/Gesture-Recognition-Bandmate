// Gathers what Soundcheck needs to know while its screen is open (core/soundcheck decides what
// it means). Signs shown while it is open are ticked off and play nothing.
import { soundcheck, type Facts } from "../core/soundcheck/soundcheck";
import type { SwitchRole } from "../core/midi/switches";
import { REST_ID, sampleCount } from "../core/signs/types";
import { brightness } from "../services/light";
import { kvGet, kvSet } from "../services/storage";
import { useAppStore } from "../state/store";
import type { Vocabulary } from "../core/vocab/vocabulary";
import type { Bandmate } from "./Bandmate";

/** Which signs were in the last file saved of each sign set. */
const BACKUPS_KEY = "bandmate.backups.v1";
const LOOK_MS = 500;
const CHORD_MS = 2500;

/** What the signs of a set amount to, in a few characters. */
export function fingerprint(v: Vocabulary): string {
  let hash = 5381;
  const text = JSON.stringify(v.signs);
  for (let i = 0; i < text.length; i++) hash = (Math.imul(hash, 33) ^ text.charCodeAt(i)) >>> 0;
  return `${text.length}-${hash.toString(36)}`;
}

const fresh = () => ({ shown: new Set<string>(), pressed: new Set<SwitchRole>(), chord: "not played" as Facts["chord"], heardVoice: false, logicBpm: null as number | null });

export class Soundcheck {
  private seen = fresh();
  private timer: ReturnType<typeof setInterval> | undefined;
  private unsubscribe: (() => void) | null = null;
  private light: number | null = null;
  private backups: Record<string, string> = {};
  private print: { of: Vocabulary; value: string } | null = null;

  constructor(private readonly app: Bandmate) {}

  async load() {
    this.backups = (await kvGet<Record<string, string>>(BACKUPS_KEY).catch(() => undefined)) ?? {};
  }

  get isOpen() {
    return this.timer !== undefined;
  }

  open() {
    if (this.isOpen) return;
    this.app.cancelRecording();
    this.app.training.closeCheck();
    this.seen = fresh();
    this.light = null;
    this.timer = setInterval(() => this.look(), LOOK_MS);
    this.unsubscribe = useAppStore.subscribe((now, was) => now.soundcheck === was.soundcheck && this.update());
    this.look();
  }

  close() {
    if (!this.isOpen) return;
    clearInterval(this.timer);
    this.timer = undefined;
    this.unsubscribe?.();
    useAppStore.setState({ soundcheck: null });
  }

  private look() {
    this.light = this.app.brightness(brightness);
    this.update();
  }

  private update() {
    if (!this.isOpen) return;
    const facts = this.facts();
    const next = { lines: soundcheck(facts), signs: facts.signs };
    if (JSON.stringify(next) !== JSON.stringify(useAppStore.getState().soundcheck)) useAppStore.setState({ soundcheck: next });
  }

  private facts(): Facts {
    const { app, seen } = this;
    const { settings } = app;
    const { phase, problems, midi, voice, voiceText, offline } = useAppStore.getState();
    if (midi.following) seen.logicBpm = Math.round(app.clock.bpm);
    const { panic, talk } = settings.switches;
    const unseen = problems.find((p) => p.id === "camera" || p.id === "tracking");
    return {
      phase,
      cameraAlert: unseen ? `${unseen.text}${/[.!?]$/.test(unseen.text) ? "" : "."} ${unseen.fix}`.trim() : null,
      brightness: phase === "running" ? this.light : null,
      signs: app.signs.filter((s) => s.id !== REST_ID && sampleCount(s) > 0).map((s) => ({ name: s.name, shown: seen.shown.has(s.id) })),
      restRecorded: sampleCount(app.restSign()) > 0,
      chord: seen.chord,
      logic: settings.midiOut ? { port: settings.midiOut, connected: midi.connected, clockPort: midi.clockName, followsClock: settings.clockIn !== "", bpm: seen.logicBpm } : null,
      switches: [...(panic ? [{ name: "the one that stops everything", pressed: seen.pressed.has("panic") }] : []), ...(talk ? [{ name: "the one for talking to Kazoo", pressed: seen.pressed.has("talk") }] : [])],
      kazoo: settings.kazoo && settings.micAsked ? { heard: seen.heardVoice, error: voice === "error" ? voiceText : null, needsInternet: settings.hearing === "browser", online: navigator.onLine } : null,
      backedUp: this.backups[app.vocabulary.id] === this.printOf(app.vocabulary),
      offline,
    };
  }

  /** Reading through every sample takes a moment, so only when the signs changed. */
  private printOf(v: Vocabulary): string {
    if (this.print?.of !== v) this.print = { of: v, value: fingerprint(v) };
    return this.print.value;
  }

  // ----- what happens meanwhile -----

  signShown(id: string) {
    this.seen.shown.add(id);
    this.update();
  }

  pressed(role: SwitchRole) {
    this.seen.pressed.add(role);
    this.update();
  }

  voiceHeard() {
    this.seen.heardVoice = true;
    this.update();
  }

  /** The signs of this set are in a file now. */
  savedToFile(v: Vocabulary) {
    this.backups = { ...this.backups, [v.id]: fingerprint(v) };
    void kvSet(BACKUPS_KEY, this.backups).catch(() => {});
    this.update();
  }

  /** The key's first chord, for a moment. If music is playing, that is the test. */
  playChord() {
    const { app } = this;
    this.seen.chord = "played";
    this.update();
    if (app.playing()) return;
    app.timed("none", () => app.runIntent({ type: "SET_CHORD", degree: 0 }, "Soundcheck"));
    const { chord } = app.engine;
    app.scheduler.after(CHORD_MS, () => app.engine.chord === chord && app.timed("none", () => app.runIntent({ type: "CHORD_OFF" }, "Soundcheck")));
  }

  heard(yes: boolean) {
    this.seen.chord = yes ? "heard" : "not heard";
    this.update();
  }
}

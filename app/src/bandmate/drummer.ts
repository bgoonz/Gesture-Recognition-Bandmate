// Listening to the drummer: taught hits and MIDI pads that do things, and the app's tempo
// following along. Off unless the player turns it on.
import { CHECK_MS, CHECK_TAPS, measureEcho, unclear, UNKNOWN_ECHO, type Echo } from "../core/drummer/echo";
import { quietestHit, type Hit } from "../core/drummer/hitDetector";
import { withoutProblem, withProblem } from "../core/health/problems";
import { TempoFollower } from "../core/drummer/tempoFollower";
import { EXAMPLES_WANTED, HitTriggers, mixUps, PLAYING_WANTED, withoutOddOnes, type HitLibrary, type HitTrigger, type Pad } from "../core/drummer/triggers";
import { isSwitch } from "../core/midi/switches";
import { PULSES } from "../core/music/meter";
import { newId } from "../core/signs/types";
import { describeMicError, DrumListener } from "../services/drumListener";
import { kvGet, kvSet, loadJson, saveJson } from "../services/storage";
import { useLiveStore } from "../state/live";
import { useAppStore, type DrummerState } from "../state/store";
import type { Bandmate } from "./Bandmate";

const HITS_KEY = "bandmate.hits.v1";
const ECHO_KEY = "bandmate.echo.v1";
/** What the sound check plays: kick, snare, hi-hat, snare (General MIDI, channel 10). */
const TAP_NOTES = [36, 38, 42, 38];
const TAP_VELOCITY = 100;
/** How long the listener settles before the sound check. */
const SETTLE_MS = 500;
/** Recording what normal playing sounds like. */
const PLAYING_MS = 15000;
/** A hit this much quieter than the loudest lately says nothing about the beat (dB). */
const QUIET_DB = 25;

export class Drummer {
  readonly follower: TempoFollower;
  private readonly triggers = new HitTriggers();
  private readonly listener = new DrumListener({ onHit: (hit, at) => this.onHit(hit, at), onLevel: (hitLevel) => useLiveStore.setState({ hitLevel }), onLost: () => this.fail("The microphone was unplugged. Plug it in, then turn this on again.") });
  private echo: Echo = UNKNOWN_ECHO;
  private starting = false;
  /** Listening failed: don't keep asking until the player changes something. */
  private failed = false;
  private loudest = -60;
  private teachTimer: ReturnType<typeof setTimeout> | undefined;
  private pads: MIDIInput[] = [];

  constructor(private readonly app: Bandmate) {
    this.follower = new TempoFollower({
      clock: app.internalClock,
      playing: () => !!(app.player.list().length || app.player.parts().length || app.player.pendingChanges().length || app.progression.current || app.progression.pending),
      pulse: () => {
        const pulses = PULSES[app.settings.meter];
        const gap = pulses[1] - pulses[0];
        return pulses.every((p, i) => p === i * gap) && pulses.length * gap === app.bars.beatsPerBar ? gap : null;
      },
      onTempo: (bpm) => app.tempoFollowed(bpm),
    });
  }

  private get state(): DrummerState {
    return useAppStore.getState().drummer;
  }
  private set(patch: Partial<DrummerState>) {
    const drummer = { ...this.state, ...patch };
    const { problems } = useAppStore.getState();
    const deaf = drummer.listening === "error";
    useAppStore.setState({ drummer, problems: deaf ? withProblem(problems, { id: "drums", level: "later", text: "Your drums aren't heard", fix: drummer.message }) : withoutProblem(problems, "drums") });
  }

  async load() {
    const library = await kvGet<HitLibrary>(HITS_KEY).catch(() => undefined);
    if (library) this.setLibrary(library, false);
  }

  dispose() {
    clearTimeout(this.teachTimer);
    this.listener.stop();
    this.pads.forEach((p) => p.removeEventListener("midimessage", this.onPad));
  }

  // ================= listening =================

  /** Open or close the microphone, as the settings (and teaching) ask. `changed`: by the player, so a failure may be tried again. */
  sync(changed = false) {
    const { hitTriggers, followTempo, hitSensitivity } = this.app.settings;
    if (changed) this.failed = false;
    this.listenToPads();
    this.listener.setMinLevel(quietestHit(hitSensitivity));
    const { teaching, library } = this.state;
    const sounds = teaching ? teaching.what !== "pad" : hitTriggers && library.triggers.some((t) => t.sounds.length); // pads need no microphone
    const want = this.app.running && (followTempo || sounds);
    if (!want) {
      this.starting = false;
      if (this.listener.on || this.state.listening !== "off") {
        this.listener.stop();
        if (!this.failed) this.set({ listening: "off", message: "" });
      }
    } else if (!this.listener.on && !this.starting && !this.failed) void this.open();
  }

  private async open() {
    this.starting = true;
    this.set({ listening: "starting", message: "" });
    try {
      if (!(await this.listener.start(this.app.synth.stream()))) return;
    } catch (e) {
      this.fail(describeMicError(e));
      return;
    } finally {
      this.starting = false;
    }
    this.listener.setMinLevel(quietestHit(this.app.settings.hitSensitivity));
    this.echo = loadJson<Echo>(ECHO_KEY) ?? UNKNOWN_ECHO;
    this.listener.setEcho(this.echo);
    this.set({ listening: "on" });
    if (!this.app.playing()) await this.soundCheck(); // never drum over a song
  }

  private fail(message: string) {
    this.failed = true;
    this.listener.stop();
    this.set({ listening: "error", message, teaching: null });
  }

  /** Play a few drum taps and find out how much of them the microphone hears, and how late. */
  async soundCheck(again = true): Promise<void> {
    if (!this.listener.on || this.state.listening === "checking") return;
    this.set({ listening: "checking", message: "" });
    const first = performance.now() + SETTLE_MS;
    const taps = CHECK_TAPS.map((t) => first + t);
    const { nudge } = this.app.settings;
    taps.forEach((at, i) => {
      this.app.out.send([0x99, TAP_NOTES[i % 4], TAP_VELOCITY], at);
      this.app.out.send([0x89, TAP_NOTES[i % 4], 0], at + 60);
    });
    const levels = await this.listener.capture(SETTLE_MS + CHECK_MS);
    if (!this.listener.on) return;
    this.echo = measureEcho(levels, taps.map((t) => t + nudge)); // when they were really sent
    if (unclear(this.echo) && again) {
      this.set({ listening: "on" });
      return this.soundCheck(false);
    }
    saveJson(ECHO_KEY, this.echo);
    this.listener.setEcho(this.echo);
    const { roundTripMs, floor } = this.echo;
    const message =
      unclear(this.echo) ? "The sound check wasn't clear, so soft hits may be missed. Try it again while nobody plays."
      : roundTripMs === null ? "The microphone doesn't hear Bandmate's own sound: all set."
      : Math.max(...floor) > 0 ? "The microphone hears Logic, so only hits that are louder than Logic count. Headphones work better."
      : "The microphone hears Bandmate's own sound, and leaves it out. Headphones work even better.";
    this.set({ listening: "on", message });
  }

  // ================= hits =================

  private onHit(hit: Hit, at: number) {
    const { teaching, listening } = this.state;
    if (listening !== "on") return; // the sound check
    if (teaching) return this.learn(hit);
    const { hitTriggers } = this.app.settings;
    const late = this.app.settings.nudge + (this.echo.roundTripMs ?? this.app.soundLatencyMs + this.listener.latencyMs);
    const trigger = hitTriggers ? this.triggers.match(hit) : null;
    if (trigger && this.goOff(trigger, at)) return;
    this.loudest = Math.max(hit.level, this.loudest - 0.2);
    this.beat(at - late, 1 - (this.loudest - hit.level) / QUIET_DB);
  }

  /** The hit did what it was taught to, so it says nothing about the beat. */
  private goOff(trigger: HitTrigger, at: number): boolean {
    if (this.app.talkingToKazoo || !this.triggers.fires(trigger, at)) return false;
    this.set({ heard: { id: trigger.id, count: (this.state.heard?.count ?? 0) + 1 } });
    this.app.runHit(trigger);
    return true;
  }

  private beat(at: number, strength: number) {
    if (!this.app.settings.followTempo || this.app.clock.following || this.app.talkingToKazoo) return;
    this.follower.hit(at, Math.max(0, Math.min(1, strength)));
  }

  /** From the scheduler, about every 10 ms. */
  tick() {
    const { settings, clock } = this.app;
    const now = performance.now();
    if (settings.followTempo && !clock.following) this.follower.tick(now);
    const follow = !settings.followTempo || clock.following ? null : this.follower.state(now);
    if (follow !== this.state.follow) this.set({ follow });
  }

  // ================= MIDI pads =================

  /** Listen to every connected input, except the clock and what the app itself sends out. */
  listenToPads() {
    const { midi, settings } = this.app;
    const wanted = settings.hitTriggers || settings.followTempo || this.state.teaching;
    const inputs = wanted && midi.access ? [...midi.access.inputs.values()].filter((p) => p.state === "connected" && p.name !== settings.midiOut && p !== midi.input(settings.clockIn)) : [];
    this.pads.filter((p) => !inputs.includes(p)).forEach((p) => p.removeEventListener("midimessage", this.onPad));
    inputs.filter((p) => !this.pads.includes(p)).forEach((p) => p.addEventListener("midimessage", this.onPad));
    this.pads = inputs;
  }

  private readonly onPad = (e: Event) => {
    const { data, timeStamp, currentTarget } = e as MIDIMessageEvent;
    if (!data || (data[0] & 0xf0) !== 0x90 || !data[2]) return;
    const port = (currentTarget as MIDIInput).name ?? "";
    // A foot switch is neither a hit nor a beat.
    if (useAppStore.getState().learningSwitch || isSwitch(this.app.settings.switches, port, data)) return;
    const pad: Pad = { port, channel: data[0] & 0x0f, note: data[1] };
    const { teaching } = this.state;
    if (teaching) {
      if (teaching.what === "pad") {
        this.update(teaching.id, { pad });
        this.stopTeaching();
      }
      return;
    }
    const trigger = this.app.settings.hitTriggers ? this.triggers.matchPad(pad) : null;
    if (trigger && this.goOff(trigger, timeStamp)) return;
    // Only a kit that has a taught pad is a drum kit; a keyboard says nothing about the beat.
    if (this.state.library.triggers.some((t) => t.pad?.port === pad.port)) this.beat(timeStamp - this.app.settings.nudge - this.app.soundLatencyMs, data[2] / 127);
  };

  // ================= teaching =================

  private setLibrary(library: HitLibrary, save = true) {
    this.triggers.set(library);
    this.set({ library });
    if (save) void kvSet(HITS_KEY, library).catch((e) => this.app.setStatus(`Could not save the hits: ${(e as Error).message}`, true));
  }

  add() {
    const { library } = this.state;
    const trigger: HitTrigger = { id: newId("hit"), name: `Hit ${library.triggers.length + 1}`, intent: { type: "NEXT_SECTION" }, times: 1, sounds: [], pad: null };
    this.setLibrary({ ...library, triggers: [...library.triggers, trigger] });
  }

  update(id: string, patch: Partial<Omit<HitTrigger, "id">>) {
    const { library } = this.state;
    this.setLibrary({ ...library, triggers: library.triggers.map((t) => (t.id === id ? { ...t, ...patch } : t)) });
  }

  remove(id: string) {
    if (this.state.teaching?.id === id) this.stopTeaching();
    const { library } = this.state;
    this.setLibrary({ ...library, triggers: library.triggers.filter((t) => t.id !== id) });
    this.sync();
  }

  /** Learn a hit's sound, which pad it is, or what normal playing sounds like. */
  teach(what: "sound" | "pad" | "playing", id = "") {
    if (!this.app.running) return this.app.setStatus("Press “Start camera + sound” first, then teach the hit.", true);
    clearTimeout(this.teachTimer);
    this.set({ teaching: { what, id, sounds: [] }, message: "" });
    this.sync(true);
    if (what === "playing") this.teachTimer = setTimeout(() => this.finishPlaying(), PLAYING_MS);
  }

  stopTeaching() {
    clearTimeout(this.teachTimer);
    this.set({ teaching: null });
    this.sync();
  }

  private learn({ level, profile }: Hit) {
    const { teaching } = this.state;
    if (!teaching || teaching.what === "pad") return;
    const sounds = [...teaching.sounds, { level, profile }];
    this.set({ teaching: { ...teaching, sounds } });
    if (teaching.what === "playing") {
      if (sounds.length >= PLAYING_WANTED) this.finishPlaying();
      return;
    }
    if (sounds.length < EXAMPLES_WANTED) return;
    const good = withoutOddOnes(sounds);
    const { playing } = this.state.library;
    this.update(teaching.id, { sounds: good });
    this.stopTeaching();
    if (good.length < EXAMPLES_WANTED - 2) this.set({ message: "Those hits sounded quite different from each other. Teach it again, hitting the same spot the same way." });
    else if (mixUps({ ...this.trigger(teaching.id)!, sounds: good }, playing) > 0.05) this.set({ message: "This sounds a lot like your normal playing, so it may often be missed. A sound you never play otherwise works best, or choose “two quick hits”." });
  }

  private trigger = (id: string) => this.state.library.triggers.find((t) => t.id === id);

  private finishPlaying() {
    const sounds = this.state.teaching?.sounds ?? [];
    this.stopTeaching();
    if (!sounds.length) return this.set({ message: "No hits were heard. Is the microphone on?" });
    const { library } = this.state;
    this.setLibrary({ ...library, playing: sounds });
    const alike = library.triggers.filter((t) => t.sounds.length && mixUps(t, sounds) > 0.05).map((t) => t.name);
    this.set({ message: `${sounds.length} hits of normal playing will be left alone.${alike.length ? ` ${alike.join(" and ")} sounds a lot like them: a sound you never play otherwise works best.` : ""}` });
  }

  forgetPlaying() {
    this.setLibrary({ ...this.state.library, playing: [] });
  }
}

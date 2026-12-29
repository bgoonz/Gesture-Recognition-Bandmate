// The runtime that ties core logic to the browser: camera → hands → signs → intents → MIDI.
// It owns everything real-time (frame loop, clocks, MIDI) outside React, and publishes what
// the UI needs to the store. Components call its methods; nothing else writes the store.
import { Assistant, CANCELLED, newRun } from "../core/ai/assistant";
import { ANSWER_MS, Conversation } from "../core/ai/conversation";
import { InternalClock, TapTempo } from "../core/clock/internalClock";
import { ClockRouter, MidiClock } from "../core/clock/midiClock";
import { barCount, chordIntent, chordOf, describeIntent, HAND_KNOBS, INTENT_CHOICES, isChord, isContinuous, NEWEST_LAYER, PATTERN_IDS, PATTERN_LABELS, romanProgression, type Intent, type RhythmIntent, type StopIntent } from "../core/intents/intents";
import { CC, channelOf, NOTE_OFF, NOTE_ON, type MidiSink } from "../core/midi/contract";
import { outcomeOf } from "../core/intents/outcome";
import { decode } from "../core/midi/decode";
import { NoteOrder } from "../core/midi/noteOrder";
import { fromComputer, fromLogic, logicPort } from "../core/midi/soundSource";
import { BandmateMidiEngine, type HeldChord } from "../core/midi/engine";
import { withoutProblem, withProblem, type Problem, type ProblemId } from "../core/health/problems";
import { SharedNotes } from "../core/midi/sharedNotes";
import { cameraStalled, PAGE_STALL_MS } from "../core/health/stall";
import { RingLog } from "../core/log/ringLog";
import { PatternPlayer } from "../core/rhythm/player";
import { BarTimer } from "../core/scheduler/barLines";
import type { Quantize } from "../core/clock/clock";
import { Scheduler, type Schedule } from "../core/scheduler/scheduler";
import { SETTINGS_KEY, type ChordSigns, type Hearing, type Settings } from "../core/settings";
import { sanitizeSettings } from "../core/controls/sanitize";
import { putBack } from "../core/controls/undo";
import { SignClassifier } from "../core/signs/classifier";
import type { Hand, HandReading, Pose } from "../core/signs/features";
import { GestureGate, MotionMeter } from "../core/signs/gate";
import { HandReader } from "../core/signs/handReader";
import { ClosestHand } from "../core/signs/hands";
import { MotionSigns } from "../core/signs/motionSigns";
import { HandsTestSession, type TestPlan } from "../core/replay/session";
import type { HitTrigger } from "../core/drummer/triggers";
import { fixSigns, shownFix, undoFix, type SignProblem } from "../core/signs/tuning";
import { HandsFree } from "../core/signs/handsFree";
import { firstSignPhases, phasesFor, RecordingSession, type Recorder, type RecordingStep, type RecordingView } from "../core/signs/recording";
import { ModifierRecordingSession, modifierSteps, movementSteps, MovementRecordingSession } from "../core/signs/motion/recording";
import type { MotionFired } from "../core/signs/motion/spotter";
import { canShare, canTakeBack, describeChange, isStop, modifiedIntent, newModifier, type Change } from "../core/signs/modifiers";
import { existingFor, suggestedSign, SUGGESTIONS } from "../core/signs/suggested";
import { SignRecordingSession } from "../core/signs/signRecording";
import { HAND_CONNECTIONS, isBuiltIn, isMovement, newId, REST_ID, sampleCount, STOP_ID, type Modifier, type Sign, type Variant } from "../core/signs/types";
import * as V from "../core/vocab/vocabulary";
import { BrowserSynth } from "../services/browserSynth";
import { closeCamera, describeCameraError, onDevicesChanged, openCamera } from "../services/camera";
import { WorkerHandTracker } from "../services/workerHandTracker";
import type { VisionService } from "../services/vision";
import { MidiPorts } from "../services/midi";
import { OfflineApp } from "../services/offline";
import { AccountApi, SERVER_URL } from "../services/accountApi";
import { askOpenRouter, getAiKey, metered, setAiKey } from "../services/openrouter";
import { hearingSupported, listen, prepareHearing } from "../services/listen";
import { listMics } from "../services/microphone";
import { findSign, renameSign } from "../core/signs/names";
import { heaviest, partLights, waitingLight, type LightState } from "../core/music/partLights";
import { silencedBy, spared, type Playing } from "../core/music/playing";
import { findSaved, newName } from "../core/music/savedNames";
import { chordScale } from "../core/music/theory";
import { findKept, upgradePart, type Part, type PartKind } from "../core/rhythm/part";
import { ProgressionPlayer, sameChord, sameProgression, type LoopChord, type Progression } from "../core/music/progression";
import { findSavedCommand } from "../core/ai/layerWords";
import { tidy, unwrap } from "../core/controls/words";
import { EXAMPLES } from "../core/ai/repair";
import { STOP_WAIT_MS, WakeParser } from "../core/ai/wake";
import { BarGrid } from "../core/music/meter";
import { kvGet, kvSet, loadJson, saveJson } from "../services/storage";
import { WorkerTicker } from "../services/ticker";
import { ScreenAwake } from "../services/wakeLock";
import { useLiveStore, type LiveState } from "../state/live";
import type { KazooLogEntry, KazooLogKind } from "../core/ai/kazooLog";
import { NO_CHORD, useAppStore, type AppState, type LogEntry, type Mode } from "../state/store";
import type { Saved } from "../core/sync/saved";
import { Account } from "./account";
import { Arranger } from "./arranger";
import { executeTool, aiState } from "./aiTools";
import { Controls } from "./controls";
import { Diagnostics } from "./diagnostics";
import { Drummer } from "./drummer";
import { Layers } from "./layers";
import { FootSwitches } from "./footSwitches";
import { Loops } from "./loops";
import { Lessons } from "./lessons";
import { goTo, Sections } from "./sections";
import { Training } from "./training";
import { SignKeeper } from "./signKeeper";
import { Soundcheck } from "./soundcheck";
import { asTheyWere, sameMusic, signBack, undoFor, type Music, type Snapshot, type UndoEntry } from "./undo";

const LIBRARY_KEY = "bandmate.vocabularies.v1";
const PARTS_KEY = "bandmate.parts.v1";
const LOG_PUBLISH_MS = 250;
/** Lines the MIDI log keeps: about ten seconds of a busy band. */
const LOG_LINES = 150;
/** How long half a spoken command waits for the rest, from the last word heard. */
const REST_MS = 4000;
/** Every hand in view, with the chosen one as picked (it may carry both hands' shape). */
const withBoth = (all: Hand[], picked: Hand[]) => all.map((h) => picked.find((p) => p.lm === h.lm) ?? h);
const shapeName = (i: number) => (i === 0 ? "Main shape" : `Way ${i + 1}`);
const blankVariant = (): Variant => ({ id: newId("v"), samples: [] });
/** "This sign" is one shown at most this long before the words were understood. */
const SHOWN_MS = 6000;
/** How far back knob positions are remembered, to undo what a modifier's move did to them. */
const KNOB_MEMORY_MS = 3000;
/** How long the words for what a sign did stay up. */
const OUTCOME_MS = 2500;
/** Longer, for something to act on. */
const NOTICE_MS = 6000;

export class Bandmate {
  settings: Settings = sanitizeSettings(loadJson<Settings>(SETTINGS_KEY));
  readonly synth = new BrowserSynth((t) => this.info(t));
  readonly midi = new MidiPorts();
  readonly internalClock = new InternalClock({ bpm: this.settings.bpm });
  readonly midiClock = new MidiClock();
  /** Bar lines for the current time signature: shared by the scheduler, the patterns and the metronome. */
  readonly bars = new BarGrid(this.settings.meter);
  /** After Kazoo changes a rhythm or the meter: say so once it's actually playing. */
  private confirmPending = false;
  /** What things were like before each Kazoo command, newest last, for "Kazoo, undo". */
  private undoStack: (UndoEntry & { request: string })[] = [];
  /** The app just before the current request to Kazoo did its first thing; null when it did nothing yet. */
  private beforeRequest: Snapshot | null = null;
  private quantizeOnce: Quantize | undefined;
  /** The last thing Kazoo added, for "put that on sign two". */
  lastAdded: Intent | null = null;
  /** The words of the latest request. */
  request = "";
  private kazooEntries: KazooLogEntry[] = [];
  private kazooId = 0;
  private kazooTimer: ReturnType<typeof setTimeout> | undefined;
  readonly clock = new ClockRouter(this.internalClock);
  readonly scheduler: Scheduler;
  readonly engine: BandmateMidiEngine;
  readonly player: PatternPlayer;
  readonly progression: ProgressionPlayer;
  readonly arranger: Arranger;
  readonly layers = new Layers(this);
  /** What was played by hand, going round. */
  readonly loops: Loops;
  readonly sections = new Sections(this);
  readonly training = new Training(this);
  private readonly keeper = new SignKeeper(this);
  readonly soundcheck = new Soundcheck(this);
  readonly footSwitches = new FootSwitches(this);
  readonly offline = new OfflineApp((offline) => this.set({ offline }));
  readonly drummer: Drummer;
  private readonly lessons = new Lessons();
  /** Null when the app was built without a server: then everything stays in this browser. */
  readonly account = SERVER_URL ? new Account(this, new AccountApi(SERVER_URL)) : null;
  /** "Add my chords" with no loop playing: the next chord sign starts one. */
  private loopFromNextChord = false;
  readonly gate = new GestureGate({ dwellMs: this.settings.dwell, cooldownMs: 300, releaseMs: 300 });
  readonly motion = new MotionMeter();
  private readonly closestHand = new ClosestHand();
  readonly classifier = new SignClassifier({ strictness: this.settings.strict });
  /** Signs that move, and modifiers. */
  readonly moves = new MotionSigns(this.settings.strict);
  private readonly reader = new HandReader({ closestHand: this.closestHand, motion: this.motion, classifier: this.classifier, moves: this.moves, gate: this.gate });
  private readonly vision: VisionService = new WorkerHandTracker();
  readonly tapTempo = new TapTempo();
  readonly assistant: Assistant;
  readonly controls = new Controls(this);
  readonly diagnostics = new Diagnostics(this);
  private readonly conversation = new Conversation({
    context: this.controls.context,
    touched: () => this.controls.touched,
    signs: () => this.signs,
    recall: (text) => {
      const saved = findSavedCommand(unwrap(tidy(text)).request, { sections: this.sections.all().flatMap((s) => [s.name, ...(s.aliases ?? [])]), parts: this.keptParts().map((p) => p.name) });
      if (saved) return [saved];
      const part = findKept(this.keptParts(), text);
      return part ? [{ name: "play_kept_part", args: { id: part.id, name: part.name } }] : null;
    },
    learned: this.lessons.recall,
    now: () => performance.now(),
  });

  macroVals = [64, 64, 50, 40];
  droneOn = false;
  /** What was playing when the Stop sign paused it, to carry on with; null when not paused. */
  private paused: Playing | null = null;
  /** What a stop with an end will bring back in; null when nothing is waiting. */
  private comingBack: Playing | null = null;
  private readonly comeBackTimer: BarTimer;
  /** The chord sign or key that is sounding (to carry on with after the Stop sign). */
  private chordIntent: Intent | null = null;
  /** The note of a DRONE_NOTE drone, or null for the key drone. */
  private droneNote: number | null = null;
  private midiOut: MIDIOutput | null = null;
  private clockInput: MIDIInput | null = null;
  /** The change by the engine that waits for the bar. */
  private next: { what: "chord" | "drone"; text: string } | null = null;
  private knobAnchor: { sign: string; pose: Pose; vals: number[]; layer: PartKind | null } | null = null;
  private lastKnobSent = HAND_KNOBS.map(() => 0);
  /** Knob positions just before each recent change by a held sign, oldest first. */
  private knobHistory: { t: number; vals: number[] }[] = [];
  /** The sign in front of the camera, or the last one that was, for "this sign". */
  private shown: { sign: string; at: number } | null = null;
  /** When the latest request to Kazoo came in. */
  private askedAt = 0;
  /** The last held or moving sign that acted: a modifier may have to take it back. */
  private lastActed: { sign: string; at: number; before: Playing | null } | null = null;
  private recording: HandsFree | null = null;
  private video: HTMLVideoElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private started = false;
  private cameraOk = false;
  private looping = false;
  private detecting = false;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private watchdog: ReturnType<typeof setInterval> | undefined;
  private frameRequest = 0;
  private disposed = false;
  private unsaved: V.Library | null = null;
  private stopWatchingDevices: (() => void) | null = null;
  private lastVideoTime = -1;
  private lastFrameAt = 0;
  private lastDrawAt = 0;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly logRing = new RingLog<LogEntry>(LOG_LINES);
  private logTimer: ReturnType<typeof setTimeout> | undefined;
  private logId = 0;
  private readonly t0 = performance.now();
  private readonly title = document.title;
  private captionTimer: ReturnType<typeof setTimeout> | undefined;
  private outcomeTimer: ReturnType<typeof setTimeout> | undefined;
  private messageId = 0;
  /** Losing sight of the player ended a chord or drone: they have to show it again. */
  private letGo = false;
  private readonly screenAwake = new ScreenAwake((kept) => {
    if (kept) this.solved("screen");
    else this.problem({ id: "screen", level: "later", text: "The screen may turn itself off", fix: "This computer won't let the app keep the screen on. Plug it in, or turn off the battery saver." });
  });
  private stopListening: (() => void) | null = null;
  private lastHeard = "";
  private readonly wake = new WakeParser({ isAnswer: (text) => this.conversation.answers(text) });
  /** K or the foot switch is held (or was a moment ago). */
  private talking = false;
  private talkingWith: "key" | "switch" | null = null;
  private talkTimer: ReturnType<typeof setTimeout> | undefined;
  private lastBeat = { epoch: -1, at: 0 };
  private stopTimer: ReturnType<typeof setTimeout> | undefined;
  private awakeTimer: ReturnType<typeof setTimeout> | undefined;
  private voiceTextTimer: ReturnType<typeof setTimeout> | undefined;

  private readonly noteOrder = new NoteOrder(() => performance.now());
  /** One output for the engine and the patterns: the browser synth, the DAW port and the log. */
  readonly out: MidiSink = {
    send: (bytes, at) => {
      const ts = this.noteOrder.time(bytes, at === undefined ? undefined : at + this.settings.nudge);
      this.diagnostics.send(bytes, ts);
      this.synth.send(bytes, ts);
      if (this.midiOut) {
        try {
          this.midiOut.send(bytes, ts);
          this.solved("logic");
        } catch (e) {
          this.setStatus(`MIDI send failed: ${(e as Error).message}`, true);
          this.problem({ id: "logic", level: "serious", text: "Logic isn't getting the notes", fix: "Check the MIDI port in Settings, or unplug it and plug it in again." });
        }
      }
      if ((bytes[0] & 0xf0) === CC && bytes[1] === 123) return; // panic sends All Notes Off on every channel: don't flood the log
      const d = decode(bytes);
      this.log({ kind: "midi", hex: d.hex, role: d.role, text: d.text });
    },
  };

  /** The same, for notes that may be held by more than one: the chord by hand, the loop, the chord editor. */
  private readonly held = new SharedNotes(this.out);

  constructor() {
    this.scheduler = new Scheduler({
      clock: this.clock,
      bars: this.bars,
      ticker: new WorkerTicker(),
      onRebase: () => {
        this.publishMidi();
        this.renderNow();
      },
    });
    // Every quantized change goes through the scheduler: clear the "next" display when it lands.
    const schedule: Schedule = {
      schedule: (q, fn) => this.scheduler.schedule(q, (at) => { fn(at); this.next = null; this.renderNow(); }),
      after: (ms, fn) => this.scheduler.after(ms, fn),
    };
    this.engine = new BandmateMidiEngine({ output: this.held, scheduler: schedule });
    this.loops = new Loops(this, this.held);
    this.engine.onChord = (chord, voicing, at, byHand) => this.loops.heard(byHand ? chord : null, voicing, at);
    this.player = new PatternPlayer({
      out: this.out,
      clock: this.clock,
      bars: this.bars,
      immediate: () => this.quantize === "none",
      swing: () => this.settings.swing,
      onMeter: (m) => {
        this.info(`Now in ${m}.`);
        this.player.parts().filter((p) => p.kit).forEach((p) => this.logCode(p)); // rewritten for it
      },
      chord: () => {
        const loop = this.loops.chord();
        if (loop) return loop; // what is played over it is on top: the band stays with the loop
        const { currentChord, lastVoicing } = this.engine;
        if (!currentChord || !lastVoicing) return null;
        return { rootPc: currentChord.rootPc, voicing: lastVoicing, scale: (n) => this.engine.scaleAbove(n) };
      },
      home: () => ({ rootPc: this.engine.chordFor(0).rootPc, voicing: [], scale: (n) => chordScale(this.engine.key.mode, 0, n) }),
      onChange: () => {
        this.setLive({ knobs: this.handKnobs() }); // another layer may be the newest
        this.renderNow();
      },
    });
    this.scheduler.addSource(() => this.diagnostics.monitor.tick(performance.now()));
    this.scheduler.addSource(() => this.watchBeat());
    this.progression = new ProgressionPlayer({
      clock: this.clock,
      bars: this.bars,
      play: (chord, at) => this.engine.playChordAt(chord, at),
      onChange: () => this.renderNow(),
    });
    this.arranger = new Arranger(this);
    this.drummer = new Drummer(this);
    this.scheduler.addSource(() => this.drummer.tick());
    this.comeBackTimer = new BarTimer({ clock: this.clock, bars: this.bars });
    this.scheduler.addSource(() => this.comeBackTimer.tick());
    this.scheduler.addSource(() => this.arranger.tick());
    this.scheduler.addSource(() => this.loops.player.tick());
    this.scheduler.addSource(() => this.progression.tick()); // both before the patterns, which follow its chord
    this.scheduler.addSource(() => this.player.tick());
    this.clock.onLost = (lost) => queueMicrotask(() => this.clockLost(lost)); // it is noticed in the middle of keeping time
    this.midiClock.onTransport = (state) => {
      this.info(state === "stop" ? "Logic stopped: back on the app's own clock." : "Logic is playing: following its clock.");
      this.publishMidi();
      this.renderNow();
    };
    this.assistant = new Assistant({
      complete: metered((request) => (getAiKey() || !this.account ? askOpenRouter(getAiKey(), request) : this.account.api.complete(request)), this.diagnostics.aiUsed),
      hasKey: () => this.canAskAI,
      model: () => this.settings.aiModel,
      execute: (name, args, run) => {
        this.beforeRequest ??= this.snapshot(); // not when it was asked: what is played while the AI thinks isn't Kazoo's to undo
        return executeTool(this, name, args, run);
      },
      state: () => aiState(this),
      conversation: this.conversation,
      onEvent: (e) => {
        const { kind, text } = e;
        if (kind === "understood") return this.lessons.offer(e.request, e.calls, text);
        if (kind === "writing") return this.showCaption(this.lastHeard, text, this.assistant.writeLimitMs);
        if (kind === "error" && e.code) this.kazooLog("code", e.code, "not played, because of the error");
        if (kind !== "user") this.kazooLog(kind === "assistant" ? "reply" : kind, text);
        if (kind === "tool") this.log({ kind: "ai", text: `✦ Kazoo: ${text}` });
        if (kind === "assistant") {
          this.log({ kind: "ai", text: `✦ Kazoo heard “${e.request}”: ${text}` });
          if (e.late) return; // the caption is about the newer request
          // Cancelled by a pause: the caption that says how to carry on stays.
          if (!(text === CANCELLED && this.paused)) this.showCaption(this.lastHeard, text, this.conversation.waiting ? ANSWER_MS : 6000);
          if (this.state.voice === "thinking") this.setVoice(this.stopListening ? "listening" : "off");
        }
      },
    });
    this.applySettings(this.settings, null);
  }

  private get state(): AppState {
    return useAppStore.getState();
  }
  private set(patch: Partial<AppState>) {
    useAppStore.setState(patch);
  }
  /** Per-frame values: written only when something changed, and never re-render React. */
  private setLive(patch: Partial<LiveState>) {
    const live = useLiveStore.getState();
    if ((Object.keys(patch) as (keyof LiveState)[]).some((k) => live[k] !== patch[k])) useLiveStore.setState(patch);
  }

  // ================= start-up =================

  async init() {
    let lib = await kvGet<V.Library>(LIBRARY_KEY).catch(() => undefined);
    if (lib) lib = V.withBuiltIns(lib);
    else {
      lib =
        V.migrate({
          signsets: await kvGet("bandmate.signsets.v1").catch(() => undefined),
          signsJson: localStorage.getItem("bandmate.signs.v3") ?? localStorage.getItem("bandmate.signs.v1"),
        }) ?? V.createLibrary();
      if (lib.vocabularies.some((v) => v.signs.length > 1)) this.info("Brought over the signs from the earlier version.");
      void kvSet(LIBRARY_KEY, lib);
    }
    const main = V.mainVocabulary(lib);
    this.set({ library: lib, activeId: main.id, hasAiKey: this.canAskAI, settings: this.settings, keptParts: (loadJson<Part[]>(PARTS_KEY) ?? []).map(upgradePart) });
    this.sections.load();
    await this.keeper.load(lib);
    await this.soundcheck.load();
    void this.offline.start();
    await this.drummer.load();
    this.lessons.load();
    this.classifier.setSigns(main.signs);
    this.moves.setSigns(main.signs);
    if (main.signs.some((s) => s.id !== REST_ID && !sampleCount(s)) && !this.trained().length) {
      this.info("Some signs have names but no recordings yet: record them in Train.");
    }
    this.set({ mode: this.trained().length ? "play" : "train" });
    this.training.offerFirstRun();
    this.renderNow();
    this.info('Every MIDI message the app sends, exactly as Logic gets it on the "Bandmate" port. Newest on top.');
    // Watchdog: a frozen camera (no new frames) counts as lost. A hidden window is not frozen.
    this.watchdog = setInterval(() => {
      if (cameraStalled({ cameraOk: this.cameraOk, hidden: document.hidden, now: performance.now(), lastFrameAt: this.lastFrameAt, lastDrawAt: this.lastDrawAt })) {
        this.cameraLost("The camera stopped sending pictures.");
      }
    }, 1000);
    document.addEventListener("visibilitychange", this.onVisibility);
    addEventListener("pagehide", this.onPageHide);
    this.onVisibility();
    this.stopWatchingDevices = onDevicesChanged(() => {
      if (this.started && !this.cameraOk) void this.startCamera();
      void this.findMics();
    });
    void this.account?.start(); // the app is ready without it
  }

  /**
   * Stop everything and let go: notes off, timers, listeners, camera, hand tracking, audio.
   * Called when the page is hot-reloaded; the instance is dead afterwards.
   */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.account?.dispose();
    this.panic();
    this.training.dispose();
    this.diagnostics.dispose();
    this.scheduler.dispose();
    document.removeEventListener("visibilitychange", this.onVisibility);
    removeEventListener("pagehide", this.onPageHide);
    this.stopWatchingDevices?.();
    this.stopListening?.();
    this.drummer.dispose();
    clearTimeout(this.awakeTimer);
    clearTimeout(this.stopTimer);
    clearTimeout(this.voiceTextTimer);
    clearTimeout(this.kazooTimer);
    this.clockInput?.removeEventListener("midimessage", this.onClockMessage);
    this.soundcheck.close();
    this.midi.dispose();
    clearInterval(this.watchdog);
    clearTimeout(this.retryTimer);
    clearTimeout(this.logTimer);
    clearTimeout(this.captionTimer);
    clearTimeout(this.outcomeTimer);
    this.screenAwake.release();
    cancelAnimationFrame(this.frameRequest);
    void this.saveLibrary();
    this.vision.reset();
    if (this.video) closeCamera(this.video);
    this.synth.dispose();
  }

  /** The page is closing, reloading or going to the back/forward cache: leave Logic with no held notes. */
  private readonly onPageHide = () => this.panic();

  /** Hidden behind the DAW: frames stop (so recognition pauses) but the scheduler keeps ticking from its worker. */
  private readonly onVisibility = () => {
    const hidden = document.hidden;
    this.set({ hidden });
    this.diagnostics.visible(!hidden);
    document.title = hidden ? `Hidden: ${this.title}` : this.title;
    if (hidden) return;
    if (this.state.phase === "running") void this.screenAwake.hold();
    this.publishLog(); // catch up on what was held back while hidden
    this.lastFrameAt = performance.now(); // no frames came while hidden: don't mistake that for a frozen camera
    this.gate.reset(); // a sign "held" across the gap must not fire from stale state
    this.moves.reset();
    this.releaseKnobs();
  };

  attachView(video: HTMLVideoElement | null, canvas: HTMLCanvasElement | null) {
    this.video = video;
    this.canvas = canvas;
  }

  /** "Start camera + sound": must run from a click so audio may start. */
  async start() {
    if (this.state.phase !== "idle") return;
    this.started = true;
    this.set({ phase: "starting" });
    this.diagnostics.begin();
    if (!this.synth.ready) {
      this.setStatus("Starting sound…");
      await this.synth.start();
      this.syncSynth();
      this.internalClock.start();
      this.scheduler.start();
      await this.openMidi(); // Settings may have opened it already
      this.macroVals.forEach((v, k) => this.engine.setMacro(k, v)); // synth and DAW start from the same knob positions
    }
    this.syncListening();
    this.drummer.sync();
    await this.loadModel();
    this.setStatus("Asking for the camera…");
    if ((await this.startCamera()) && !sampleCount(this.restSign())) {
      this.setMode("train");
      this.set({ selectedSignId: REST_ID });
    }
  }

  // ================= settings =================

  updateSettings(patch: Partial<Settings>) {
    const prev = this.settings;
    this.settings = sanitizeSettings({ ...prev, ...patch });
    saveJson(SETTINGS_KEY, this.settings);
    this.applySettings(this.settings, prev);
  }

  /** When changes land: as set, or as the request being carried out says. */
  get quantize(): Quantize {
    return this.quantizeOnce ?? this.settings.quant;
  }

  /** Do something with its own timing. */
  timed<T>(when: Quantize | undefined, act: () => T): T {
    this.quantizeOnce = when;
    this.engine.quantize = this.quantize;
    try {
      return act();
    } finally {
      this.quantizeOnce = undefined;
      this.engine.quantize = this.quantize;
    }
  }

  private applySettings(s: Settings, prev: Settings | null) {
    this.engine.setKey(s.tonic, s.mode);
    this.engine.sevenths = s.sevenths;
    this.engine.quantize = this.quantize;
    if (!prev || prev.bpm !== s.bpm || (prev.followTempo && !s.followTempo)) this.internalClock.setBpm(s.bpm);
    this.player.setMeter(s.meter);
    this.gate.dwellMs = s.dwell;
    this.classifier.strictness = s.strict;
    this.moves.strictness = s.strict;
    if (prev && prev.bothHands !== s.bothHands) this.moves.reset();
    this.synth.setRecorded(s.recorded);
    if (!prev || prev.mute !== s.mute) this.syncSynth();
    if (prev && prev.midiOut !== s.midiOut) this.pickOutput(true);
    if (prev && prev.clockIn !== s.clockIn) {
      this.midiClock.reset(); // another port is another clock
      this.pickClockInput();
    }
    if (prev && (prev.hearing !== s.hearing || prev.mic !== s.mic)) this.restartListening();
    else if (prev && (prev.kazoo !== s.kazoo || prev.micAsked !== s.micAsked)) this.syncListening();
    if (s.chordSigns !== "add") this.loopFromNextChord = false;
    this.set({ settings: s });
    if (prev && (prev.bpm !== s.bpm || prev.followTempo !== s.followTempo)) this.drummer.follower.reset();
    if (prev) this.drummer.sync(prev.hitTriggers !== s.hitTriggers || prev.followTempo !== s.followTempo);
    this.renderNow();
  }

  /** The clock went with the drummer: show and keep that tempo, without setting the clock again. */
  tempoFollowed(exact: number) {
    const bpm = Math.round(exact);
    if (bpm === this.settings.bpm) return;
    this.settings = { ...this.settings, bpm };
    saveJson(SETTINGS_KEY, this.settings);
    this.set({ settings: this.settings });
  }

  /** From the time stamped on a note to hearing it. What Logic adds isn't known. */
  get soundLatencyMs(): number {
    return this.midiOut && this.settings.mute ? 20 : this.synth.latencyMs;
  }

  /** "Start camera + sound" was pressed and the sound is on. */
  get running(): boolean {
    return this.started && this.synth.ready && !this.disposed;
  }

  get talkingToKazoo(): boolean {
    return this.state.voice === "awake";
  }

  /** A taught hit or a pad was played. Like signs, it only acts in Play. */
  runHit(trigger: HitTrigger) {
    this.set({ fireCount: this.state.fireCount + 1 });
    if (this.state.mode === "play" && !this.soundcheck.isOpen) this.perform(trigger.intent, trigger.name);
  }

  tap() {
    const bpm = this.tapTempo.tap();
    if (bpm) this.controls.set("tempo", bpm);
  }

  /** With a key saved here, or through an account. */
  private get canAskAI() {
    return !!getAiKey() || !!this.account?.hasAI;
  }

  checkAI() {
    if (this.state.hasAiKey !== this.canAskAI) this.set({ hasAiKey: this.canAskAI });
  }

  setAiKey(key: string) {
    setAiKey(key.trim());
    this.checkAI();
    this.info(key.trim() ? "OpenRouter key saved in this browser." : "OpenRouter key removed.");
  }

  /** A "Fix a problem" button: one step stricter or more relaxed, with undo. */
  fixSigns(problem: SignProblem): string {
    const signFix = fixSigns(problem, this.settings, this.state.signFix, this.restSign().name);
    this.updateSettings(signFix.now);
    this.set({ signFix });
    return signFix.text;
  }

  undoSignFix(): string {
    const last = shownFix(this.state.signFix, this.settings);
    if (!last?.undo.length) return "there is no sign fix to take back";
    const signFix = undoFix(last);
    this.updateSettings(signFix.now);
    this.set({ signFix });
    return signFix.text;
  }

  // ================= MIDI ports and the DAW clock =================

  soundFromComputer() {
    this.set({ soundProblem: null });
    this.updateSettings(fromComputer());
  }

  /** Send the sound to Logic: through `port`, or the one that is clearly meant. Without one, nothing changes. */
  async soundFromLogic(port?: string) {
    await this.openMidi(); // before Start, the ports aren't known yet
    if (!this.midi.access) return this.set({ soundProblem: { kind: "blocked" } });
    const found = logicPort(this.connectedOutputs(), port ?? this.settings.midiOut);
    if (found.kind !== "found") return this.set({ soundProblem: found });
    this.set({ soundProblem: null });
    this.updateSettings(fromLogic(found.name));
  }

  /** The names of the MIDI outputs that are plugged in. */
  connectedOutputs(): string[] {
    return this.midi.outputs().map((p) => p.name).filter((n) => this.midi.output(n));
  }

  async openMidi() {
    if (!this.midi.access) await this.setupMidi();
  }

  private async setupMidi() {
    if (!(await this.midi.init())) {
      this.set({ midi: { ...this.state.midi, supported: false } });
      this.checkLogic();
      return;
    }
    this.midi.onChange = () => {
      this.pickOutput(false);
      this.pickClockInput();
      this.footSwitches.listen();
      this.drummer.listenToPads();
    };
    this.pickOutput(false);
    this.pickClockInput();
    this.footSwitches.listen();
    this.drummer.listenToPads();
  }

  /** Re-pick the saved output by name; if it vanished, keep the sound going in the browser. */
  private pickOutput(userChanged: boolean) {
    const name = this.settings.midiOut;
    const port = this.midi.output(name);
    const was = this.midiOut;
    if (userChanged && was) {
      this.engine.panic(); // release notes on the old port
      this.loops.player.resync();
      this.droneOn = false;
    }
    this.midiOut = port;
    this.syncSynth();
    if (userChanged) this.info(`MIDI out → ${port ? port.name : "browser sound only"}`);
    else if (name && !port && was) {
      this.info(`MIDI port "${name}" disconnected: playing in the browser until it's back.`);
      this.setStatus(`MIDI port "${name}" not found: browser sound is on until it comes back.`, true);
      this.engine.resync(); // the browser synth was asleep, and knows nothing of what is sounding
      this.loops.player.resync();
    } else if (port && !was && name) {
      this.info(`MIDI port "${port.name}" connected.`);
      this.setStatus(`MIDI port "${port.name}" connected.`);
      this.engine.resync(); // the port knows nothing of the notes we think are sounding
      this.loops.player.resync();
    }
    this.checkLogic();
    this.publishMidi();
    this.renderNow();
  }

  /** The sound is meant for Logic, but there is no way to it. */
  private checkLogic() {
    if (!this.settings.midiOut || this.midiOut) return this.solved("logic");
    this.problem({ id: "logic", level: "serious", text: "Logic isn't connected", fix: "Playing from this computer until it is back." });
  }

  /** "Mute browser sound" with the DAW port open switches the synth off completely; with no port chosen it just mutes. */
  private syncSynth() {
    const { mute, midiOut } = this.settings;
    this.synth.setMuted(mute && !midiOut);
    void this.synth.setSuspended(mute && !!this.midiOut);
  }

  private readonly onClockMessage = (e: Event) => {
    const m = e as MIDIMessageEvent;
    if (m.data) this.midiClock.handle(m.data, m.timeStamp);
  };

  private pickClockInput() {
    const input = this.midi.input(this.settings.clockIn);
    if (input === this.clockInput) return;
    this.clockInput?.removeEventListener("midimessage", this.onClockMessage);
    this.clockInput = input;
    input?.addEventListener("midimessage", this.onClockMessage);
    this.clock.external = this.settings.clockIn ? this.midiClock : null; // kept without its port: the beat carries on until it's back
    if (input) this.info(`Listening for Logic's clock on "${input.name}". The app follows it while Logic plays.`);
    this.publishMidi();
  }

  /** Logic's clock went silent mid-song and the app keeps the beat, or it is back. */
  private clockLost(lost: boolean) {
    if (lost) {
      const { bpm } = this.internalClock;
      this.updateSettings({ bpm: Math.round(bpm) }); // the tempo in the top bar is the one that is playing
      this.internalClock.setBpm(bpm);
    }
    const text = lost ? "Logic's clock stopped arriving: keeping its tempo and beat until it's back." : "Logic's clock is back: following it again.";
    this.info(text);
    this.setStatus(text, lost);
    this.announce(lost ? "Keeping the beat" : "Following Logic again", lost ? "Logic's clock stopped arriving" : "", NOTICE_MS);
    this.publishMidi();
  }

  private publishMidi() {
    this.set({
      midi: {
        supported: this.midi.supported,
        ready: !!this.midi.access,
        connected: !!this.midiOut,
        outputs: this.midi.outputs(),
        inputs: this.midi.inputs(),
        following: this.clock.following,
        clockLost: this.clock.lost,
        clockName: this.clockInput?.name ?? "",
        bpm: Math.round(this.clock.bpm),
      },
    });
  }

  /** Notices each new beat of the bar, whichever clock is running. */
  private watchBeat() {
    const { clock } = this;
    if (!clock.running) return;
    const { epoch } = clock;
    const position = clock.position();
    if (position < 0) return;
    const { index, at } = this.bars.pulseAt(position, epoch);
    // The DAW's clock is measured, so its position can slip back a hair: never announce a beat twice.
    if (epoch === this.lastBeat.epoch && at <= this.lastBeat.at) return;
    this.lastBeat = { epoch, at };
    this.onBeat(index, clock.following);
  }

  private onBeat(beat: number, following: boolean) {
    this.setLive({ beat, loopBar: this.loops.player.barAt(this.lastBeat.at) });
    if (this.confirmPending) this.renderNow(); // the bar Kazoo's change waited for has arrived
    if (following && beat === 0) this.publishMidi(); // keep the shown tempo fresh
    if (this.settings.metro && !following) this.synth.metronome(beat === 0);
  }

  // ================= intents =================

  /** Everything sounding now, or null. */
  playing(): Playing | null {
    const p = { chord: this.engine.currentChord ? this.chordIntent : null, drone: this.droneOn, droneNote: this.droneNote, rhythms: this.player.list(), parts: this.player.parts(), progression: this.progression.current, loop: this.loops.layers };
    return p.chord || p.loop.length || p.drone || p.rhythms.length || p.parts.length || p.progression ? p : null;
  }

  /** Bring music back in, on the next bar. */
  resume(was: Playing) {
    if (was.progression) this.progression.start(was.progression);
    else if (isChord(was.chord)) this.engine.ask(chordOf(was.chord));
    if (was.progression) this.chordIntent = null;
    else if (was.chord) this.chordIntent = was.chord;
    if (was.drone && !this.droneOn) {
      if (was.droneNote !== null) this.engine.droneNote(was.droneNote);
      else this.engine.droneOn();
      this.droneOn = true;
      this.droneNote = was.droneNote;
    }
    was.rhythms.forEach((id) => this.player.start(id));
    was.parts.forEach((p) => this.player.startPart(p));
    if (was.loop.length) this.loops.play(was.loop);
  }

  stopDrone() {
    this.engine.droneOff();
    this.droneOn = false;
    this.droneNote = null;
  }

  /**
   * The Stop sign. First time: everything the app plays stops at once (chord, drone, rhythms,
   * chord loop), gentler than Panic: no "stop all" to the DAW, no all-notes-off flood.
   * Made again: what was playing comes back in on the next bar.
   */
  private togglePause() {
    const stop = this.signs.find((s) => s.id === STOP_ID)?.name ?? "Stop";
    if (this.paused) {
      this.resume(this.paused);
      this.paused = null;
      this.showCaption(stop, this.quantize === "none" ? "Carrying on" : "Carrying on from the next bar", 3000);
      return;
    }
    this.assistant.cancel(); // or what the AI is writing would start after the pause
    this.paused = this.playing();
    if (!this.paused) {
      this.showCaption(stop, "Nothing is playing", 2000);
      return;
    }
    this.progression.release();
    this.loops.player.stop();
    this.player.stopAll();
    this.scheduler.clearPending();
    this.engine.stopNow();
    this.droneOn = false;
    this.next = null;
    this.showCaption(stop, `Paused. Make the ${stop} sign again to carry on.`, 4000);
  }

  /** The Stop sign by voice: pause what is playing, or carry on with it. */
  pause(on: boolean): string {
    if (on && this.paused) return "already paused: say “carry on”";
    if (on && !this.playing()) return "nothing is playing";
    if (!on && !this.paused) return "nothing is paused";
    this.runIntent({ type: "PAUSE" }, "Kazoo");
    if (on) return "paused: say “carry on” to carry on";
    return this.quantize === "none" ? "carrying on" : "carrying on from the next bar";
  }

  runIntent(intent: Intent, source: string) {
    if (intent.type === "NONE") return;
    this.training.musicChanged();
    if (isStop(intent)) this.comingBack = null;
    if (intent.type !== "PAUSE" && intent.type !== "LOUDNESS") this.paused = null; // playing something new: the Stop sign starts afresh
    if (this.state.showIntents) this.log({ kind: "intent", text: `● ${source} → ${describeIntent(intent)}` });
    if (!source.startsWith("Kazoo")) this.diagnostics.note("played", `${source}: ${describeIntent(intent)}`); // Kazoo's are in its own words
    const q = this.engine.quantize !== "none" && this.clock.running;
    switch (intent.type) {
      case "SET_CHORD":
      case "PLAY_CHORD":
      case "PLAY_NOTES": {
        this.chordIntent = intent;
        const asked = chordOf(intent);
        if (!intent.change && source !== "Kazoo" && source !== "Kazoo undo" && this.chordJoinsLoop(asked)) break;
        if (!(intent.change && this.loopTakesChords())) this.progression.release(); // a chord asked for by hand or by name takes over
        const chord = this.engine.ask(asked);
        if (q) this.next = { what: "chord", text: chord.name };
        break;
      }
      case "DRONE_NOTE": {
        const same = this.droneOn && this.droneNote === intent.note;
        if (q) this.next = { what: "drone", text: `drone ${same ? "off" : `on ${describeIntent(intent).slice(9)}`}` };
        if (same) this.engine.droneOff();
        else this.engine.droneNote(intent.note);
        this.droneOn = !same;
        this.droneNote = same ? null : intent.note;
        break;
      }
      case "CHORD_OFF":
        this.progression.release();
        if (q) this.next = { what: "chord", text: "chord off" };
        this.engine.chordOff();
        break;
      case "DRONE_TOGGLE":
        if (q) this.next = { what: "drone", text: `drone ${this.droneOn ? "off" : "on"}` };
        if (this.droneOn) this.engine.droneOff();
        else this.engine.droneOn();
        this.droneOn = !this.droneOn;
        this.droneNote = null;
        break;
      case "SET_SCENE":
        this.engine.launchScene(intent.scene);
        break;
      case "RHYTHM_TOGGLE":
        this.player.toggle(intent.pattern);
        break;
      case "PART_TOGGLE":
        if (this.player.parts().some((p) => p.id === intent.part.id)) this.player.stopParts(intent.part.kind);
        else this.player.startPart(intent.part);
        break;
      case "LAYER_TOGGLE":
        if (!this.layers.toggle(intent.layer) && source !== "Kazoo") this.showCaption(source, `The ${intent.layer} ${intent.layer === "drums" || intent.layer === "chords" ? "aren't" : "isn't"} playing`, 2000);
        break;
      case "PLAY_SECTION": {
        const section = this.sections.named(intent.name);
        this.comingBack = null;
        if (section) this.sections.play(section);
        else this.showCaption(source, `No section called ${intent.name} yet`, 3000);
        break;
      }
      case "NEXT_SECTION": {
        const section = this.sections.next();
        this.comingBack = null;
        if (section) {
          this.sections.play(section);
          this.showCaption(source, `Next: ${section.name}`, 3000);
        } else this.showCaption(source, "No sections saved yet. While it plays, say “Kazoo, save this as the verse”", 4000);
        break;
      }
      case "PROGRESSION_TOGGLE":
        if (sameProgression(intent.progression, this.progression.current)) this.progression.stopAtBar();
        else this.progression.start(intent.progression);
        break;
      case "LOUDNESS":
        this.setMacro(0, this.macroVals[0] + intent.by);
        break;
      case "LOOP_THAT":
        this.showCaption(source, sentenceCase(this.loops.loopThat(intent.bars)), 3000);
        break;
      case "LOOP_LESS":
        this.showCaption(source, sentenceCase(this.loops.lessLayers()), 3000);
        break;
      case "RHYTHM_STOP":
        this.player.stopAllAtBar();
        break;
      case "PLAY_ONLY":
        this.playOnly(intent.what);
        break;
      case "PAUSE":
        this.togglePause();
        break;
      case "STOP_FOR": {
        const before = this.playing();
        this.runIntent(intent.what, source);
        if (before) this.comeBackAfter(intent.bars, intent.what, before);
        break;
      }
      case "STOP_ALL":
        this.paused = null;
        this.assistant.cancel();
        this.progression.release();
        this.arranger.clear();
        this.layers.forget();
        this.loops.forget();
        this.sections.fromTheTop();
        this.loopFromNextChord = false;
        this.player.stopAll();
        this.engine.stopAll();
        this.droneOn = false;
        this.next = null;
        this.scheduler.clearPending();
        break;
    }
    this.renderNow();
  }

  /** Do what the player asked with a sign, a key or a button, and say what that did. */
  perform(intent: Intent, source: string) {
    const before = this.playing();
    const wasPaused = !!this.paused;
    const { caption } = this.state;
    this.runIntent(intent, source);
    const chord = isChord(intent) ? this.chordName(intent) : null;
    const text = outcomeOf(intent, { before, after: this.playing(), chord, wasPaused, isPaused: !!this.paused });
    if (!text) return; // it did nothing, or a caption says why not
    const said = this.state.caption !== caption ? (this.state.caption?.text ?? "") : "";
    const detail = said.startsWith(text) ? said.slice(text.length).replace(/^\.? /, "") : said;
    this.announce(text, detail, detail ? NOTICE_MS : OUTCOME_MS);
  }

  /** The name of a chord that was just asked for. One changed by a modifier is only known to the engine. */
  private chordName(intent: Extract<Intent, { type: "SET_CHORD" | "PLAY_CHORD" | "PLAY_NOTES" }>): string {
    if (!intent.change) return this.engine.loopChord(chordOf(intent)).name;
    return (this.next?.what === "chord" ? this.next.text : this.engine.currentChord?.name) ?? "";
  }

  private announce(text: string, detail: string, ms: number) {
    this.set({ outcome: { id: ++this.messageId, text, detail } });
    clearTimeout(this.outcomeTimer);
    this.outcomeTimer = setTimeout(() => this.set({ outcome: null }), ms);
  }

  /** One rhythm or part, and no other. */
  private playOnly(what: RhythmIntent) {
    const pattern = what.type === "RHYTHM_TOGGLE" ? what.pattern : null;
    const part = what.type === "PART_TOGGLE" ? what.part : null;
    for (const id of this.player.list()) if (id !== pattern) this.player.stop(id);
    for (const p of this.player.parts()) if (p.id !== part?.id) this.player.stopParts(p.kind);
    if (pattern) this.player.start(pattern);
    if (part) this.player.startPart(part);
  }

  /** A modifier was made: its sign does something else, or its chord changes. */
  private runModifier({ sign, modifier, since, start }: Extract<MotionFired, { kind: "modifier" }>) {
    const intent = modifiedIntent(sign.intent, modifier.change);
    if (!intent) return;
    this.rewindKnobs(start);
    const acted = this.lastActed?.sign === sign.id && this.lastActed.at >= since;
    if (modifier.change.type === "INSTEAD" && acted && canTakeBack(sign.intent)) this.runIntent(sign.intent, `${sign.name} (taken back)`);
    // A loop that chord signs feed gets the plain chord, even when the move came too soon for it to play.
    if (modifier.change.type === "CHORD" && !acted && this.loopTakesChords()) this.runIntent(sign.intent, sign.name);
    const before = acted && isStop(sign.intent) ? this.lastActed!.before : null;
    this.lastActed = null;
    if (before) this.changeStop(sign, intent, before);
    else this.perform(intent, `${sign.name} + modifier`);
  }

  /** A modifier on a stop that has already happened: bring back what the changed stop leaves alone. */
  private changeStop(sign: Sign, intent: Intent, before: Playing) {
    if (intent.type === "STOP_FOR") {
      if (this.state.showIntents) this.log({ kind: "intent", text: `● ${sign.name} + modifier → ${describeIntent(intent)}` });
      this.comeBackAfter(intent.bars, intent.what, before);
    } else if (isStop(intent)) {
      this.runIntent(intent, `${sign.name} + modifier`);
      this.resume(spared(before, intent));
      this.showCaption(sign.name, intent.type === "CHORD_OFF" ? "Only the chord stops" : intent.type === "RHYTHM_STOP" ? "Only the rhythms stop" : "Everything stopped", 3000);
    }
    this.renderNow();
  }

  /** Bring what a stop silenced back in on the `bars`th bar line after it, leaving alone whatever has been played since. */
  private comeBackAfter(bars: number, what: StopIntent, before: Playing) {
    const waiting = (this.comingBack = { ...silencedBy(before, what) });
    // A stop that itself waits for the next bar line: count from there.
    const { quantize } = this.engine;
    const stillSounding = what.type === "CHORD_OFF" ? quantize === "bar" && !!this.engine.currentChord : what.type === "RHYTHM_STOP" && quantize !== "none" && this.player.pendingChanges().some((p) => !p.starting);
    this.comeBackTimer.clear();
    this.comeBackTimer.after(bars + (stillSounding ? 1 : 0), () => {
      if (this.comingBack !== waiting) return;
      this.comingBack = this.paused = null;
      const now = this.playing();
      const rhythm = now && (now.rhythms.length || now.parts.length);
      this.resume({
        ...waiting,
        ...(now?.chord || now?.progression ? { chord: null, progression: null } : {}),
        ...(rhythm ? { rhythms: [], parts: [] } : {}),
        ...(now?.loop.length ? { loop: [] } : {}),
      });
      this.renderNow();
    });
    this.showCaption("", `Back in after ${barCount(bars)}`, 4000);
  }

  /** For "bring the drums back". */
  lastDrums: Part | null = null;

  playPart(part: Part, source: string) {
    if (this.state.showIntents) this.log({ kind: "intent", text: `● ${source} → part "${part.name}"` });
    this.player.startPart(part);
    if (source === "Kazoo") this.logCode(part);
    if (part.kind === "drums") this.lastDrums = part;
  }

  stopPart(kind: PartKind) {
    this.player.stopParts(kind);
  }

  keptParts(): Part[] {
    return this.state.keptParts;
  }

  /** A kept part by its id, or by its name. */
  keptPart({ id, name }: { id?: unknown; name?: unknown }): Part | undefined {
    return this.keptParts().find((p) => p.id === id) ?? findSaved(this.keptParts(), String(name));
  }

  private setKeptParts(keptParts: Part[]) {
    this.set({ keptParts });
    saveJson(PARTS_KEY, keptParts);
  }

  /** Keep the written part that started last, of a kind if one is named, and under a name if one is given. */
  keepPart(kind?: PartKind, name?: string): string {
    const part = this.player.parts().filter((p) => !kind || p.kind === kind).at(-1);
    if (!part) return kind ? `no ${kind} that I wrote ${kind === "drums" ? "are" : "is"} playing` : "nothing I wrote is playing";
    const was = this.keptParts().find((p) => p.id === part.id);
    const kept = { ...(was ?? part), ...(name && { name: newName(this.keptParts(), name, was) }) };
    this.setKeptParts(was ? this.keptParts().map((p) => (p === was ? kept : p)) : [...this.keptParts(), kept]);
    return `kept "${kept.name}"`;
  }

  /** Throws when the name is empty or taken. */
  renamePart(id: string, name: string) {
    this.setKeptParts(this.keptParts().map((p) => (p.id === id ? { ...p, name: newName(this.keptParts(), name, p) } : p)));
  }

  renameSection(id: string, name: string) {
    const section = this.sections.all().find((s) => s.id === id);
    if (section) this.sections.rename(section, name);
  }

  rememberPhrase(key: string) {
    this.lessons.remember(key);
  }
  declinePhrase(key: string) {
    this.lessons.decline(key);
  }
  forgetPhrase(key: string) {
    this.lessons.forget(key);
  }

  forgetSection(id: string) {
    this.sections.forget(id);
  }

  forgetPart(id: string) {
    this.setKeptParts(this.keptParts().filter((p) => p.id !== id));
  }

  /** A loop is playing that chord signs add to or change, instead of ending it. */
  private loopTakesChords(): boolean {
    return !!this.progression.current && this.settings.chordSigns !== "take over";
  }

  /** With a loop playing, a chord sign can join it or change it (setting chordSigns). True if it did. */
  private chordJoinsLoop(chord: LoopChord): boolean {
    const how = this.settings.chordSigns;
    const loop = this.progression.current;
    if (!loop && !this.loopFromNextChord) return false;
    if (loop && how === "take over") return false;
    this.loopFromNextChord = false;
    if (loop && how === "swap") {
      this.progression.replaceCurrent(chord);
      this.engine.ask(chord);
    } else this.progression.append({ ...chord, bars: 1 });
    this.showCaption("", `Loop: ${this.describeProgression(this.progression.current!)}`, 4000);
    return true;
  }

  setChordSigns(how: ChordSigns) {
    this.updateSettings({ chordSigns: how });
    this.loopFromNextChord = how === "add" && !this.progression.current;
  }

  /** Hear some notes right now, for the chord editor. */
  previewNotes(notes: readonly number[]) {
    if (!this.started) return;
    const on = (type: number, velocity: number) => notes.forEach((n) => this.held.send([type | channelOf("keys"), n, velocity]));
    on(NOTE_ON, 90);
    this.scheduler.after(700, () => on(NOTE_OFF, 0));
  }

  /** One line on what is sounding. */
  nowPlaying(): string {
    const { chord, sub } = this.state.now;
    return sub === "silent" ? "nothing is playing" : `${chord === NO_CHORD ? "" : `${chord}, `}${sub}`;
  }

  vocabularies() {
    return this.state.library.vocabularies;
  }

  /** Things to say that fit what is happening now. */
  suggestions(): string[] {
    const sign = this.signs.find((s) => !isBuiltIn(s.id));
    const out: string[] = [];
    if (!this.player.parts().some((p) => p.kind === "drums")) out.push("give me a drum beat with kick, snare and hi-hats");
    else out.push("add a cowbell", "kill the drums");
    if (!this.player.list().length) out.push("bring in the congas");
    else out.push("switch to 6/8", "drop out for four bars");
    if (this.loops.layers.length) out.push("take off the last layer");
    else if (this.engine.currentChord && !this.progression.current) out.push("loop that");
    if (this.progression.current) out.push("add my chords", "stop the progression");
    else out.push("play a one four five", "play a chord progression");
    if (sign && this.lastAdded) out.push(`put that on ${sign.name}`);
    const [section] = this.sections.all();
    if (section) out.push(goTo(section));
    else if (this.playing()) out.push("save this as the chorus");
    out.push("louder", "a bit faster", "key of E minor", "seventh chords on");
    if (this.undoStack.length) out.push("undo");
    return out;
  }

  /** Loop a chord progression from the next bar. Rhythms and the drone carry on. */
  playProgression(p: Progression, source: string) {
    if (this.state.showIntents) this.log({ kind: "intent", text: `● ${source} → chords ${this.describeProgression(p)}` });
    this.progression.start(p);
  }

  stopProgression(source: string) {
    if (this.state.showIntents) this.log({ kind: "intent", text: `● ${source} → stop the chord progression` });
    this.progression.stopAtBar();
  }

  /** "I V vi IV" in the current key; a chord held for several bars shows as "I×4". */
  describeProgression(p: Progression) {
    return romanProgression(p, (s) => this.engine.loopChord(s).numeral);
  }

  panic() {
    this.perform({ type: "STOP_ALL" }, "Panic");
  }

  /** Don't leave a chord or drone ringing while we can't see the performer. Beats and loops need no hands: they carry on. */
  private releaseHeld() {
    if (this.comingBack) Object.assign(this.comingBack, { chord: null, drone: false }); // nor bring one back in
    const chord = !!this.engine.currentChord && !this.progression.current;
    if (chord || this.droneOn) this.letGo = true;
    if (chord) this.engine.chordOff();
    if (this.droneOn) {
      this.engine.droneOff();
      this.droneOn = false;
    }
    this.renderNow();
  }

  /** The player can be seen again after a loss. */
  private backInSight(text: string) {
    this.announce(text, this.letGo ? "Show your chord again" : "", NOTICE_MS);
    this.letGo = false;
  }

  /** Whether a part that is (or isn't) wanted is sounding yet. */
  private light(wanted: boolean, sounding: boolean): LightState {
    if (wanted) return sounding ? "on" : "coming";
    return sounding ? "leaving" : "off";
  }

  renderNow() {
    const c = this.engine.currentChord ?? this.loops.chord();
    const parts: string[] = [];
    if (c) parts.push(`${c.numeral} in ${this.engine.key.tonic} ${this.engine.key.mode}`);
    if (this.droneOn) parts.push("drone");
    for (const id of this.player.list()) parts.push(PATTERN_LABELS[id].toLowerCase());
    for (const p of this.player.parts()) parts.push(p.name);
    const pending = this.player.pendingChanges().map((p) => `${p.name} ${p.starting ? "starts" : "stops"}`);
    const progression = this.progression.current;
    if (this.loops.layers.length) parts.push(this.loops.describe());
    if (progression) parts.push(`loop ${this.describeProgression(progression)}`);
    if (this.arranger.pending) pending.push(this.arranger.pending);
    const looping = this.loops.player.pending;
    if (looping) pending.push(`your loop ${looping}`);
    if (this.progression.pending) pending.push(`chords ${this.progression.pending === "starts" ? "start" : "stop"}`);
    const meterNext = this.player.meterChange;
    if (meterNext) pending.push(`${meterNext} next bar`);
    else if (this.player.currentMeter !== "4/4") parts.push(this.player.currentMeter);
    const upcoming = this.progression.upcoming;
    const upcomingChord = upcoming === null ? "" : this.engine.loopChord(upcoming).name;
    const lights = partLights({
      drone: this.light(this.droneOn, this.engine.held.drone.length > 0),
      // One place for both: chords that go round by themselves, and what was played by hand.
      loop: heaviest(waitingLight(this.progression.pending, !!progression), waitingLight(this.loops.player.pending, this.loops.layers.length > 0)),
      layers: this.player.layers(),
    });
    this.set({
      now: {
        chord: c ? c.name : NO_CHORD,
        sub: parts.join(" · ") || "silent",
        next: [this.next && `next: ${this.next.text}`, upcomingChord && `next: ${upcomingChord}`, ...pending].filter(Boolean).join(" · "),
        upNext: [this.next?.what === "chord" && this.next.text, upcomingChord, meterNext, this.arranger.pending].filter(Boolean).join(" · "),
        meter: this.player.currentMeter,
        lights,
      },
    });
    this.confirmIfLive(pending.length === 0);
  }

  setMacro(k: number, v: number) {
    this.macroVals[k] = Math.max(0, Math.min(127, Math.round(v)));
    this.engine.setMacro(k, this.macroVals[k]);
    this.setLive({ knobs: this.handKnobs() });
  }

  /** Where everything the hand can steer is now, in the order of HAND_KNOBS. */
  private handKnobs(layer = this.player.newest): number[] {
    return [...this.macroVals, this.layers.knob(layer)];
  }

  /** While the playing chord's sign is held, its height and tilt steer two knobs (relative, so they never jump). */
  private steerKnobs(sign: Sign, pose: Pose, now: number) {
    if (!this.knobAnchor || this.knobAnchor.sign !== sign.id) {
      this.knobAnchor = { sign: sign.id, pose, vals: this.handKnobs(), layer: this.player.newest };
      this.set({ knobLive: true });
      return;
    }
    const g = this.settings.knobGain;
    const a = this.knobAnchor;
    const targets: [number, number][] = [
      [this.settings.heightKnob, (pose.height - a.pose.height) * (127 / 0.45) * g],
      [this.settings.tiltKnob, (pose.tilt - a.pose.tilt) * (127 / 80) * g],
    ];
    let changed = false;
    const before = this.handKnobs(a.layer);
    for (const [k, delta] of targets) {
      if (k < 0 || (k === NEWEST_LAYER && !a.layer)) continue;
      const v = Math.max(0, Math.min(127, Math.round(a.vals[k] + delta)));
      if (Math.abs(v - before[k]) >= 2 && now - this.lastKnobSent[k] > 40) {
        if (k === NEWEST_LAYER) this.layers.turnKnob(a.layer!, v);
        else {
          this.engine.setMacro(k, v);
          this.macroVals[k] = v;
        }
        this.lastKnobSent[k] = now;
        changed = true;
      }
    }
    if (!changed) return;
    this.knobHistory = [...this.knobHistory.filter((h) => now - h.t < KNOB_MEMORY_MS), { t: now, vals: before }];
    this.setLive({ knobs: this.handKnobs(a.layer) });
  }

  /** Undo what a modifier's move did to the knobs while its sign was held. */
  private rewindKnobs(start: number) {
    const then = this.knobHistory.find((h) => h.t >= start)?.vals;
    this.knobHistory = [];
    const layer = this.knobAnchor?.layer;
    if (then && layer) this.layers.turnKnob(layer, then[NEWEST_LAYER]);
    then?.slice(0, NEWEST_LAYER).forEach((v, k) => v !== this.macroVals[k] && this.setMacro(k, v));
  }

  private releaseKnobs() {
    if (!this.knobAnchor) return;
    this.knobAnchor = null; // latch: values stay where they are
    this.set({ knobLive: false });
  }

  // ================= vocabularies and signs =================

  get vocabulary(): V.Vocabulary {
    const s = this.state;
    return V.findVocabulary(s.library, s.activeId) ?? V.mainVocabulary(s.library);
  }
  get signs(): Sign[] {
    return this.vocabulary.signs;
  }
  restSign(): Sign {
    return this.signs.find((s) => s.id === REST_ID)!;
  }
  trained(): Sign[] {
    return this.signs.filter((s) => s.id !== REST_ID && sampleCount(s) > 0);
  }

  commitLibrary(library: V.Library, activeId = this.state.activeId) {
    const active = V.findVocabulary(library, activeId) ?? V.mainVocabulary(library);
    this.set({ library, activeId: active.id });
    this.classifier.setSigns(active.signs);
    this.moves.setSigns(active.signs);
    this.unsaved = library;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => void this.saveLibrary(), 250);
  }

  private async saveLibrary(): Promise<boolean> {
    clearTimeout(this.saveTimer);
    const library = this.unsaved;
    this.unsaved = null;
    try {
      if (library) await kvSet(LIBRARY_KEY, library);
      this.solved("save");
      return true;
    } catch (e) {
      this.setStatus(`Could not save signs: ${(e as Error).message}`, true);
      this.problem({ id: "save", level: "later", text: "Your signs couldn't be saved", fix: "Use Save file in Train before closing this page, or the latest changes are lost." });
      return false;
    }
  }

  // ================= what an account keeps (./account.ts) =================

  /** Nobody is playing, recording or setting up, so what is saved may change. */
  get free(): boolean {
    const { mode, phase } = this.state;
    return !(mode === "play" && phase !== "idle") && !this.recording && !this.soundcheck.isOpen && !this.state.firstRun && !this.playing();
  }

  saved(): Saved {
    const { library, sections, keptParts, settings } = this.state;
    return { library, sections, parts: keptParts, settings };
  }

  async storeSaved() {
    if (!(await this.saveLibrary())) throw new Error("this browser couldn't store your signs");
  }

  /** Takes effect at once; resolves when it is stored. */
  async replaceSaved({ library, sections, parts, settings }: Saved) {
    const now = this.saved();
    if (settings !== now.settings) this.updateSettings(settings);
    if (sections !== now.sections) this.sections.set([...sections]);
    if (parts !== now.parts) this.setKeptParts([...parts]);
    if (library !== now.library) {
      this.keeper.keep(now.library); // in case something was deleted on the other computer
      this.commitLibrary(library);
      if (!this.signs.some((s) => s.id === this.state.selectedSignId)) this.set({ selectedSignId: null });
    }
    await this.storeSaved();
  }

  /** Save the active vocabulary's signs after a change. */
  private commitSigns(signs: Sign[] = this.signs) {
    this.commitLibrary(V.setSigns(this.state.library, this.state.activeId, [...signs]));
  }

  selectSign(id: string | null) {
    this.set({ selectedSignId: id });
  }

  newSign() {
    const user = this.signs.filter((s) => !isBuiltIn(s.id));
    const used = new Set(user.map((s) => JSON.stringify(s.intent)));
    // The key's own chords first (I, ii, iii ...), then everything else.
    const order = [...INTENT_CHOICES.filter((c) => c.intent.type === "SET_CHORD"), ...INTENT_CHOICES.filter((c) => c.intent.type !== "SET_CHORD")];
    const free = order.find((c) => !used.has(JSON.stringify(c.intent))) ?? order[0];
    let n = user.length + 1;
    while (findSign(this.signs, `Sign ${n}`)) n++; // one that was deleted may have left a gap
    return this.addSign({ id: newId("s"), name: `Sign ${n}`, intent: free.intent, variants: [blankVariant()] });
  }

  private addSign(sign: Sign): string {
    this.commitSigns([...this.signs, sign]);
    this.set({ selectedSignId: sign.id });
    return sign.id;
  }

  /** A suggested sign, named and with its action filled in. It does nothing until it is recorded. */
  addSuggested(id: string) {
    const suggestion = SUGGESTIONS.find((s) => s.id === id);
    if (!suggestion) return;
    const there = existingFor(suggestion, this.signs);
    if (there) return this.selectSign(there.id);
    this.addSign(suggestedSign(suggestion, this.sections.all()));
  }

  updateSign(id: string, patch: Partial<Pick<Sign, "name" | "intent">>) {
    this.commitSigns(this.signs.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }

  /** Throws if another sign has that name. */
  renameSign(id: string, name: string) {
    this.commitSigns(renameSign(this.signs, id, name));
  }

  /** Do something that removes signs or recordings, and offer to take it back. */
  private removing(text: string, remove: () => void) {
    const before = this.state.library;
    remove();
    this.keeper.removed(text, before, this.state.library);
  }

  /** The built-in ones ("just playing", "Stop") can't be deleted, only cleared. */
  deleteSign(id: string) {
    const sign = this.signs.find((s) => s.id === id);
    if (!sign || isBuiltIn(id)) return;
    if (this.recording?.sign.id === id) this.finishRecording(false);
    const shared = sign.modifiers?.some((m) => m.takes.length && m.shared && canShare(m.change));
    this.removing(`Deleted “${sign.name}”.${shared ? " Its modifiers no longer work on your other signs." : ""}`, () => this.commitSigns(this.signs.filter((s) => s.id !== id)));
    if (this.state.selectedSignId === id) this.set({ selectedSignId: null });
  }

  clearVariant(signId: string, variantId: string) {
    this.removing(`Cleared a recording of “${this.signName(signId)}”.`, () => this.replaceVariant(signId, variantId, (v) => ({ id: v.id, samples: [] })));
  }

  private signName(id: string): string {
    return this.signs.find((s) => s.id === id)?.name ?? "a sign";
  }

  /** Put back what was removed by hand; everything done since stays. */
  undoRemoval(id: number) {
    this.keeper.undo(id);
  }

  dismissRemoval(id: number) {
    this.keeper.dismiss(id);
  }

  /** Go back to an earlier version of all signs. The version until now is kept too. */
  restoreSigns(versionId: string) {
    if (this.recording) this.finishRecording(false);
    if (!this.keeper.restore(versionId)) return;
    this.set({ selectedSignId: null });
    this.gate.reset();
    this.moves.reset();
  }

  /** "Not now" to the reminder to save the signs to a file. */
  skipFileReminder() {
    this.keeper.inFile(this.signs);
  }

  /** The print window holds up the page, and with it the music: stop that first. */
  printCheatSheet() {
    this.panic();
    window.print();
  }

  private replaceVariant(signId: string, variantId: string, fn: (v: Variant) => Variant) {
    this.commitSigns(this.signs.map((s) => (s.id === signId ? { ...s, variants: s.variants.map((v) => (v.id === variantId ? fn(v) : v)) } : s)));
  }

  /** How well a sign that moves works: recognized, set off by drumming, starts on another sign, looks like another. */
  checkMovement(signId: string, variantId: string) {
    const sign = this.signs.find((s) => s.id === signId);
    const i = sign?.variants.findIndex((v) => v.id === variantId) ?? -1;
    return sign && i >= 0 ? this.moves.check(sign, i, this.classifier) : null;
  }

  removeVariant(signId: string, variantId: string) {
    this.removing(`Removed one way to make “${this.signName(signId)}”.`, () => this.commitSigns(this.signs.map((s) => (s.id === signId && s.variants.length > 1 ? { ...s, variants: s.variants.filter((v) => v.id !== variantId) } : s))));
  }

  /** A synonym ("another way to make this sign" on screen). Recording starts right away. */
  addSynonym(signId: string) {
    const sign = this.signs.find((s) => s.id === signId);
    if (!sign) return;
    let v = sign.variants.find((x) => !sampleCount({ ...sign, variants: [x] }));
    if (!v) {
      v = blankVariant();
      this.commitSigns(this.signs.map((s) => (s.id === signId ? { ...s, variants: [...s.variants, v!] } : s)));
    }
    this.set({ selectedSignId: signId });
    this.startRecording(signId, v.id);
  }

  /** A modifier: a move that starts from this sign and changes what it does. Recorded once its meaning is picked. */
  addModifier(signId: string, change?: Change) {
    const sign = this.signs.find((s) => s.id === signId);
    const modifier = sign && newModifier(this.signs, sign, change);
    if (!modifier) return;
    this.commitSigns(this.signs.map((s) => (s === sign ? { ...s, modifiers: [...(s.modifiers ?? []), modifier] } : s)));
    this.showModifier(signId, modifier.id);
  }

  /** Bring a modifier's row into view in Train. */
  showModifier(signId: string, modifierId: string) {
    this.set({ selectedSignId: signId, shownModifier: { id: modifierId } });
  }

  updateModifier(signId: string, modifierId: string, patch: Partial<Omit<Modifier, "id">>) {
    this.commitSigns(this.signs.map((s) => (s.id === signId ? { ...s, modifiers: s.modifiers?.map((m) => (m.id === modifierId ? { ...m, ...patch } : m)) } : s)));
  }

  removeModifier(signId: string, modifierId: string) {
    this.commitSigns(this.signs.map((s) => (s.id === signId ? { ...s, modifiers: s.modifiers?.filter((m) => m.id !== modifierId) } : s)));
  }

  /** By hand, with Undo on screen. What Kazoo takes off, "Kazoo, undo" brings back. */
  deleteModifier(signId: string, modifierId: string) {
    this.removing(`Removed a modifier from “${this.signName(signId)}”.`, () => this.removeModifier(signId, modifierId));
  }

  clearModifier(signId: string, modifierId: string) {
    this.removing(`Cleared the recording of a modifier on “${this.signName(signId)}”.`, () => this.updateModifier(signId, modifierId, { takes: [], leaving: [] }));
  }

  checkModifier(signId: string, modifierId: string) {
    const sign = this.signs.find((s) => s.id === signId);
    return sign ? this.moves.checkModifier(sign, modifierId, this.classifier) : null;
  }

  useVocabulary(id: string) {
    if (this.recording) this.finishRecording(false);
    this.commitLibrary(this.state.library, id);
    this.set({ selectedSignId: null });
    this.gate.reset();
    this.moves.reset();
    this.info(`Using the sign set "${this.vocabulary.name}".`);
  }

  createVocabulary(name: string, copyCurrent: boolean) {
    const r = V.addVocabulary(this.state.library, name, copyCurrent ? this.vocabulary : undefined);
    this.commitLibrary(r.lib);
    this.useVocabulary(r.id);
  }

  renameVocabulary(id: string, name: string) {
    this.commitLibrary(V.renameVocabulary(this.state.library, id, name));
  }

  setMainVocabulary(id: string) {
    this.commitLibrary(V.setMain(this.state.library, id));
  }

  deleteVocabulary(id: string) {
    const lib = V.deleteVocabulary(this.state.library, id);
    const wasActive = id === this.state.activeId;
    if (wasActive && this.recording) this.finishRecording(false);
    this.removing(`Deleted the sign set “${V.findVocabulary(this.state.library, id)?.name}”.`, () => this.commitLibrary(lib, wasActive ? lib.mainId : this.state.activeId));
    if (wasActive) this.set({ selectedSignId: null });
  }

  clearAllSigns() {
    if (this.recording) this.finishRecording(false);
    this.removing(`Deleted every sign in “${this.vocabulary.name}”.`, () => this.commitLibrary(V.clearSigns(this.state.library, this.state.activeId)));
    this.set({ selectedSignId: null });
  }

  exportVocabulary() {
    const v = this.vocabulary;
    const blob = new Blob([JSON.stringify(V.toFile(v))], { type: "application/json" });
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `bandmate-${v.name.replace(/[^\w-]+/g, "-").toLowerCase()}.json` });
    a.click();
    URL.revokeObjectURL(a.href);
    this.keeper.inFile(v.signs);
    this.soundcheck.savedToFile(v);
  }

  /** Load a file as a new vocabulary, and switch to it. */
  async importVocabulary(file: File) {
    try {
      const json = JSON.parse(await file.text());
      const { signs, reRecord } = V.parseSigns(json);
      const r = V.addVocabulary(this.state.library, json.name ?? file.name.replace(/\.json$/i, ""));
      this.commitLibrary(V.setSigns(r.lib, r.id, signs));
      this.useVocabulary(r.id);
      this.info(`Loaded ${signs.length - 1} signs from ${file.name}${reRecord ? " (old format: names and actions only, please record them again)" : ""}.`);
    } catch (e) {
      this.setStatus(`Could not load ${file.name}: ${(e as Error).message}`, true);
    }
  }

  // ================= guided recording =================

  private canRecord(): boolean {
    if (this.recording) return false;
    if (this.vision.ready && this.cameraOk) return true;
    this.setStatus("Start the camera first (button at the top), then record.", true);
    return false;
  }

  get isRecording() {
    return !!this.recording;
  }

  private record(recorder: Recorder, now: number) {
    this.training.recordingStarted();
    this.recording = new HandsFree(recorder, now);
  }

  /** `quick`: only one short step, for a first sign. `replace`: the new recording takes the place of the old one, once it's done. */
  startRecording(signId: string, variantId: string, { quick = false, replace = false } = {}) {
    if (!this.canRecord()) return;
    const sign = this.signs.find((s) => s.id === signId);
    const found = sign?.variants.find((v) => v.id === variantId);
    if (!sign || !found) return;
    const variant = replace ? { id: found.id, samples: [] } : found;
    if (this.state.mode !== "train") this.setMode("train");
    const { instrument } = this.settings;
    const knobs = { height: HAND_KNOBS[this.settings.heightKnob], tilt: HAND_KNOBS[this.settings.tiltKnob] };
    const phases = phasesFor(sign, instrument, knobs);
    const now = performance.now();
    // A first recording finds out whether the sign moves; after that, "record more" knows.
    if (quick) this.record(new RecordingSession(sign, variant, firstSignPhases(), now), now);
    else if (sign.id !== REST_ID && !variant.samples.length && !variant.takes?.length) this.record(new SignRecordingSession(sign, variant, phases, instrument, now), now);
    else if (isMovement(variant)) this.record(new MovementRecordingSession(sign, variant, movementSteps(sign.name, instrument), now), now);
    else this.record(new RecordingSession(sign, variant, phases, now), now);
  }

  startModifierRecording(signId: string, modifierId: string) {
    if (!this.canRecord()) return;
    const sign = this.signs.find((s) => s.id === signId);
    const modifier = sign?.modifiers?.find((m) => m.id === modifierId);
    if (!sign || !modifier) return;
    if (!sampleCount(sign)) {
      this.setStatus(`Record "${sign.name}" first: a modifier starts from it.`, true);
      return;
    }
    if (this.state.mode !== "train") this.setMode("train");
    const now = performance.now();
    this.record(new ModifierRecordingSession(sign, modifier, modifierSteps(sign.name, isMovement(sign.variants[0]), this.settings.instrument), now), now);
  }

  /** Record hands making signs on cue, to see how well the signs are recognized. */
  startHandsTest(plan: TestPlan) {
    if (!this.video || !this.canRecord()) return;
    if (this.state.mode !== "train") this.setMode("train");
    this.set({ settingsOpen: false });
    const { dwell, strict, motion, bothHands } = this.settings;
    const camera = { width: this.video.videoWidth, height: this.video.videoHeight };
    const now = performance.now();
    this.record(new HandsTestSession(plan, { signs: this.signs, settings: { dwell, strict, motion, bothHands }, camera, recordedAt: new Date().toISOString() }, now), now);
  }

  skipRecordingStep() {
    if (!this.recording) return;
    this.recording.next(performance.now());
    if (this.recording.done) this.finishRecording(true);
  }

  cancelRecording() {
    if (this.recording) this.finishRecording(false);
  }

  private finishRecording(keep: boolean) {
    const r = this.recording;
    if (!r) return;
    this.recording = null;
    this.set({ recording: null });
    const got = keep ? r.result() : null;
    if (!got) this.training.recordingCancelled();
    if (got) {
      this.info(got.message);
      if ("hands" in got) {
        this.set({ settingsOpen: true }); // where the answer shows
        void this.diagnostics.testHands(got.hands);
        return;
      }
      this.keeper.recorded(r.sign.id);
      if ("modifier" in got) {
        const { id, takes, leaving } = got.modifier;
        this.updateModifier(r.sign.id, id, { takes, leaving });
        this.checkModifier(r.sign.id, id)?.advice.forEach((a) => this.info(a));
      } else {
        this.replaceVariant(r.sign.id, got.variant.id, () => got.variant);
        if (isMovement(got.variant)) this.checkMovement(r.sign.id, got.variant.id)?.advice.forEach((a) => this.info(a));
        this.training.recorded(r.sign.id, got.variant.id);
      }
    } else if (r.recorder instanceof HandsTestSession) this.info("The test was cancelled.");
    else if (keep) this.info(`Nothing was recorded for "${r.sign.name}": was your hand in view?`);
    else this.info(`Recording of "${r.sign.name}" cancelled.`);
  }

  // ================= mode, keys, log, chat =================

  setMode(mode: Mode) {
    if (mode === "play" && this.recording) this.finishRecording(false);
    if (mode === "play") this.training.closeCheck();
    this.soundcheck.close();
    this.gate.reset();
    this.moves.reset();
    this.set({ mode });
  }

  showSettings(settingsOpen: boolean) {
    this.set({ settingsOpen });
  }

  /** Whether actions show between the notes in the MIDI log. */
  showActions(showIntents: boolean) {
    this.set({ showIntents });
  }

  showDetails(detailsOpen: boolean) {
    this.set({ detailsOpen });
  }

  handleKey(e: KeyboardEvent): boolean {
    // Esc works wherever the keyboard focus is: it is the emergency stop.
    if (e.key === "Escape") {
      if (this.footSwitches.cancel()) return true;
      if (this.recording) this.cancelRecording();
      else if (this.state.settingsOpen) this.set({ settingsOpen: false });
      else {
        this.training.closeCheck();
        this.panic();
      }
      return true;
    }
    if (this.footSwitches.key(e, true)) return true;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return false;
    const k = e.key.toLowerCase();
    if (this.recording) {
      if (k !== "s") return false;
      this.skipRecordingStep();
      return true;
    }
    if (e.key >= "1" && e.key <= "7") this.perform({ type: "SET_CHORD", degree: Number(e.key) - 1 }, `key ${e.key}`);
    else if (e.key === "0") this.perform({ type: "CHORD_OFF" }, "key 0");
    else if (k === "d") this.perform({ type: "DRONE_TOGGLE" }, "key D");
    else if (k === "l" && !e.repeat) this.perform({ type: "LOOP_THAT" }, "key L");
    else if (k === "v" && !e.repeat) this.toggleListening();
    else if (k === "k") {
      if (!e.repeat) this.pressToTalk("key");
    } else if (k === "t" && !e.repeat) this.tap();
    else if (k === "h" && !e.repeat) this.diagnostics.showNumbers();
    else return false;
    return true;
  }

  handleKeyUp(e: KeyboardEvent) {
    this.footSwitches.key(e, false);
    if (e.key.toLowerCase() === "k") this.releaseToTalk("key");
  }

  /** The window lost the keyboard: no key will be seen coming up. A foot switch still will. */
  handleBlur() {
    this.footSwitches.keyboardGone();
    this.releaseToTalk("key");
  }

  info(text: string) {
    this.diagnostics.note("note", text);
    this.log({ kind: "info", text });
  }

  setStatus(text: string, error = false) {
    if (error) this.diagnostics.note("problem", text);
    this.set({ status: { text, error } });
  }

  /** Entries pile up in a ring and reach React a few times a second, and not at all while the window is hidden. */
  private log(e: Omit<LogEntry, "id" | "t">) {
    this.logRing.push({ ...e, id: ++this.logId, t: ((performance.now() - this.t0) / 1000).toFixed(2).padStart(7) });
    this.logTimer ??= setTimeout(() => this.publishLog(), LOG_PUBLISH_MS);
  }

  private publishLog() {
    clearTimeout(this.logTimer);
    this.logTimer = undefined;
    if (!document.hidden) this.set({ log: this.logRing.newestFirst() });
  }

  clearLog() {
    this.logRing.clear();
    this.set({ log: [] });
  }

  private showCaption(you: string, text: string, ms = 3500) {
    this.set({ caption: { id: ++this.messageId, you, text } });
    clearTimeout(this.captionTimer);
    if (ms) this.captionTimer = setTimeout(() => this.set({ caption: null }), ms);
  }

  // ================= Kazoo =================

  /** `source`: a sentence that was typed, or one that was heard. */
  ask(text: string, source: "typed" | "voice" = "typed") {
    this.request = text;
    this.askedAt = performance.now();
    this.kazooLog("command", text);
    this.lastHeard = `“${text}”`;
    this.confirmPending = false; // a newer command: an older "✓ now playing" would talk over its answer
    this.beforeRequest = null;
    const run = newRun(source);
    void this.assistant.ask(text, run).then(() => {
      const before = this.beforeRequest;
      if (!run.did.length || !before || run.did.includes("undo")) return; // an undo is not itself undoable
      const change = undoFor(before, this.snapshot(), run);
      if (change) this.undoStack = [...this.undoStack, { ...change, request: text }].slice(-20);
    });
  }

  /** The sign that was shown while the latest request was spoken. */
  shownSign(): Sign | undefined {
    if (!this.shown || this.askedAt - this.shown.at > SHOWN_MS) return undefined;
    return this.signs.find((s) => s.id === this.shown!.sign && s.id !== REST_ID);
  }

  private snapshot(): Snapshot {
    const { mode, settingsOpen, showIntents, activeId } = this.state;
    return {
      music: {
        macros: [...this.macroVals],
        chord: this.progression.current ? null : this.engine.nextChord, // a progression moves the chord by itself
        progression: this.progression.current,
        drone: this.droneOn,
        rhythms: this.player.list(),
        parts: this.player.parts(),
        levels: { ...this.player.levels },
        loop: this.loops.layers,
      },
      signs: this.vocabularies().flatMap((v) => v.signs.map(({ id, name, aliases, intent, modifiers }) => ({ set: v.id, id, name, aliases, intent, modifiers }))),
      view: { mode, settingsOpen, showIntents },
      signSet: activeId,
      kept: this.keptParts(),
      sections: this.sections.all(),
    };
  }

  /** Put back what the last Kazoo command changed, and only that. Called by Kazoo's "undo" action. */
  undoKazoo(): string {
    const u = this.undoStack.pop();
    if (!u) return "nothing to undo";
    this.lessons.undone(u.request);
    const said: string[] = [];
    if (u.settings.length) {
      const { patch, reply } = putBack(u.settings, this.settings);
      this.updateSettings(patch);
      said.push(reply);
    }
    if (u.planned === "silence") said.push(this.arranger.undoSilence());
    if (u.planned === "ramp") this.arranger.stopRamp();
    if (u.music && this.restoreMusic(u.music)) said.push("the music is back the way it was");
    if (u.signSet && this.state.activeId === u.signSet.new && this.vocabularies().some((v) => v.id === u.signSet!.old)) {
      this.useVocabulary(u.signSet.old);
      said.push(`using the ${this.vocabulary.name} signs again`);
    }
    for (const change of u.signs) {
      const set = V.findVocabulary(this.state.library, change.old.set); // maybe not the one in use now
      const back = set && signBack(set.signs, change);
      if (!back) continue;
      this.commitLibrary(V.setSigns(this.state.library, set.id, set.signs.map((x) => (x.id === back.sign.id ? back.sign : x))));
      said.push(set.id === this.state.activeId ? back.said : `in the ${set.name} signs, ${back.said}`);
    }
    if (u.kept.length) {
      said.push(...u.kept.map(({ id, was }) => (was ? `the kept part is called "${was.name}" again` : `"${this.keptPart({ id })?.name}" is no longer kept`)));
      this.setKeptParts(asTheyWere(this.keptParts(), u.kept));
    }
    if (u.sections.length) {
      said.push(...u.sections.map(({ id, was }) => (was ? `section ${was.name} is back the way it was` : `section ${this.sections.all().find((s) => s.id === id)?.name} is no longer saved`)));
      this.sections.set(asTheyWere(this.sections.all(), u.sections));
    }
    if (u.view) {
      this.setMode(u.view.mode);
      this.set({ settingsOpen: u.view.settingsOpen, showIntents: u.view.showIntents });
      said.push("the screen is back the way it was");
    }
    said.push(...u.final.map((why) => `I can't undo that: ${why}`));
    if (u.music || u.settings.some((x) => x.control === "time_signature")) this.expectConfirmation();
    return said.filter(Boolean).join("; ") || "nothing to undo";
  }

  /** True if anything was different. */
  private restoreMusic(m: Music): boolean {
    const changed = !sameMusic(m, this.snapshot().music);
    this.paused = null;
    if (m.progression || !sameHeld(m.chord, this.engine.nextChord)) this.dropWaitingChord();
    m.macros.forEach((v, k) => v !== this.macroVals[k] && this.setMacro(k, v));
    Object.assign(this.player.levels, m.levels);
    if (m.progression) {
      if (!sameProgression(m.progression, this.progression.current)) this.playProgression(m.progression, "Kazoo undo");
    } else if (this.progression.current && m.chord === null) this.stopProgression("Kazoo undo");
    else if (this.progression.current || !sameHeld(m.chord, this.engine.chord)) this.runIntent(chordIntent(m.chord), "Kazoo undo");
    if (JSON.stringify(m.loop) !== JSON.stringify(this.loops.layers)) this.loops.play(m.loop);
    if (m.drone !== this.droneOn) this.runIntent({ type: "DRONE_TOGGLE" }, "Kazoo undo");
    for (const id of PATTERN_IDS) if (m.rhythms.includes(id) !== this.player.isOn(id)) this.runIntent({ type: "RHYTHM_TOGGLE", pattern: id }, "Kazoo undo");
    if (JSON.stringify(m.parts) !== JSON.stringify(this.player.parts())) {
      this.player.stopParts();
      m.parts.forEach((p) => this.player.startPart(p));
    }
    return changed;
  }

  /** A chord that hasn't landed yet never sounds; the one that sounds is the chord again. */
  private dropWaitingChord() {
    const { engine } = this;
    if (sameHeld(engine.nextChord, engine.chord)) return;
    engine.dropWaitingChords();
    this.chordIntent = engine.chord && chordIntent(engine.chord);
    this.next = null;
    this.renderNow();
  }

  /**
   * Always-on listening for "Kazoo, …" (setting `kazoo`). It starts with "Start camera + sound"
   * and runs until turned off; only what follows the name is acted on.
   */
  private syncListening() {
    const want = ((this.settings.kazoo && this.settings.micAsked) || this.talking) && this.started && !this.disposed;
    if (want && !this.stopListening) {
      this.setVoice("listening");
      this.stopListening = listen({
        onResult: (text, isFinal) => this.onSpeech(text, isFinal),
        onError: (message, fatal) => {
          if (fatal) this.stopListening = null;
          this.setVoice("error", message); // cleared by the next words heard
          this.kazooLog("error", message);
        },
      }, {
        hearing: this.settings.hearing,
        mic: this.settings.mic,
        phrases: this.expectedWords(),
        attentive: () => this.conversation.waiting || this.wake.attentive(performance.now()),
      });
      void this.findMics();
      this.info('Kazoo is listening: say "Kazoo, …" and then what you want.');
    } else if (!want && this.stopListening) {
      this.stopListening();
      this.stopListening = null;
      this.setVoice("off");
      if (this.state.phase !== "idle") this.info("Kazoo stopped listening.");
    }
  }

  private restartListening() {
    this.stopListening?.();
    this.stopListening = null;
    this.setVoice("off");
    this.syncListening();
  }

  private expectedWords(): string[] {
    const signs = this.signs.filter((s) => s.id !== REST_ID).map((s) => s.name);
    return ["Kazoo", ...EXAMPLES.map((x) => `Kazoo ${x}`), ...signs, "congas", "shaker", "drone", "arpeggio"];
  }

  /** The answer to "Want to talk to Kazoo?" */
  async answerMic(yes: boolean) {
    const canHear = hearingSupported().includes(this.settings.hearing);
    this.updateSettings({ micAsked: true, kazoo: yes && canHear });
    if (!yes || canHear) return;
    await this.setHearing("own");
    this.updateSettings({ kazoo: true });
  }

  /** Change what turns speech into words. It keeps the way it was until a download is done, and if that fails. */
  async setHearing(hearing: Hearing) {
    this.set({ hearingToCome: hearing === "browser" ? null : hearing });
    if (hearing !== "browser") {
      this.setStatus("Getting speech recognition for this computer (downloaded only the first time)…");
      try {
        await prepareHearing(hearing);
      } catch (e) {
        if (this.state.hearingToCome !== hearing) return;
        this.set({ hearingToCome: null });
        this.setStatus(`Kazoo's hearing stays as it was: ${(e as Error).message}.`, true);
        return;
      }
      if (this.state.hearingToCome !== hearing || this.disposed) return; // something else was chosen meanwhile
      this.set({ hearingToCome: null });
    }
    this.updateSettings({ hearing });
    this.setStatus(hearing === "browser" ? "Kazoo uses the browser's online speech recognition." : "Kazoo now listens on this computer: no audio is sent anywhere.");
  }

  /** The microphones to choose from. When the chosen one comes or goes, listening starts again with what is there. */
  async findMics() {
    const before = this.state.mics;
    const mics = await listMics();
    if (this.disposed) return;
    this.set({ mics });
    const there = (list: typeof mics) => list.some((m) => m.id === this.settings.mic);
    if (this.settings.mic && before.length && this.stopListening && there(before) !== there(mics)) this.restartListening();
  }

  /** Hold K or the foot switch: everything said is for Kazoo, no name needed. Works with listening off too. */
  pressToTalk(by: "key" | "switch") {
    if (this.talking || !this.started) return;
    this.talkingWith = by;
    this.talking = true;
    clearTimeout(this.talkTimer);
    clearTimeout(this.awakeTimer);
    this.wake.hold();
    this.syncListening();
    this.setVoice("awake");
  }

  releaseToTalk(by: "key" | "switch") {
    if (this.talkingWith !== by) return;
    this.talkingWith = null;
    // The recognizer settles a moment after the last word.
    const grace = 3000;
    const command = this.wake.release(performance.now() + grace);
    if (command) this.runSpoken(command);
    clearTimeout(this.talkTimer);
    this.talkTimer = setTimeout(() => {
      this.talking = false;
      this.syncListening();
      const late = this.wake.flush();
      if (late) this.runSpoken(late);
      if (this.state.voice === "awake") this.setVoice(this.stopListening ? "listening" : "off");
    }, grace);
  }

  /** Kazoo changed something that waits for the bar: call this so the caption confirms when it's playing. */
  expectConfirmation() {
    this.confirmPending = true;
  }

  private confirmIfLive(settled: boolean) {
    if (!this.confirmPending || !settled) return;
    this.confirmPending = false;
    const playing = this.player.list().map((id) => PATTERN_LABELS[id].toLowerCase());
    playing.push(...this.player.parts().map((p) => p.name));
    const loop = this.progression.current;
    if (loop) playing.push(`chords ${this.describeProgression(loop)}`);
    if (this.loops.layers.length) playing.push(this.loops.describe());
    const what = playing.length ? `${playing.join(" and ")} now playing in ${this.player.currentMeter}` : `stopped (${this.player.currentMeter})`;
    this.showCaption(this.lastHeard, `✓ ${what[0].toUpperCase()}${what.slice(1)}`, 6000);
    this.log({ kind: "ai", text: `✦ Kazoo: ✓ ${what}` });
    this.kazooLog("confirm", `✓ ${what}`);
  }

  /**
   * Kazoo's debug log: what it heard, what it made of it, what it did. Shown on the page and,
   * in development only, appended to app/logs/kazoo.log by the dev server.
   */
  private kazooLog(kind: KazooLogKind, text: string, part?: string) {
    this.diagnostics.kazoo(kind, text);
    const e = { id: ++this.kazooId, t: new Date().toLocaleTimeString([], { hour12: false }), kind, text, part };
    this.kazooEntries = [e, ...this.kazooEntries].slice(0, 200);
    this.kazooTimer ??= setTimeout(() => {
      this.kazooTimer = undefined;
      this.set({ kazooLog: this.kazooEntries });
    }, 150);
    if (import.meta.env.DEV) void fetch("/__kazoo-log", { method: "POST", body: JSON.stringify(e) }).catch(() => {});
  }

  private logCode(part: Part) {
    this.kazooLog("code", part.code, `${part.kind}: ${part.name}, ${part.meter}`);
  }

  clearKazooLog() {
    this.kazooEntries = [];
    this.set({ kazooLog: [] });
  }

  private setVoice(voice: AppState["voice"], voiceText = "") {
    clearTimeout(this.voiceTextTimer);
    this.set({ voice, voiceText });
    if (voice === "error") this.problem({ id: "mic", level: "later", text: "Kazoo can't hear you", fix: voiceText });
    else this.solved("mic");
  }

  private onSpeech(text: string, isFinal: boolean) {
    const words = text.trim();
    const ev = this.wake.feed(text, isFinal, performance.now());
    if (ev?.kind === "stopping" && this.stopTimer) return; // the same "stop" again: already counting
    clearTimeout(this.stopTimer); // more words came, or the sentence settled: that decides
    this.stopTimer = undefined;
    if (words) this.soundcheck.voiceHeard();
    if (isFinal && words) this.kazooLog("heard", words);
    if (!ev) {
      if (this.wake.waiting) this.waitForRest(); // still talking
      if (this.state.voice === "thinking") return;
      // Show what the microphone is picking up, so it's clear Kazoo can hear; it fades after a moment.
      const voice = this.state.voice === "awake" ? "awake" : "listening";
      this.setVoice(voice, words.length > 48 ? `…${words.slice(-48)}` : words);
      if (voice === "listening") this.voiceTextTimer = setTimeout(() => this.state.voice === "listening" && this.set({ voiceText: "" }), 2500);
      return;
    }
    clearTimeout(this.awakeTimer);
    if (ev.kind === "stopping") {
      this.setVoice("awake", words);
      this.stopTimer = setTimeout(() => {
        this.stopTimer = undefined;
        this.runSpoken(this.wake.stopNow());
      }, STOP_WAIT_MS);
      return;
    }
    if (ev.kind === "wake") {
      this.kazooLog("wake", "heard its name; listening for the command");
      this.setVoice("awake");
      this.awakeTimer = setTimeout(() => this.stopWaiting(), this.wake.windowMs);
      return;
    }
    if (ev.kind === "more") {
      this.kazooLog("wake", ev.text ? `waiting for the rest of "${ev.text}"` : "never mind: dropped it");
      if (!ev.text) return this.stopWaiting();
      this.setVoice("awake", `${ev.text}…`);
      this.waitForRest();
      return;
    }
    this.runSpoken(ev.text);
  }

  private runSpoken(command: string) {
    this.setVoice("thinking", command);
    this.ask(command, "voice");
  }

  /** Half a command was heard: if nothing follows, go with that. While K is held, letting go ends it. */
  private waitForRest() {
    clearTimeout(this.awakeTimer);
    if (this.talking) return;
    this.awakeTimer = setTimeout(() => {
      const command = this.wake.flush();
      if (command) this.runSpoken(command);
    }, REST_MS);
  }

  private stopWaiting() {
    if (this.state.voice === "awake") this.setVoice(this.stopListening ? "listening" : "off");
  }

  toggleListening() {
    this.controls.run([{ do: "toggle", control: "kazoo_listening" }], "screen");
  }

  // ================= camera + hand tracking, with recovery =================

  private problem(p: Problem) {
    const problems = withProblem(this.state.problems, p);
    if (problems !== this.state.problems) this.set({ problems });
  }

  private solved(id: ProblemId) {
    const problems = withoutProblem(this.state.problems, id);
    if (problems !== this.state.problems) this.set({ problems });
  }

  private async loadModel() {
    while (!this.vision.ready && !this.disposed) {
      try {
        this.setStatus("Loading the hand model…");
        await this.vision.load();
        this.solved("tracking");
      } catch (e) {
        console.error(e);
        this.problem({ id: "tracking", level: "serious", text: "Hand tracking didn't load. Retrying.", fix: "It needs the internet the first time. The keys and test buttons still make sound." });
        await new Promise((r) => setTimeout(r, 5000));
      }
    }
  }

  private async startCamera(): Promise<boolean> {
    clearTimeout(this.retryTimer);
    const video = this.video;
    if (!video || this.disposed) return false;
    try {
      await openCamera(video, () => this.cameraLost("The camera was disconnected."));
      if (this.disposed) {
        closeCamera(video);
        return false;
      }
      if (this.canvas) {
        this.canvas.width = video.videoWidth;
        this.canvas.height = video.videoHeight;
      }
      this.cameraOk = true;
      this.lastFrameAt = performance.now();
      this.diagnostics.monitor.watchFrom(this.lastFrameAt);
      const wasLost = this.state.phase === "running";
      this.solved("camera");
      this.set({ phase: "running" });
      this.training.cameraReady();
      if (wasLost) this.backInSight("Camera back");
      void this.screenAwake.hold();
      this.setStatus(`Camera on: ${video.videoWidth}×${video.videoHeight}. Keys sound: ${this.synth.keysKind}.`);
      if (!this.looping) {
        this.looping = true;
        this.frameRequest = requestAnimationFrame(this.loop);
      }
      return true;
    } catch (e) {
      console.warn(e);
      const [text, sub] = describeCameraError(e);
      this.problem({ id: "camera", level: "serious", text, fix: sub });
      this.retryTimer = setTimeout(() => void this.startCamera(), 3000);
      return false;
    }
  }

  private cameraLost(reason: string) {
    if (!this.cameraOk) return;
    this.cameraOk = false;
    this.info(reason);
    this.problem({ id: "camera", level: "serious", text: "Camera lost. Reconnecting.", fix: `${reason} Beats and loops carry on.` });
    this.releaseHeld();
    this.releaseKnobs();
    if (this.recording) this.finishRecording(false);
    this.retryTimer = setTimeout(() => void this.startCamera(), 1500);
  }

  private readonly loop = () => {
    const now = performance.now();
    if (now - this.lastDrawAt > PAGE_STALL_MS) this.lastFrameAt = now; // pictures may have come while the page wasn't drawn
    this.lastDrawAt = now;
    try {
      this.frame();
    } catch (e) {
      this.visionFailed(e);
    }
    this.frameRequest = requestAnimationFrame(this.loop);
  };

  private visionFailed(e: unknown) {
    console.error(e);
    this.diagnostics.note("problem", `Hand tracking: ${(e as Error).message}`);
    this.problem({ id: "tracking", level: "serious", text: "Hand tracking stopped. Restarting.", fix: (e as Error).message });
    this.releaseHeld();
    this.vision.reset();
    void this.loadModel().then(() => this.backInSight("Hand signs are back"));
  }

  /** Send a new camera picture to hand tracking, unless the last one is still being looked at. */
  private frame() {
    const video = this.video;
    if (!this.vision.ready || !this.cameraOk || !video || video.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = video.currentTime;
    const now = performance.now();
    this.lastFrameAt = now; // the camera is alive, however long hand tracking takes
    this.diagnostics.monitor.picture(now);
    if (this.detecting) return this.diagnostics.monitor.skipped(now);
    this.detecting = true;
    this.vision
      .detect(video, now)
      .then((readings) => {
        this.diagnostics.tracked(now);
        this.onHands(readings, video, now);
      })
      .catch((e) => this.visionFailed(e))
      .finally(() => (this.detecting = false));
  }

  private onHands(readings: HandReading[], video: HTMLVideoElement, now: number) {
    const { bothHands, motion, signZone, zoneLine } = this.settings;
    const line = signZone && !this.recording ? zoneLine / 100 : null; // teaching works anywhere
    const seen = this.reader.read(readings, video.videoWidth / video.videoHeight, now, { bothHands, motion, line, listen: !this.recording });
    const { inView, hands, ignored, moved } = seen;
    // "Just playing" learns from every hand: either one may be the closest while drumming.
    const everyHand = this.recording?.sign.id === REST_ID;
    this.draw(everyHand ? inView : hands.flatMap((h) => (h.other ? [h, h.other] : [h])), line, ignored);
    const mode = this.state.mode;
    const playing = mode === "play" && !this.soundcheck.isOpen;

    if (this.recording) {
      this.publishRecording(this.recording.tick(now, everyHand ? withBoth(inView, hands) : hands));
      if (this.recording.done) this.finishRecording(true);
    }

    let key: string | null = null;
    let name = hands.length ? "" : ignored.length ? "below the line" : "no hand";
    let detail = "";
    let steering: Hand | null = null;
    if (hands.length && !this.trained().length) name = "hand (no signs taught yet)";
    else if (moved) {
      name = movedName(moved);
      detail = moved.kind === "modifier" ? "" : describeIntent(moved.sign.intent);
    } else if (seen.best || seen.closest || seen.anyMoving) {
      if (seen.best) {
        const { match, hand } = seen.best;
        key = match.sign!.id;
        steering = hand;
        name = match.sign!.name + (match.variant > 0 ? ` (${shapeName(match.variant).toLowerCase()})` : "");
        detail = describeIntent(match.sign!.intent);
      } else name = seen.anyRest ? this.restSign().name : seen.anyMoving ? "moving" : "?";
      const { closest } = seen;
      if (mode === "train" && closest?.best) detail = `closest: ${closest.best.name}, distance ${closest.distance.toFixed(2)} / limit ${closest.limit.toFixed(2)}`;
      if (mode === "train") detail = [detail, this.moves.closestText()].filter(Boolean).join(" · ");
    } else if (hands.length) name = seen.muted ? seen.muted.sign!.name : "moving";

    const g = seen.held;
    const progress = key ? g.progress : 0;
    if (key && progress >= 1) this.shown = { sign: key, at: now };
    else if (moved) this.shown = { sign: moved.sign.id, at: now };
    const hud = this.state.hud;
    if (hud.sign !== name || hud.candidate !== g.candidate || hud.fired !== this.gate.lastFired) {
      this.set({ hud: { sign: name, candidate: g.candidate, fired: this.gate.lastFired } });
    }
    this.setLive({ progress, full: !!key && progress >= 1, detail });

    // Just after a recording: did the sign that was shown work?
    if (!this.recording) {
      const firedNow = g.fired ?? (moved?.kind === "sign" ? moved.sign.id : null);
      this.training.look(now, { hand: hands.length > 0, sign: key ?? (seen.anyRest ? REST_ID : null), fired: firedNow });
    }

    if (g.fired) {
      const sign = this.signs.find((s) => s.id === g.fired);
      if (this.state.signCheck?.stage !== "drop") this.set({ fireCount: this.state.fireCount + 1 }); // the hand still up from recording it
      if (this.soundcheck.isOpen) this.soundcheck.signShown(g.fired);
      if (playing && sign) {
        const { distance, limit } = seen.best!.match;
        this.diagnostics.note("sign", sign.name, { distance, limit });
        this.lastActed = { sign: sign.id, at: now, before: this.playing() };
        this.perform(sign.intent, sign.name);
      }
    }
    if (moved) {
      this.set({ fireCount: this.state.fireCount + 1 });
      if (this.soundcheck.isOpen) this.soundcheck.signShown(moved.sign.id);
      if (playing) {
        this.diagnostics.note("sign", movedName(moved), { distance: moved.distance, limit: moved.limit });
        if (moved.kind === "modifier") this.runModifier(moved);
        else {
          this.lastActed = { sign: moved.sign.id, at: now, before: this.playing() };
          this.perform(moved.sign.intent, moved.sign.name);
        }
      }
    }

    // Knobs: only while the sign that is playing is held.
    const held = steering && key === this.gate.lastFired ? this.signs.find((s) => s.id === key) : null;
    if (playing && held && steering && isContinuous(held.intent)) this.steerKnobs(held, steering.pose, now);
    else this.releaseKnobs();
  }

  /** The guide's text changes a few times per phase (React); its progress and count change every frame (live). */
  private publishRecording(view: RecordingView) {
    this.training.recordingShown(view);
    const { progress, count, countdown, ...step } = view;
    const shown = this.state.recording;
    if (!shown || (Object.keys(step) as (keyof RecordingStep)[]).some((k) => shown[k] !== step[k])) this.set({ recording: step });
    this.setLive({ recordingProgress: progress, recordingCount: count, recordingCountdown: countdown });
  }

  /** `line`: signs count above it. `ignored`: the hands below. */
  private draw(readings: HandReading[], line: number | null, ignored: HandReading[]) {
    const canvas = this.canvas;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const W = canvas.width;
    const H = canvas.height;
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    if (line !== null) {
      ctx.strokeStyle = "rgba(255,255,255,.6)";
      ctx.setLineDash([14, 12]);
      ctx.beginPath();
      ctx.moveTo(0, (1 - line) * H);
      ctx.lineTo(W, (1 - line) * H);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const { lm } of [...ignored, ...readings]) {
      const grey = ignored.some((h) => h.lm === lm);
      ctx.strokeStyle = grey ? "rgba(160,160,160,.5)" : this.recording?.capturing ? "rgba(255,90,90,.9)" : "rgba(124,196,255,.85)";
      for (const [a, b] of HAND_CONNECTIONS) {
        ctx.beginPath();
        ctx.moveTo(lm[a].x * W, lm[a].y * H);
        ctx.lineTo(lm[b].x * W, lm[b].y * H);
        ctx.stroke();
      }
      ctx.fillStyle = grey ? "rgba(160,160,160,.6)" : "#6fdc8c";
      for (const p of lm) {
        ctx.beginPath();
        ctx.arc(p.x * W, p.y * H, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  /** Measure the camera's picture. */
  brightness(measure: (video: HTMLVideoElement) => number | null): number | null {
    return this.cameraOk && this.video ? measure(this.video) : null;
  }

  /** Open the newer version that is waiting. Only before Start: never while playing. */
  async updateApp() {
    if (this.started) return;
    this.saveLibrary();
    if (!(await this.offline.update())) this.setStatus("Close the other Bandmate windows first, then update.", true);
  }

  /** For the health light. */
  healthFacts() {
    const { midiOut } = this.settings;
    return { running: this.state.phase === "running", cameraOk: this.cameraOk, trackingOk: this.vision.ready, hidden: document.hidden, dawWanted: !!midiOut, dawConnected: !!this.midiOut, soundOk: this.synth.ok };
  }

  /** What this session runs on, for the performance numbers and the diagnostics file. */
  setupFacts(): Record<string, unknown> {
    const { video } = this;
    return {
      "tracking runs on": this.vision.runsOn || "not loaded",
      "picture size": video?.videoWidth ? `${video.videoWidth}×${video.videoHeight}` : "off",
      clock: `${this.clock.following ? "Logic" : "the app's own"}, ${Math.round(this.clock.bpm)} BPM`,
      "MIDI out": this.midiOut?.name ?? "browser sound only",
      sound: this.synth.state,
    };
  }

  /** The MIDI log, oldest first. */
  midiLines(): string[] {
    return this.logRing.newestFirst().reverse().map((e) => [e.t, e.hex, e.text].filter(Boolean).join("  "));
  }

  get dawConnected() {
    return !!this.midiOut;
  }
}

const movedName = (m: MotionFired) => (m.kind === "modifier" ? `${m.sign.name}, ${describeChange(m.modifier.change)}` : m.sign.name);
const sameHeld = (a: HeldChord | null, b: HeldChord | null) => sameChord(a, b) && a?.change === b?.change;
const sentenceCase = (s: string) => s[0].toUpperCase() + s.slice(1);

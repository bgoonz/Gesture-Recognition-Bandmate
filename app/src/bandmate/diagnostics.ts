// Watches the app while it plays: the health light, the performance numbers, the rehearsal log,
// and tests of the signs on recorded hands. It only listens; nothing here can change the music.
import type { KazooLogKind } from "../core/ai/kazooLog";
import { HealthLight, healthProblem, judge, type Facts } from "../core/health/health";
import { PerformanceMonitor } from "../core/health/monitor";
import { StuckNotes } from "../core/health/notes";
import { withoutProblem, withProblem } from "../core/health/problems";
import { diagnosticsText, type Second } from "../core/health/report";
import { CHUNK, overheard, RehearsalLog, rehearsalText, type RehearsalEntry, type RehearsalKind } from "../core/log/rehearsal";
import { RingLog } from "../core/log/ringLog";
import { channelOf, type MidiSink } from "../core/midi/contract";
import { NoteLedger } from "../core/midi/noteLedger";
import { parseHands, type HandsFile } from "../core/replay/handsFile";
import { checkInBackground } from "../services/checkHands";
import { download, fileStamp } from "../services/download";
import { watchLongFrames } from "../services/longFrames";
import type { AiUse } from "../services/openrouter";
import { deleteRehearsal, readRehearsal, saveRehearsal } from "../services/rehearsals";
import { kvGet, kvSet } from "../services/storage";
import { useHealthStore } from "../state/health";
import { useAppStore } from "../state/store";
import type { Bandmate } from "./Bandmate";

const CHECK_MS = 1000;
/** Seconds of history that "Save diagnostics" has: ten minutes. */
const HISTORY = 600;
const SAVE_EVERY_MS = 5000;
const SAME_PROBLEM_MS = 10_000;
const LAST_TEST_KEY = "bandmate.handsTest.v1";
/** How Kazoo's log goes into the rehearsal log; the rest of it is only for debugging. */
const FROM_KAZOO: Partial<Record<KazooLogKind, RehearsalKind>> = { command: "asked", tool: "did", reply: "answer", error: "problem" };

const now = () => performance.now();

export class Diagnostics implements MidiSink {
  readonly monitor = new PerformanceMonitor();
  private readonly notes = new NoteLedger(now);
  private readonly stuck = new StuckNotes();
  private readonly light = new HealthLight();
  private readonly history = new RingLog<Second>(HISTORY);
  private rehearsal: RehearsalLog | null = null;
  private rehearsalId = "";
  private checking: ReturnType<typeof setInterval> | undefined;
  private saving: ReturnType<typeof setInterval> | undefined;
  private stopWatching: (() => void) | null = null;
  private saveFailed = false;
  private hands: HandsFile | null = null;
  private lastProblem = { text: "", at: -Infinity };

  constructor(private readonly app: Bandmate) {}

  /** "Start camera + sound" was pressed: a rehearsal begins. */
  begin() {
    if (this.rehearsal) return;
    const startedAt = Date.now();
    this.rehearsalId = startedAt.toString(36);
    this.rehearsal = new RehearsalLog({
      now: () => Date.now(),
      save: (index, entries) =>
        void saveRehearsal(this.rehearsalId, startedAt, index, entries, CHUNK).catch((e: Error) => {
          if (!this.saveFailed) this.app.info(`The rehearsal log can't be saved: ${e.message}`);
          this.saveFailed = true;
        }),
    });
    this.note("note", "Rehearsal started");
    this.stopWatching = watchLongFrames((ms) => this.monitor.longFrame(ms, now()));
    addEventListener("error", this.onError);
    addEventListener("unhandledrejection", this.onError);
    this.checking = setInterval(() => this.check(), CHECK_MS);
    this.saving = setInterval(() => this.rehearsal?.flush(), SAVE_EVERY_MS);
  }

  dispose() {
    this.rehearsal?.flush();
    this.stopWatching?.();
    clearInterval(this.checking);
    clearInterval(this.saving);
    removeEventListener("error", this.onError);
    removeEventListener("unhandledrejection", this.onError);
  }

  private readonly onError = (e: Event) => {
    const { message, reason } = e as ErrorEvent & PromiseRejectionEvent;
    this.note("problem", `Error in the app: ${message ?? (reason as Error)?.message ?? reason}`);
  };

  // ================= what the app reports =================

  /** Every MIDI message the app sends. */
  send(bytes: number[], at?: number) {
    this.monitor.sent(bytes, at, now());
    this.notes.send(bytes, at);
  }

  /** The window went out of view, or came back. */
  visible(yes: boolean) {
    if (yes) this.monitor.watchFrom(now());
    else this.rehearsal?.flush(); // the page may be closed next
  }

  tracked(from: number) {
    const to = now();
    this.monitor.tracked(to - from, to);
    if (!useHealthStore.getState().numbersOpen) return;
    // For a recording in the browser's own Performance panel, which keeps it after it is cleared here.
    performance.measure("hand tracking", { start: from, end: to });
    performance.clearMeasures("hand tracking");
  }

  note(kind: RehearsalKind, text: string, data?: Record<string, number>) {
    if (kind === "problem") {
      // The same thing going wrong on every note is one problem.
      const again = text === this.lastProblem.text && now() - this.lastProblem.at < SAME_PROBLEM_MS;
      this.lastProblem = { text, at: now() };
      if (again) return;
    }
    this.rehearsal?.add(kind, text, data);
  }

  /** A line of Kazoo's own log. */
  kazoo(kind: KazooLogKind, text: string) {
    if (kind === "heard") {
      const o = overheard(text);
      this.note(o.kind, o.text);
    } else if (FROM_KAZOO[kind]) this.note(FROM_KAZOO[kind], text);
  }

  readonly aiUsed = ({ model, ms, cost, promptTokens, answerTokens }: AiUse) => {
    const data = { seconds: ms / 1000, cost, promptTokens, answerTokens };
    this.note("ai", cost === undefined ? `${model}, cost not reported` : model, Object.fromEntries(Object.entries(data).filter((e): e is [string, number] => e[1] !== undefined)));
  };

  // ================= the light and the numbers =================

  private check() {
    const { app } = this;
    const t = now();
    const { held } = app.engine;
    const loop = app.loops.player.held;
    const stuckNotes = this.stuck.check(this.notes.sounding(t), { [channelOf("pad")]: [...held.pad, ...loop.pad], [channelOf("keys")]: [...held.keys, ...loop.keys], [channelOf("bass")]: [...held.bass, ...loop.bass], [channelOf("drone")]: held.drone }, t).length;
    const clockJitterMs = app.clock.following ? app.midiClock.jitterMs : null;
    const facts: Facts = { ...app.healthFacts(), stuckNotes, clockJitterMs };
    const stats = this.monitor.stats(t);
    const before = this.light.shown;
    const health = this.light.update(judge(facts, stats));
    if (health.level !== before.level || health.why !== before.why) {
      this.note("health", health.why ? `${health.level}: ${health.why}` : health.level);
      const problem = healthProblem(health);
      useAppStore.setState(({ problems }) => ({ problems: problem ? withProblem(problems, problem) : withoutProblem(problems, "health") }));
    }
    const heap = (performance as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize;
    const second: Second = { at: Date.now(), ...health, ...stats, stuckNotes, clockJitterMs, memoryMB: heap ? heap / 2 ** 20 : null };
    this.history.push(second);
    const shown = useHealthStore.getState();
    if (shown.health.level !== health.level || shown.health.why !== health.why) useHealthStore.setState({ health });
    if (shown.numbersOpen) useHealthStore.setState({ numbers: { ...second, setup: app.setupFacts() } });
  }

  showNumbers(open = !useHealthStore.getState().numbersOpen) {
    useHealthStore.setState({ numbersOpen: open });
  }

  /** Everything needed to work out later what went wrong, as a file. */
  async save() {
    this.rehearsal?.flush();
    const text = diagnosticsText({
      kind: "bandmate-diagnostics",
      version: 1,
      savedAt: new Date().toISOString(),
      browser: navigator.userAgent,
      setup: this.app.setupFacts(),
      settings: this.app.settings,
      seconds: this.history.newestFirst().reverse(),
      midi: this.app.midiLines(),
      rehearsal: this.rehearsal ? await readRehearsal(this.rehearsalId) : [],
    });
    download(`bandmate-diagnostics-${fileStamp()}.json`, text);
  }

  // ================= rehearsals =================

  async saveRehearsal(id: string) {
    if (id === this.rehearsalId) this.rehearsal?.flush();
    const entries: RehearsalEntry[] = await readRehearsal(id);
    download(`bandmate-rehearsal-${fileStamp(entries[0]?.at)}.txt`, rehearsalText(entries), "text/plain");
  }

  deleteRehearsal(id: string) {
    return deleteRehearsal(id);
  }

  isCurrent(id: string) {
    return id === this.rehearsalId;
  }

  // ================= testing the signs on recorded hands =================

  /** A test was just recorded, or opened from a file: keep it, and see how the signs do on it. */
  async testHands(file: HandsFile) {
    this.hands = file;
    useHealthStore.setState({ test: { recordedAt: file.recordedAt, report: null } });
    kvSet(LAST_TEST_KEY, file).catch((e: Error) => this.app.setStatus(`The test couldn't be kept in this browser (${e.message}). Save it to a file.`, true));
    try {
      const report = await checkInBackground(file);
      if (this.hands === file) useHealthStore.setState({ test: { recordedAt: file.recordedAt, report } });
    } catch (e) {
      this.app.setStatus(`The test couldn't be checked: ${(e as Error).message}`, true);
      if (this.hands === file) useHealthStore.setState({ test: null });
    }
  }

  /** The last test, from an earlier visit. */
  async loadLastTest() {
    if (this.hands) return;
    const file = await kvGet<HandsFile>(LAST_TEST_KEY).catch(() => undefined);
    if (file && !this.hands) await this.testHands(file);
  }

  async openTest(file: File) {
    try {
      await this.testHands(parseHands(JSON.parse(await file.text())));
    } catch (e) {
      this.app.setStatus(`Could not open ${file.name}: ${(e as Error).message}`, true);
    }
  }

  saveTest() {
    if (this.hands) download(`bandmate-hands-${fileStamp(Date.parse(this.hands.recordedAt))}.json`, JSON.stringify(this.hands));
  }
}

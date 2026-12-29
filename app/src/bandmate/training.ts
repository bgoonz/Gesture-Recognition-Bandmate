// Teaching signs, around the recording itself: the beeps and spoken prompts, "now show it to me"
// with the sign's real sound, and the first run that gets from nothing to a first chord.
import type { Playing } from "../core/music/playing";
import { describeIntent, type Intent } from "../core/intents/intents";
import { checkShape, clashAdvice, movementVerdict, verdictTitle, type Verdict } from "../core/signs/shapeCheck";
import { RecordingCues, type Cue } from "../core/signs/recordingCues";
import type { RecordingView } from "../core/signs/recording";
import { finalVerdict, ShowBack, type Seen } from "../core/signs/showBack";
import { isBuiltIn, isMovement, REST_ID, sampleCount, type Sign } from "../core/signs/types";
import { Prompter } from "../services/prompter";
import { loadJson, saveJson } from "../services/storage";
import { useAppStore, type FirstRunStep, type SignCheck } from "../state/store";
import type { Bandmate } from "./Bandmate";

const FIRST_RUN_KEY = "bandmate.firstRun.v1";
/** How long a sign's sound plays when it is shown after recording. */
const PREVIEW_MS = 3000;
const NOTHING: Playing = { chord: null, progression: null, drone: false, droneNote: null, rhythms: [], parts: [], loop: [] };

/** Actions that start a sound of their own. The rest stop, mute or switch something, so there is nothing to hear. */
const SOUNDS: ReadonlySet<Intent["type"]> = new Set(["SET_CHORD", "PLAY_CHORD", "PLAY_NOTES", "DRONE_NOTE", "DRONE_TOGGLE", "RHYTHM_TOGGLE", "PART_TOGGLE", "PROGRESSION_TOGGLE"]);

export class Training {
  private readonly prompter = new Prompter();
  private cues = new RecordingCues();
  private showBack: ShowBack | null = null;
  /** What was playing before a sign's sound was tried, and the timer that puts it back. */
  private preview: { was: Playing; timer: ReturnType<typeof setTimeout> } | null = null;

  constructor(private readonly app: Bandmate) {}

  private get check(): SignCheck | null {
    return useAppStore.getState().signCheck;
  }
  private setCheck(signCheck: SignCheck | null) {
    useAppStore.setState({ signCheck });
  }
  private prompt(...cues: Cue[]) {
    this.prompter.play(cues, this.app.settings.recordingPrompts);
  }

  dispose() {
    clearTimeout(this.preview?.timer);
    this.prompter.dispose();
  }

  // ----- while recording -----

  recordingStarted() {
    this.closeCheck();
    this.cues = new RecordingCues();
  }

  recordingShown(view: RecordingView) {
    this.prompt(...this.cues.next(view));
  }

  recordingCancelled() {
    this.prompter.hush();
  }

  // ----- "now show it to me" -----

  /** A sign was just recorded. */
  recorded(signId: string, variantId: string) {
    const sign = this.app.signs.find((s) => s.id === signId);
    if (!sign) return;
    if (signId === REST_ID) {
      const verdict = this.checkPlaying(sign);
      this.setCheck({ signId, variantId, stage: "heard", verdict });
      this.prompt({ tone: "end" }, { say: verdict.other ? verdictTitle(verdict) : "Got it" });
      if (this.firstRun === "playing") this.setFirstRun("ready");
      return;
    }
    const verdict = this.verdict(sign, variantId);
    if (!verdict) return;
    this.showBack = new ShowBack(signId);
    this.setCheck({ signId, variantId, stage: "drop", verdict });
    this.prompt({ tone: "end" }, { say: "Got it. Drop your hand." });
    if (this.firstRun === "shape") this.setFirstRun("again");
  }

  /** Strong, Weak, or Clashes with another sign; null when this variant isn't recorded. */
  verdict(sign: Sign, variantId: string): Verdict | null {
    const variant = sign.variants.find((v) => v.id === variantId);
    if (!variant) return null;
    if (!isMovement(variant)) return checkShape(sign, variantId, this.app.signs, this.app.classifier);
    const check = variant.takes?.length ? this.app.checkMovement(sign.id, variantId) : null;
    return check && movementVerdict(check, this.app.restSign());
  }

  /** After "just playing": which signs does playing look like? */
  private checkPlaying(rest: Sign): Verdict {
    for (const sign of this.app.trained()) {
      for (const v of sign.variants) {
        const { other } = this.verdict(sign, v.id) ?? {};
        if (other?.id === REST_ID) return { word: "Clashes", other: { id: sign.id, name: sign.name }, advice: [clashAdvice(rest)] };
      }
    }
    return { word: "Strong", other: null, advice: ["None of your signs look like this, so playing shouldn't set them off."] };
  }

  /** Each camera frame while nothing is being recorded. */
  look(now: number, seen: Seen) {
    const { check, showBack } = this;
    if (!check || !showBack) return;
    const heard = showBack.update(now, seen);
    if (heard) this.play(check.signId);
    if (showBack.stage === check.stage) return;
    const mistakenFor = this.app.signs.find((s) => s.id === showBack.mistakenFor) ?? null;
    const verdict = finalVerdict(this.recordedVerdict() ?? check.verdict, showBack.stage, mistakenFor);
    this.setCheck({ ...check, stage: showBack.stage, verdict });
    if (showBack.stage === "show") this.prompt({ say: "Now show it to me" });
    else if (showBack.stage === "missed") this.prompt({ tone: "lost" }, { say: mistakenFor ? `That looked like ${mistakenFor.name}` : "I didn't recognize it" });
  }

  private recordedVerdict() {
    const sign = this.app.signs.find((s) => s.id === this.check?.signId);
    return sign && this.check ? this.verdict(sign, this.check.variantId) : null;
  }

  closeCheck() {
    this.endPreview();
    this.prompter.hush();
    this.showBack = null;
    if (this.check) this.setCheck(null);
  }

  /** What a sign plays, in a few words: "the D chord". */
  soundOf(intent: Intent): string {
    return intent.type === "SET_CHORD" ? `the ${this.app.engine.chordFor(intent.degree).name} chord` : describeIntent(intent);
  }

  // ----- the sign's real sound, for a moment -----

  private play(signId: string) {
    const sign = this.app.signs.find((s) => s.id === signId);
    if (!sign) return;
    this.endPreview();
    const { app } = this;
    const { intent } = sign;
    const was = app.playing() ?? NOTHING;
    // A chord would end the loop that's playing, and a rhythm that's already on would switch off.
    const audible = SOUNDS.has(intent.type) && !was.progression && !(was.drone && intent.type.startsWith("DRONE")) && !(intent.type === "RHYTHM_TOGGLE" && was.rhythms.includes(intent.pattern)) && !(intent.type === "PART_TOGGLE" && was.parts.length);
    if (!audible) {
      this.prompt({ tone: "end" });
      return;
    }
    app.timed("none", () => app.runIntent(intent, `${sign.name} (trying it)`));
    this.preview = { was, timer: setTimeout(() => this.endPreview(), PREVIEW_MS) };
  }

  /** Put the music back as it was. */
  private endPreview() {
    if (!this.preview) return;
    const { was, timer } = this.preview;
    this.preview = null;
    clearTimeout(timer);
    this.app.sections.switchTo(was, "none");
    this.app.renderNow();
  }

  /** Someone played or stopped something else meanwhile: leave the music to them. */
  musicChanged() {
    clearTimeout(this.preview?.timer);
    this.preview = null;
  }

  // ----- the first run -----

  get firstRun(): FirstRunStep | null {
    return useAppStore.getState().firstRun;
  }
  private setFirstRun(firstRun: FirstRunStep | null) {
    useAppStore.setState({ firstRun });
  }

  /** Someone who has never taught a sign starts with just that. */
  offerFirstRun() {
    const taught = useAppStore.getState().library.vocabularies.some((v) => v.signs.some((s) => sampleCount(s)));
    if (!taught && !loadJson<boolean>(FIRST_RUN_KEY)) this.setFirstRun("welcome");
  }

  /** The one button on the first screen. */
  async beginFirstRun() {
    this.setFirstRun("shape");
    await this.app.start(); // the recording starts once the camera runs
  }

  /** The camera started, or came back. */
  cameraReady() {
    if (this.firstRun === "shape") this.teachFirstSign();
  }

  teachFirstSign({ replace = false } = {}) {
    const first = this.app.signs.find((s) => !isBuiltIn(s.id));
    const id = first?.id ?? this.app.newSign();
    this.setFirstRun("shape");
    this.app.startRecording(id, this.app.signs.find((s) => s.id === id)!.variants[0].id, { quick: true, replace });
  }

  /** The sign works: on to what playing looks like, unless that was recorded already. */
  nextFirstRunStep() {
    this.closeCheck();
    const rest = this.app.restSign();
    if (!sampleCount(rest)) return this.setFirstRun("playing");
    this.setCheck({ signId: REST_ID, variantId: rest.variants[0].id, stage: "heard", verdict: this.checkPlaying(rest) });
    this.setFirstRun("ready");
  }

  recordPlaying() {
    this.app.startRecording(REST_ID, this.app.restSign().variants[0].id);
  }

  /** Also when it's skipped: the whole app from now on. */
  endFirstRun(then: "play" | "teach another" | "look around") {
    this.closeCheck();
    if (this.app.isRecording) this.app.cancelRecording();
    saveJson(FIRST_RUN_KEY, true);
    this.setFirstRun(null);
    if (then === "play") this.app.setMode("play");
    if (then === "teach another") this.teachNext();
  }

  /** Straight on to another sign, so a whole set can be taught in one go. */
  teachNext() {
    this.closeCheck();
    const id = this.app.newSign();
    this.app.startRecording(id, this.app.signs.find((s) => s.id === id)!.variants[0].id);
  }
}

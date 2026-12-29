// Sections of the song: "save this as the chorus", "go to the chorus". Saved in this browser.
import type { Quantize } from "../core/clock/clock";
import type { Playing, Section } from "../core/music/playing";
import { findSaved, newName } from "../core/music/savedNames";
import { upgradePart, type PartKind } from "../core/rhythm/part";
import { newId } from "../core/signs/types";
import { loadJson, saveJson } from "../services/storage";
import { useAppStore } from "../state/store";
import type { Bandmate } from "./Bandmate";

const SECTIONS_KEY = "bandmate.sections.v1";

/** What to say to go there. */
export const goTo = ({ name }: Section) => `go to ${/ (?:\d+|one|two|three|four|five|six)$/i.test(name) ? "" : "the "}${name.toLowerCase()}`;

export class Sections {
  /** The section that was gone to last. */
  private current: string | null = null;

  constructor(private readonly app: Bandmate) {}

  load() {
    const saved = loadJson<Section[]>(SECTIONS_KEY) ?? [];
    useAppStore.setState({ sections: saved.map((s) => ({ ...s, music: { ...s.music, parts: s.music.parts.map(upgradePart), loop: s.music.loop ?? [] } })) });
  }

  all = (): readonly Section[] => useAppStore.getState().sections;

  set(sections: Section[]) {
    useAppStore.setState({ sections });
    saveJson(SECTIONS_KEY, sections);
  }

  named = (name: string) => findSaved(this.all(), name);

  /** Save what is playing; under a name that exists, instead of what it was. Null when nothing is playing. */
  save(name: string): Section | null {
    const music = this.app.playing();
    if (!music) return null;
    const was = this.named(name);
    const section: Section = { ...(was ?? { id: newId("section"), name: newName(this.all(), name) }), music, levels: { ...this.app.player.levels }, meter: this.app.settings.meter };
    this.set(was ? this.all().map((s) => (s === was ? section : s)) : [...this.all(), section]);
    return section;
  }

  rename(section: Section, name: string) {
    const renamed = { ...section, name: newName(this.all(), name, section), aliases: [...(section.aliases ?? []), section.name] };
    this.set(this.all().map((s) => (s === section ? renamed : s)));
  }

  forget(id: string) {
    this.set(this.all().filter((s) => s.id !== id));
  }

  /** The one after the section that plays, in the order they were saved; first the first one. */
  next(): Section | null {
    const all = this.all();
    return all[(all.findIndex((s) => s.id === this.current) + 1) % all.length] ?? null;
  }

  /** Everything was stopped: the song starts from the top. */
  fromTheTop() {
    this.current = null;
  }

  /** On the next bar, play this and nothing else. What is in both carries on. */
  play({ id, music: next, levels, meter }: Section) {
    this.current = id;
    const { app } = this;
    const { player } = app;
    app.arranger.clear();
    app.layers.forget();
    if (meter !== app.settings.meter) app.updateSettings({ meter });
    this.switchTo(next, "bar");
    app.scheduler.schedule("bar", () => (Object.keys(levels) as PartKind[]).forEach((k) => (player.levels[k] = levels[k])));
    app.lastDrums = next.parts.find((p) => p.kind === "drums") ?? app.lastDrums;
  }

  /** Play this and nothing else. What is in both carries on. */
  switchTo(next: Playing, when: Quantize) {
    const { app } = this;
    const { player, engine, progression } = app;
    app.timed(when, () => {
      const now = app.playing();
      if (now) {
        now.rhythms.filter((id) => !next.rhythms.includes(id)).forEach((id) => player.stop(id));
        now.parts.filter((p) => !next.parts.some((x) => x.id === p.id)).forEach((p) => player.stopParts(p.kind));
        if (now.progression && !next.progression) {
          if (next.chord) progression.release();
          else progression.stopAtBar();
        } else if (now.chord && !next.chord && !next.progression) engine.chordOff();
        if (now.loop.length && !next.loop.length) app.loops.play([]);
        if (now.drone && (!next.drone || now.droneNote !== next.droneNote)) app.stopDrone();
      }
      app.resume(next);
    });
  }
}

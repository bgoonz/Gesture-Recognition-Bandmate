import { beforeEach, describe, expect, it } from "vitest";
import type { Section } from "../music/playing";
import { DEFAULT_SETTINGS } from "../settings";
import { newId } from "../signs/types";
import * as V from "../vocab/vocabulary";
import { itemKeys, type Saved } from "./saved";
import { AccountError, newMemory, sync, type AccountStore, type Memory, type ThisComputer } from "./syncer";

/** An account that behaves like the server's. */
class FakeAccount implements AccountStore {
  items = new Map<string, { version: string; text: string }>();
  writes = 0;
  private n = 0;
  /** Runs before each request, to have something happen meanwhile. */
  before: (what: string) => void = () => {};
  async list() {
    this.before("list");
    return [...this.items].map(([key, { version }]) => ({ key, version }));
  }
  async read(key: string) {
    this.before("read");
    const { version, text } = this.items.get(key)!;
    return { version, value: JSON.parse(text) as unknown };
  }
  async write(key: string, value: unknown, seen: string | null) {
    this.before("write");
    if ((this.items.get(key)?.version ?? null) !== seen) throw new AccountError("changed");
    this.writes++;
    const version = `v${++this.n}`;
    this.items.set(key, { version, text: JSON.stringify(value) });
    return version;
  }
  async remove(key: string, seen: string) {
    this.before("remove");
    if (this.items.get(key)?.version !== seen) throw new AccountError("changed");
    this.items.delete(key);
  }
}

class Computer implements ThisComputer {
  now: Saved = { library: V.createLibrary(), sections: [], parts: [], settings: DEFAULT_SETTINGS };
  memory: Memory = newMemory("me");
  busy = false;
  constructor(private readonly account: AccountStore) {}
  saved = () => this.now;
  free = () => !this.busy;
  store = async () => {};
  replace = async (saved: Saved) => void (this.now = saved);
  remember = async (memory: Memory) => void (this.memory = structuredClone(memory));
  sync = () => sync(this.account, this, this.memory);

  get sets() {
    return this.now.library.vocabularies.map((v) => v.name);
  }
  set(name: string) {
    return this.now.library.vocabularies.find((v) => v.name === name)!;
  }
  signs = (name: string) => this.set(name).signs.slice(2).map((s) => s.name);
  /** As the player does it: what goes missing is noted as deleted. */
  change(patch: Partial<Saved>) {
    const before = itemKeys(this.now);
    this.now = { ...this.now, ...patch };
    this.memory.deleted.push(...before.filter((k) => !itemKeys(this.now).includes(k)));
  }
  addSet(name: string) {
    this.change({ library: V.addVocabulary(this.now.library, name).lib });
  }
  addSign(set: string, name: string) {
    const v = this.set(set);
    this.change({ library: V.setSigns(this.now.library, v.id, [...v.signs, { id: newId("s"), name, intent: { type: "DRONE_TOGGLE" }, variants: [{ id: "v", samples: [[0.123, 1]] }] }]) });
  }
  deleteSet(name: string) {
    this.change({ library: V.deleteVocabulary(this.now.library, this.set(name).id) });
  }
}

const section = (name: string): Section => ({ id: newId("section"), name, music: { chord: null, progression: null, drone: true, droneNote: null, rhythms: [], parts: [], loop: [] }, levels: { drums: 100, percussion: 100, bass: 100, riff: 100 }, meter: "4/4" });

let account: FakeAccount;
let a: Computer;
let b: Computer;
beforeEach(() => {
  account = new FakeAccount();
  a = new Computer(account);
  b = new Computer(account);
});
/** Both have the same signs. */
const together = async () => {
  a.addSign("Main", "Verse");
  await a.sync();
  await b.sync();
};

describe("a second computer", () => {
  it("gets everything, and its empty first set makes way", async () => {
    a.addSign("Main", "Verse");
    a.change({ sections: [section("Chorus")], settings: { ...DEFAULT_SETTINGS, tonic: "E", midiOut: "IAC", mute: true } });
    expect(await a.sync()).toEqual({ finished: true, keptBoth: [], tooBig: [] });
    await b.sync();
    expect(b.now.library).toEqual(a.now.library);
    expect(b.now.sections).toEqual(a.now.sections);
    expect(b.now.settings).toEqual({ ...DEFAULT_SETTINGS, tonic: "E" }); // not what is plugged into the other one
  });

  it("keeps the signs it already had, under a free name", async () => {
    a.addSign("Main", "Verse");
    b.addSign("Main", "Bridge");
    await a.sync();
    await b.sync();
    await a.sync();
    expect(b.sets).toEqual(["Main 2", "Main"]);
    expect([b.signs("Main"), b.signs("Main 2")]).toEqual([["Verse"], ["Bridge"]]);
    expect([...a.sets].sort()).toEqual([...b.sets].sort());
  });

  it("sends nothing when nothing changed", async () => {
    await together();
    const { writes } = account;
    await a.sync();
    await b.sync();
    expect(account.writes).toBe(writes);
  });
});

describe("changes", () => {
  it("go both ways, to different things at once", async () => {
    await together();
    a.addSign("Main", "Chorus");
    b.addSet("Jazz");
    b.change({ settings: { ...b.now.settings, sevenths: true } });
    a.change({ settings: { ...a.now.settings, tonic: "G" } });
    await a.sync();
    await b.sync();
    await a.sync();
    for (const c of [a, b]) {
      expect(c.sets).toEqual(["Main", "Jazz"]);
      expect(c.signs("Main")).toEqual(["Verse", "Chorus"]);
      expect(c.now.settings).toMatchObject({ sevenths: true, tonic: "G" });
    }
  });

  it("to the same set on both computers are both kept", async () => {
    await together();
    a.addSign("Main", "From A");
    b.addSign("Main", "From B");
    await a.sync();
    expect((await b.sync()).keptBoth).toEqual(["Main"]);
    await a.sync();
    for (const c of [a, b]) expect([c.signs("Main"), c.signs("Main 2")]).toEqual([["Verse", "From A"], ["Verse", "From B"]]);
  });

  it("made while it is talking to the account are not lost", async () => {
    await together();
    a.addSign("Main", "From A");
    await a.sync();
    let done = false;
    account.before = (what) => {
      if (what !== "read" || done) return;
      done = true;
      b.addSet("Just now");
    };
    await b.sync();
    expect(b.sets).toEqual(["Main", "Just now"]);
    expect(b.signs("Main")).toEqual(["Verse", "From A"]);
    await a.sync();
    expect(a.sets).toEqual(["Main", "Just now"]);
  });

  it("that arrived without the app hearing so aren't a conflict", async () => {
    await together();
    const { memory } = a;
    const before = structuredClone(memory);
    a.addSign("Main", "Chorus");
    await a.sync();
    a.memory = before;
    expect((await a.sync()).keptBoth).toEqual([]);
    expect(a.sets).toEqual(["Main"]);
  });
});

describe("deleting", () => {
  it("is passed on", async () => {
    await together();
    a.addSet("Jazz");
    await a.sync();
    await b.sync();
    b.deleteSet("Jazz");
    await b.sync();
    await a.sync();
    expect([a.sets, b.sets]).toEqual([["Main"], ["Main"]]);
    expect(account.items.size).toBe(2); // Main and the settings
  });

  it("doesn't take away what the other computer changed since", async () => {
    await together();
    a.addSet("Jazz");
    await a.sync();
    await b.sync();
    a.addSign("Jazz", "Swing");
    await a.sync();
    b.deleteSet("Jazz");
    await b.sync();
    expect(b.signs("Jazz")).toEqual(["Swing"]);
  });

  it("isn't what happened when a browser lost its signs: they come back", async () => {
    await together();
    a.now = { ...a.now, library: V.createLibrary() }; // the memory is still there
    await a.sync();
    expect(a.signs("Main")).toEqual(["Verse"]);
    expect(account.items.size).toBeGreaterThanOrEqual(2);
  });
});

describe("while playing", () => {
  it("nothing is asked, sent or changed", async () => {
    await together();
    a.addSign("Main", "Chorus");
    a.busy = true;
    account.before = () => expect.fail("asked the account");
    expect((await a.sync()).finished).toBe(false);
  });

  it("what is on its way when playing starts is left for later", async () => {
    await together();
    a.addSign("Main", "Chorus");
    await a.sync();
    account.before = (what) => void (b.busy ||= what === "read");
    const before = b.now;
    expect((await b.sync()).finished).toBe(false);
    expect(b.now).toBe(before);
    b.busy = false;
    account.before = () => {};
    await b.sync();
    expect(b.signs("Main")).toEqual(["Verse", "Chorus"]);
  });
});

describe("when the account can't", () => {
  it("take one thing, it says which and saves the rest", async () => {
    a.addSet("Huge");
    a.addSet("Small");
    const write = account.write.bind(account);
    account.write = async (key, value, seen) => {
      if ((value as { name?: string }).name === "Huge") throw new AccountError("too-big");
      return write(key, value, seen);
    };
    expect(await a.sync()).toEqual({ finished: true, keptBoth: [], tooBig: ["Huge"] });
    await b.sync();
    expect(b.sets).toEqual(["Main", "Small"]);
    expect(a.sets).toContain("Huge");
  });

  it("be reached halfway, the rest goes next time", async () => {
    a.addSet("One");
    let left = 1;
    account.before = (what) => {
      if (what === "write" && left-- <= 0) throw new AccountError("offline");
    };
    await expect(a.sync()).rejects.toThrow("offline");
    account.before = () => {};
    await a.sync();
    await b.sync();
    expect(b.sets).toEqual(["Main", "One"]);
  });

  it("give something readable, nothing changes here", async () => {
    await together();
    account.items.set("set:broken", { version: "x", text: '{"id":"other","name":"?","signs":[]}' });
    const before = b.now;
    await expect(b.sync()).rejects.toThrow("damaged");
    expect(b.now).toBe(before);
  });
});

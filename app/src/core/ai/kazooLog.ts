// Kazoo's log as a chat: each request with its answers, and what is only needed for debugging
// (the Strudel code, errors, how it was understood) kept apart so it can stay folded away.

export type KazooLogKind = "heard" | "wake" | "command" | "route" | "tool" | "code" | "reply" | "confirm" | "error";

export interface KazooLogEntry {
  id: number;
  t: string;
  kind: KazooLogKind;
  text: string;
  /** Code: the part it belongs to. */
  part?: string;
}

export interface Exchange {
  id: number;
  t: string;
  /** What was asked, or null for things that belong to no request. */
  asked: string | null;
  answers: KazooLogEntry[];
  code: KazooLogEntry[];
  errors: KazooLogEntry[];
  steps: KazooLogEntry[];
}

/** Newest first, like the entries it is made from. */
export function exchanges(newestFirst: readonly KazooLogEntry[]): Exchange[] {
  const all: Exchange[] = [];
  let heard: KazooLogEntry[] = []; // since the last request: the start of the next one, or just talk
  const open = (e: KazooLogEntry, asked: string | null) => {
    all.push({ id: e.id, t: e.t, asked, answers: [], code: [], errors: [], steps: heard });
    heard = [];
  };
  for (const e of [...newestFirst].reverse()) {
    if (e.kind === "command") open(e, e.text);
    else if (e.kind === "heard" || e.kind === "wake") heard.push(e);
    else {
      if (!all.length) open(e, null);
      const x = all[all.length - 1];
      (e.kind === "code" ? x.code : e.kind === "error" ? x.errors : e.kind === "route" || e.kind === "tool" ? x.steps : x.answers).push(e);
    }
  }
  if (heard.length) open(heard[0], null);
  return all.reverse();
}

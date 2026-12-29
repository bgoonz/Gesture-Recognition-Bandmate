// Rehearsals in this browser's own storage (IndexedDB): a list of them, and each one's entries in
// numbered pieces. Nothing here is ever sent anywhere.
import type { RehearsalEntry } from "../core/log/rehearsal";
import { kvDelete, kvGet, kvSet } from "./storage";

export interface RehearsalInfo {
  id: string;
  startedAt: number;
  chunks: number;
  entries: number;
}

const LIST_KEY = "bandmate.rehearsals.v1";
/** The oldest go when there are more. */
const KEEP = 30;
const chunkKey = (id: string, index: number) => `bandmate.rehearsal.${id}.${index}`;

// One change to the list at a time, or two saves could each undo the other's.
let queue: Promise<unknown> = Promise.resolve();
const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
  const next = queue.then(work, work);
  queue = next.catch(() => {});
  return next;
};

/** Newest first. */
export const listRehearsals = async (): Promise<RehearsalInfo[]> => (await kvGet<RehearsalInfo[]>(LIST_KEY)) ?? [];

const forget = async ({ id, chunks }: RehearsalInfo) => {
  for (let i = 0; i < chunks; i++) await kvDelete(chunkKey(id, i));
};

export const saveRehearsal = (id: string, startedAt: number, index: number, entries: RehearsalEntry[], chunkSize: number) =>
  inTurn(async () => {
    await kvSet(chunkKey(id, index), entries);
    const others = (await listRehearsals()).filter((r) => r.id !== id);
    const all = [{ id, startedAt, chunks: index + 1, entries: index * chunkSize + entries.length }, ...others].sort((a, b) => b.startedAt - a.startedAt);
    await kvSet(LIST_KEY, all.slice(0, KEEP));
    for (const old of all.slice(KEEP)) await forget(old);
  });

export async function readRehearsal(id: string): Promise<RehearsalEntry[]> {
  const info = (await listRehearsals()).find((r) => r.id === id);
  const chunks = await Promise.all(Array.from({ length: info?.chunks ?? 0 }, (_, i) => kvGet<RehearsalEntry[]>(chunkKey(id, i))));
  return chunks.flatMap((c) => c ?? []);
}

export const deleteRehearsal = (id: string) =>
  inTurn(async () => {
    const all = await listRehearsals();
    await kvSet(LIST_KEY, all.filter((r) => r.id !== id));
    for (const r of all) if (r.id === id) await forget(r);
  });

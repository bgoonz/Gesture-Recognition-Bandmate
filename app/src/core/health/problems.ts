// What is wrong right now, sorted by how much it matters while playing. "serious": the music is
// affected, so it is shown large until it is fixed. "later": it can wait until after the song.
export type ProblemId = "camera" | "tracking" | "logic" | "save" | "mic" | "screen" | "health" | "drums";

export interface Problem {
  id: ProblemId;
  level: "serious" | "later";
  /** A few words, readable from the drum stool. */
  text: string;
  /** The longer version: what to do about it. */
  fix: string;
}

/** The list with this problem in it, once. The same list when nothing changed. */
export function withProblem(list: readonly Problem[], p: Problem): readonly Problem[] {
  const i = list.findIndex((x) => x.id === p.id);
  if (i < 0) return [...list, p];
  const was = list[i];
  return was.level === p.level && was.text === p.text && was.fix === p.fix ? list : list.with(i, p);
}

export const withoutProblem = (list: readonly Problem[], id: ProblemId): readonly Problem[] => (list.some((x) => x.id === id) ? list.filter((x) => x.id !== id) : list);

// What to do about one item, from three facts: how it is here, how it is in the account, and how it
// was when the two last agreed. No clocks are compared, because computers' clocks differ.

/** When both sides last agreed: the account's version, and a fingerprint of what was here. */
export interface Agreed {
  version: string;
  print: string;
}

export type Step =
  | "nothing"
  | "get" // take the account's
  | "send"
  | "both" // changed in both places
  | "remove here"
  | "remove there"
  | "forget"; // gone in both places

export function decide(item: { here?: string; agreed?: Agreed; there?: string; /** The player deleted it here. */ deleted: boolean }): Step {
  const { here, agreed, there, deleted } = item;
  const changedThere = there !== agreed?.version;
  if (here === undefined) {
    if (!there) return "forget";
    // Only a deletion the player made is passed on: an item can also be missing because this browser lost it.
    return deleted && agreed && !changedThere ? "remove there" : "get";
  }
  const changedHere = here !== agreed?.print;
  if (!there) return agreed && !changedHere ? "remove here" : "send"; // a change outlives a deletion
  if (!changedThere) return changedHere ? "send" : "nothing";
  return agreed && !changedHere ? "get" : "both";
}

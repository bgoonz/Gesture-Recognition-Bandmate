// Kazoo's hearing, whichever way it is set to work.
import type { Hearing } from "../core/settings";
import { listenWithOwnEars, ownEarsSupported, prepareOwnEars } from "./hearing/ownEars";
import { listenContinuously, localSpeechSupported, prepareLocalSpeech, speechSupported, type ListenHandlers } from "./speech";

interface Options {
  hearing: Hearing;
  /** The microphone's id; "" is the computer's usual one. */
  mic: string;
  /** Words to expect. */
  phrases: string[];
  /** Whether words count without the name right now. */
  attentive: () => boolean;
}

/** Listen until the returned function is called. */
export const listen = (h: ListenHandlers, { hearing, mic, phrases, attentive }: Options): (() => void) =>
  hearing === "own" ? listenWithOwnEars(h, { mic, attentive }) : listenContinuously(h, { local: hearing === "browser here", phrases, mic });

/** The ways of hearing this browser has. */
export const hearingSupported = (): Hearing[] => [...(speechSupported() ? ["browser" as const] : []), ...(localSpeechSupported() ? ["browser here" as const] : []), ...(ownEarsSupported() ? ["own" as const] : [])];

/** Get a way of hearing ready, which may download something once. Throws if it can't be used. */
export async function prepareHearing(hearing: Hearing): Promise<void> {
  if (hearing === "own") await prepareOwnEars();
  else if (hearing === "browser here") await prepareLocalSpeech();
}

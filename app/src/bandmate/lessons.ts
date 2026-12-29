// The wordings Kazoo learned, and the ones it offers to learn. Saved in this browser: an offer
// made in Play waits until someone looks in Train.
import type { Call } from "../core/controls/calls";
import { accept, decline, forget, NO_LESSONS, offer, phraseKey, recall, withdraw, type Lessons as State } from "../core/ai/learned";
import { loadJson, saveJson } from "../services/storage";
import { useAppStore } from "../state/store";

const LESSONS_KEY = "bandmate.phrases.v1";

export class Lessons {
  load() {
    useAppStore.setState({ lessons: { ...NO_LESSONS, ...loadJson<State>(LESSONS_KEY) } });
  }

  private get state(): State {
    return useAppStore.getState().lessons;
  }
  private set(lessons: State) {
    if (lessons === this.state) return;
    useAppStore.setState({ lessons });
    saveJson(LESSONS_KEY, lessons);
  }

  recall = (text: string): Call[] | null => recall(this.state, text);

  offer(text: string, calls: readonly Call[], reply: string) {
    this.set(offer(this.state, text, calls, reply));
  }

  /** The request with these words was undone. */
  undone(text: string) {
    this.set(withdraw(this.state, phraseKey(text)));
  }

  remember(key: string) {
    this.set(accept(this.state, key));
  }
  decline(key: string) {
    this.set(decline(this.state, key));
  }
  forget(key: string) {
    this.set(forget(this.state, key));
  }
}

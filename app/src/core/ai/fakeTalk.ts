// For tests: talk to Kazoo without the app. Commands to controls really happen, on a fake app.
import { toCommands } from "../controls/actions";
import { control } from "../controls/catalogue";
import { fakeApp } from "../controls/fakeApp";
import { run } from "../controls/gate";
import { howToChange, whatICanDo } from "../controls/questions";
import { touch, type Touched } from "../controls/touched";
import type { Command, Source, Value } from "../controls/types";
import type { Sign } from "../signs/types";
import { Conversation } from "./conversation";
import { localRoute } from "./router";
import type { ToolCall } from "./tools";

type FakeAppArgs = Parameters<typeof fakeApp>;

export function fakeTalk(settings?: FakeAppArgs[0], rest?: FakeAppArgs[1], signs: readonly Sign[] = []) {
  const app = fakeApp(settings, rest);
  let now = 0;
  let touched: Touched | null = null;
  const conversation = new Conversation({ context: app, touched: () => touched, signs: () => signs, now: () => now });
  const change = (commands: Command[], source: Source) => {
    const outcome = run(commands, source, app);
    touched = touch(touched, commands, source, outcome, now, (id) => control(id).get(app));
    return outcome.reply;
  };
  return {
    app,
    conversation,
    /** The reply; "music: …" for calls that aren't about a control, "AI" when it isn't understood here. */
    say(text: string, source: Source = "voice"): string {
      const m = conversation.understand(text, source);
      if (m.kind === "ai") return "AI";
      const reply = m.kind === "answer" ? m.text : m.calls.map((c) => {
        const commands = toCommands(c.name, c.args);
        return commands ? change(commands, source) : `music: ${c.name}`;
      }).join("; ");
      conversation.said(reply);
      return reply;
    },
    byHand: (id: string, value: Value) => void change([{ do: "set", control: id, value }], "screen"),
    wait: (ms: number) => void (now += ms),
  };
}

const OWN_TOOL: Record<string, (c: Command) => ToolCall> = {
  tempo: (c) => ({ name: "set_tempo", args: c.do === "set" ? { bpm: c.value } : c.times ? { times: c.times } : { change: c.by } }),
  key: (c) => ({ name: "set_key", args: { value: c.value } }),
  time_signature: (c) => ({ name: "set_meter", args: { meter: c.value } }),
  chord_signs_during_loop: (c) => ({ name: "chord_signs", args: { do: c.value } }),
};

/** Commands to controls as the tool calls an AI would make for them, so both read the same in a test. */
export const asTools = (calls: ToolCall[] | null) =>
  calls?.map((call) => {
    if (call.name !== "control") return call;
    const c = call.args as unknown as Command;
    return OWN_TOOL[c.control]?.(c) ?? { name: "change_setting", args: { setting: c.control, value: c.value } };
  }) ?? null;

/** What a sentence leads to, as tool calls; null when it is left to the AI. */
export function toolsFor(text: string): ToolCall[] | null {
  const { app, conversation } = fakeTalk();
  const m = conversation.understand(text, "voice");
  if (m.kind === "ai") return null;
  if (m.kind === "calls") return asTools(m.calls);
  if (m.text === whatICanDo()) return [{ name: "help", args: {} }];
  if (m.text === howToChange("time_signature", app, false)) return [{ name: "set_meter", args: {} }]; // asks which one
  if (m.text.startsWith("I can't do that")) return asTools(localRoute(text)); // refused: what was asked for
  return [{ name: "answer", args: { text: m.text } }];
}

/** The same in one line: "name arg arg; name arg". "AI" when it is left to that. */
export const shortTools = (text: string) =>
  toolsFor(text)?.map((c) => [c.name, ...Object.values(c.args).map((v) => (Array.isArray(v) ? (typeof v[0] === "string" ? v.join(",") : v.map((x) => x.degree).join("")) : String(v)))].join(" ")).join("; ") ?? "AI";

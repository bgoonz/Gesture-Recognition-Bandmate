// The AI bandmate (B11) and settings assistant (C6). It only follows commands: everything it
// can do is a preset function (tool) that the app runs. Simple commands are handled by a local
// router first, with no network and no cost; anything else goes to an LLM through OpenRouter.
// No DOM here: the app passes in `execute(name, args)` and `state()`.

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
export const AI_MODELS = [
  ["anthropic/claude-haiku-5.5", "Claude Haiku 5.5 (fast, cheapest)"],
  ["anthropic/claude-sonnet-5.5", "Claude Sonnet 5.5 (smarter, ~20× the cost)"],
];

const KNOB_ENUM = ["Intensity", "Brightness", "Space", "Movement"];
const fn = (name, description, properties = {}, required = []) => ({
  type: "function",
  function: { name, description, parameters: { type: "object", properties, required, additionalProperties: false } },
});

export const SETTING_NAMES = {
  hold_ms: "How long a sign must be held before it counts, 0 to 1500 ms (default 200)",
  strictness: "Recognition strictness 0.6 to 2 (higher = fewer wrong triggers, more missed signs; default 1)",
  motion_limit: "Ignore hands moving faster than this many palm lengths per second, 0.5 to 20 (default 3)",
  height_knob: "What raising/lowering a held chord sign controls: Intensity, Brightness, Space, Movement or nothing",
  tilt_knob: "What tilting a held chord sign controls: Intensity, Brightness, Space, Movement or nothing",
  knob_sensitivity: "How far the knobs move per hand movement, 0.5 to 2 (default 1)",
  chord_changes_land: "When chord changes happen: 'right away', 'next beat' or 'next bar'",
  seventh_chords: "true/false: play 7th chords",
  metronome: "true/false: metronome click",
  mute_browser_sound: "true/false: mute the in-browser synth (when the DAW makes the sound)",
};

export const TOOLS = [
  fn("set_chord", "Play a chord of the current key, by scale degree (1 = I ... 7 = VII).", { degree: { type: "integer", minimum: 1, maximum: 7 } }, ["degree"]),
  fn("chord_off", "Stop the held chord (pad, keys, bass)."),
  fn("drone", "Turn the drone (root + fifth of the key) on or off.", { on: { type: "boolean" } }, ["on"]),
  fn("rhythm", "Start or stop a rhythm pattern. Patterns: shaker, congas, bassGroove (bass line following the chord), arp (arpeggio of the chord), or all (only for stopping).",
    { pattern: { type: "string", enum: ["shaker", "congas", "bassGroove", "arp", "all"] }, on: { type: "boolean" } }, ["pattern", "on"]),
  fn("set_knob", "Set or nudge a sound knob (macro). Give value 0-127 to set it, or change -127..127 to nudge it.",
    { knob: { type: "string", enum: KNOB_ENUM }, value: { type: "integer", minimum: 0, maximum: 127 }, change: { type: "integer", minimum: -127, maximum: 127 } }, ["knob"]),
  fn("launch_scene", "Launch song section (scene) 1 to 8 in the DAW. Only does something when a DAW is connected over MIDI.", { scene: { type: "integer", minimum: 1, maximum: 8 } }, ["scene"]),
  fn("set_key", "Change the key.", { tonic: { type: "string", enum: ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"] }, mode: { type: "string", enum: ["major", "minor"] } }, ["tonic", "mode"]),
  fn("set_tempo", "Set the tempo in BPM (the app's internal clock; the DAW's own tempo is set in the DAW).", { bpm: { type: "integer", minimum: 40, maximum: 220 } }, ["bpm"]),
  fn("stop_all", "Panic: stop every sound immediately."),
  fn("change_setting", `Change an app setting. Settings: ${Object.entries(SETTING_NAMES).map(([k, v]) => `${k}: ${v}`).join("; ")}.`,
    { setting: { type: "string", enum: Object.keys(SETTING_NAMES) }, value: { type: "string", description: "the new value, as text (numbers and true/false too)" } }, ["setting", "value"]),
];

const SYSTEM = `You are Kazoo, the AI bandmate inside a gesture-controlled music app for a live drummer.
You only follow commands. Never choose music on your own, never add parts nobody asked for.
Act by calling the tools; you may call several. Then reply in ONE short sentence (under 15 words) saying what you did.
If a request can't be done with the tools, say so in one sentence and name the closest thing you can do.
Things you cannot do: teach or record hand signs (that's the Train tab), write new melodies or sounds, change the DAW's own tempo, or anything outside this app.
"Louder/bigger/build" = nudge Intensity up about 25; "quieter/softer/bring it down" = down. "Darker/brighter" = Brightness. "More/less reverb/space" = Space.
Degree words: one=1, two=2, ..., "the four chord"=4, "the five"=5. Roman numerals map the same way.`;

// ---------------- local router: common commands, no AI ----------------
const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7 };
const PATTERN_WORDS = [["shaker", "shaker"], ["conga", "congas"], ["bass", "bassGroove"], ["arp", "arp"], ["rhythm", "all"], ["everything but", null]];

/** @returns {{calls: {name:string,args:object}[]}|null} */
export function localRoute(raw) {
  const t = ` ${raw.toLowerCase().replace(/[^a-z0-9#\s]/g, " ").replace(/\s+/g, " ").trim()} `;
  const calls = [];
  const pat = PATTERN_WORDS.find(([w]) => t.includes(w));
  if (pat && pat[1]) {
    if (/\b(stop|drop|kill|cut|lose|no more|without)\b/.test(t)) return { calls: [{ name: "rhythm", args: { pattern: pat[1], on: false } }] };
    if (/\b(start|play|bring in|add|give me|go|on)\b/.test(t)) return { calls: [{ name: "rhythm", args: { pattern: pat[1] === "all" ? "shaker" : pat[1], on: true } }] };
  }
  if (/^ (stop|stop all|stop everything|panic|kill it|kill everything|everybody stop) $/.test(t)) return { calls: [{ name: "stop_all", args: {} }] };
  const chord = t.match(/\b(?:chord|to the|go to|play the)\s+(one|two|three|four|five|six|seven|[1-7]|i{1,3}|iv|vi{0,2}|v)\b/);
  if (chord) return { calls: [{ name: "set_chord", args: { degree: NUM[chord[1]] ?? Number(chord[1]) } }] };
  if (/\bchord off\b|\bstop the chord\b/.test(t)) return { calls: [{ name: "chord_off", args: {} }] };
  const drone = t.match(/\bdrone (on|off)\b/) || t.match(/\b(start|stop) the drone\b/);
  if (drone) return { calls: [{ name: "drone", args: { on: drone[1] === "on" || drone[1] === "start" } }] };
  const nudge = (knob, change) => ({ calls: [{ name: "set_knob", args: { knob, change } }] });
  if (/^ (louder|bigger|build|build it up|more intensity) $/.test(t)) return nudge("Intensity", 25);
  if (/^ (quieter|softer|bring it down|less intensity) $/.test(t)) return nudge("Intensity", -25);
  if (/^ (brighter) $/.test(t)) return nudge("Brightness", 25);
  if (/^ (darker) $/.test(t)) return nudge("Brightness", -25);
  if (/^ (more reverb|more space) $/.test(t)) return nudge("Space", 25);
  if (/^ (less reverb|less space|drier) $/.test(t)) return nudge("Space", -25);
  const tempo = t.match(/\b(?:tempo|bpm)\s+(\d{2,3})\b/) || t.match(/\b(\d{2,3}) bpm\b/);
  if (tempo) return { calls: [{ name: "set_tempo", args: { bpm: Number(tempo[1]) } }] };
  const scene = t.match(/\bscene (\d|one|two|three|four|five|six|seven|eight)\b/);
  if (scene) return { calls: [{ name: "launch_scene", args: { scene: NUM[scene[1]] ?? (scene[1] === "eight" ? 8 : Number(scene[1])) } }] };
  return calls.length ? { calls } : null;
}

// ---------------- the LLM loop ----------------
export class Assistant {
  /**
   * @param {{ getKey:()=>string, getModel:()=>string, execute:(name:string,args:object)=>string, state:()=>object, onEvent:(e:{kind:string,text:string})=>void }} o
   */
  constructor(o) {
    Object.assign(this, o);
    this.history = []; // short memory of the conversation (last few turns)
    this.lastCall = 0;
    this.calls = 0;
    this.maxCalls = 300; // per page load
    this.busy = null;
  }

  /** Handle one request (typed or spoken). Returns the reply text. */
  async ask(text) {
    this.onEvent({ kind: "user", text });
    const routed = localRoute(text);
    if (routed) {
      const results = routed.calls.map((c) => this._run(c.name, c.args));
      const reply = results.join(" ");
      this.onEvent({ kind: "assistant", text: reply });
      return reply;
    }
    const key = this.getKey();
    if (!key) {
      const msg = "For that I need the AI: add an OpenRouter key in Settings → AI bandmate.";
      this.onEvent({ kind: "assistant", text: msg });
      return msg;
    }
    if (this.calls >= this.maxCalls) return this._say("AI request limit for this session reached (300). Reload the page to reset it.");
    const wait = 2000 - (performance.now() - this.lastCall);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait)); // at most one request every 2 s
    this.lastCall = performance.now();

    const controller = new AbortController();
    this.busy = controller;
    const messages = [
      { role: "system", content: `${SYSTEM}\nCurrent state: ${JSON.stringify(this.state())}` },
      ...this.history.slice(-6),
      { role: "user", content: text },
    ];
    try {
      for (let round = 0; round < 3; round++) {
        this.calls++;
        const res = await fetch(OPENROUTER_URL, {
          method: "POST",
          signal: controller.signal,
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "X-Title": "Bandmate" },
          body: JSON.stringify({ model: this.getModel(), messages, tools: TOOLS, max_tokens: 300, temperature: 0.2 }),
        });
        if (!res.ok) {
          const body = await res.text();
          throw new Error(res.status === 401 ? "the OpenRouter key was rejected" : res.status === 402 ? "the OpenRouter account is out of credit" : `OpenRouter error ${res.status}: ${body.slice(0, 160)}`);
        }
        const data = await res.json();
        const msg = data.choices?.[0]?.message;
        if (!msg) throw new Error("empty reply");
        messages.push(msg);
        if (!msg.tool_calls?.length) {
          const reply = (msg.content || "Done.").trim();
          this.history.push({ role: "user", content: text }, { role: "assistant", content: reply });
          return this._say(reply);
        }
        for (const tc of msg.tool_calls) {
          let args = {};
          try { args = JSON.parse(tc.function.arguments || "{}"); } catch { /* keep {} */ }
          const result = this._run(tc.function.name, args);
          messages.push({ role: "tool", tool_call_id: tc.id, content: result });
        }
      }
      return this._say("Done.");
    } catch (e) {
      if (e.name === "AbortError") return this._say("Cancelled.");
      return this._say(`AI problem: ${e.message}.`);
    } finally {
      this.busy = null;
    }
  }

  /** A stop always wins: cancel any request in flight so a late reply can't start music. */
  cancel() {
    this.busy?.abort();
  }

  _run(name, args) {
    let result;
    try { result = this.execute(name, args); } catch (e) { result = `error: ${e.message}`; }
    this.onEvent({ kind: "tool", text: `${name}(${JSON.stringify(args)}) → ${result}` });
    return result;
  }

  _say(text) {
    this.onEvent({ kind: "assistant", text });
    return text;
  }
}

// Bandmate first version: camera -> hand signs you taught -> actions -> MIDI.
// Layers (each in its own file, no DOM outside this one):
//   classifier.js  per-hand features + nearest-neighbour matching with automatic limits
//   gestures.js    hold/fire-once gate, motion meter, intent labels
//   intents.js     what a sign can do
//   ../ableton-bridge/abletonMidi.js   intents -> MIDI (the Ableton contract)
//   synthOutput.js the in-browser synth, a fake MIDI port
import { GestureRecognizer, FilesetResolver, DrawingUtils } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/vision_bundle.mjs";
import { AbletonMidiEngine, CONTRACT } from "../ableton-bridge/abletonMidi.js";
import { TONICS, noteName, diatonicChord } from "../ableton-bridge/theory.js";
import { BrowserSynthOutput } from "./synthOutput.js";
import { InternalClock } from "./internalClock.js";
import { GestureGate, MotionMeter, describeIntent } from "./gestures.js";
import { frameHands, SignClassifier, sampleCount, REST_ID } from "./classifier.js";
import { INTENT_CHOICES, intentIndex, sameIntent, isContinuous, KNOBS } from "./intents.js";
import { PatternPlayer, PATTERNS } from "./rhythm.js";
import { kvGet, kvSet } from "./storage.js";
import { Assistant, AI_MODELS } from "./ai.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const ROLE_BY_CH = Object.fromEntries(Object.entries(CONTRACT.channels).map(([r, c]) => [c - 1, r]));

// ================= settings (saved) =================
const SETTINGS_KEY = "bandmate.settings.v1";
const DEFAULTS = { tonic: "D", mode: "major", sevenths: false, quant: "none", bpm: 90, metro: false, mute: false, dwell: 200, strict: 1, motion: 3, midiOut: "", heightKnob: 0, tiltKnob: 1, knobGain: 1 };
const settings = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") };
const saveSettings = () => localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
const gate = new GestureGate({ dwellMs: settings.dwell, cooldownMs: 300, releaseMs: 300 });
const motion = new MotionMeter();

// ================= MIDI log =================
const logEl = $("log");
const t0 = performance.now();
const stamp = () => ((performance.now() - t0) / 1000).toFixed(2).padStart(7);
function addLog(html) {
  const div = document.createElement("div");
  div.innerHTML = `<span class="t">${stamp()}</span>  ${html}`;
  logEl.prepend(div);
  while (logEl.childElementCount > 400) logEl.lastChild.remove();
}
const info = (t) => addLog(`<span class="info">${esc(t)}</span>`);
function decode(bytes) {
  const [s, d1, d2] = bytes;
  const type = s & 0xf0, ch = (s & 0x0f) + 1, role = ROLE_BY_CH[ch - 1] ?? "?";
  const nn = (n) => `${noteName(n).padEnd(4)}(${String(n).padStart(3)})`;
  const chs = `ch${String(ch).padEnd(2)}`;
  if (type === 0x90 && d2 > 0) {
    if (role === "control") {
      const what = d1 === CONTRACT.stopAllNote ? "Stop All Clips" : d1 >= CONTRACT.sceneNoteBase && d1 < CONTRACT.sceneNoteBase + CONTRACT.sceneCount ? `launch scene ${d1 - CONTRACT.sceneNoteBase + 1}` : "";
      return { role, text: `Note On  ${chs} ${String(d1).padStart(3)}       vel ${d2}  ${what}` };
    }
    if (role === "perc") return { role, text: `Note On  ${chs} ${(DRUMS[d1] ?? String(d1)).padEnd(10)} vel ${d2}` };
    return { role, text: `Note On  ${chs} ${nn(d1)} vel ${d2}` };
  }
  if (type === 0x80 || type === 0x90) return { role, text: `Note Off ${chs} ${role === "control" ? String(d1).padStart(3) : role === "perc" ? DRUMS[d1] ?? d1 : nn(d1)}` };
  if (type === 0xb0) return { role, text: `CC       ${chs} #${d1} = ${d2}${d1 === 123 ? "  All Notes Off" : d1 >= 20 && d1 <= 23 ? `  macro ${d1 - 19}` : ""}` };
  return { role, text: `status ${s}` };
}
const DRUMS = { 39: "clap", 54: "tambourine", 62: "conga slap", 63: "conga hi", 64: "conga lo", 69: "cabasa", 70: "shaker", 82: "shaker" };
const hex = (bytes) => bytes.map((b) => b.toString(16).toUpperCase().padStart(2, "0")).join(" ");

// ================= outputs =================
// The engine talks to ONE output. This fan-out sends the same bytes to the browser synth,
// the chosen MIDI port (the "Bandmate" virtual port -> Ableton), and the log.
const synth = new BrowserSynthOutput({ onEvent: info });
let midiPort = null;
let quietPanic = false;
const fanOut = {
  send(bytes, timestamp) {
    synth.send(bytes, timestamp);
    if (midiPort) { try { midiPort.send(bytes, timestamp); } catch (e) { setStatus(`MIDI send failed: ${e.message}`, true); } }
    if (quietPanic && (bytes[0] & 0xf0) === 0xb0 && bytes[1] === 123) return; // panic CCs: don't flood the log
    const { role, text } = decode(bytes);
    addLog(`<span class="hex">${hex(bytes).padEnd(9)}</span> <span class="r-${role}">${text}</span>`);
  },
};

const clock = new InternalClock({ bpm: settings.bpm, onBeat });
// Every quantized change goes through clock.schedule; wrap it so the "next" display clears when it lands.
const rawSchedule = clock.schedule.bind(clock);
clock.schedule = (fn, q) => rawSchedule(() => { fn(); nextText = ""; renderNow(); }, q);
const engine = new AbletonMidiEngine({ output: fanOut, clock, log: () => {} });
engine.quantize = settings.quant;
engine.sevenths = settings.sevenths;
engine.setKey(settings.tonic, settings.mode);
let droneIsOn = false;
let nextText = "";
// Rhythm patterns follow the chord that is sounding.
const player = new PatternPlayer({
  send: (bytes, ts) => fanOut.send(bytes, ts),
  clock,
  chord: () => (engine.currentChord && engine.lastVoicing ? { rootPc: engine.currentChord.rootPc, voicing: engine.lastVoicing } : null),
  onChange: () => renderNow(),
});
// Knob values (0..127) for the four macros, as last sent.
const macroVals = [64, 64, 50, 40];
let knobAnchor = null; // { sign, height, tilt, vals } while a chord sign is steering the knobs
let knobLive = false;
const lastKnobSent = [0, 0, 0, 0];

// ================= intents =================
function runIntent(intent, source) {
  if (!intent || intent.type === "NONE") return;
  if ($("showIntents").checked) addLog(`<span class="intent">● ${esc(source)} → ${esc(describeIntent(intent))}</span>`);
  const quantized = engine.quantize !== "none";
  switch (intent.type) {
    case "SET_CHORD": {
      if (quantized) nextText = `next: ${diatonicChord(engine.key.tonic, engine.key.mode, intent.degree, { sevenths: engine.sevenths }).name}`;
      engine.setChord(intent.degree);
      break;
    }
    case "CHORD_OFF": if (quantized) nextText = "next: chord off"; engine.chordOff(); break;
    case "DRONE_TOGGLE": if (quantized) nextText = `next: drone ${droneIsOn ? "off" : "on"}`; droneIsOn ? engine.droneOff() : engine.droneOn(); droneIsOn = !droneIsOn; break;
    case "SET_SCENE": engine.launchScene(intent.scene); break;
    case "RHYTHM_TOGGLE": player.toggle(intent.pattern); break;
    case "RHYTHM_STOP": player.list().forEach((id) => player.stop(id)); break;
    case "STOP_ALL": assistant?.cancel(); quietPanic = true; player.stopAll(); engine.stopAll(); quietPanic = false; droneIsOn = false; nextText = ""; clock.pending = []; break;
  }
  renderNow();
}

function renderNow() {
  const c = engine.currentChord;
  $("chordLabel").textContent = c ? c.name : "—";
  const parts = [];
  if (c) parts.push(`${c.numeral} in ${engine.key.tonic} ${engine.key.mode}`);
  if (droneIsOn) parts.push("drone");
  for (const id of player.list()) parts.push(PATTERNS[id].name.toLowerCase());
  $("chordSub").textContent = parts.join(" · ") || "silent";
  const starting = [...player.active].filter(([, a]) => a.startStep > player._step || a.stopStep != null).map(([id, a]) => `${PATTERNS[id].name.toLowerCase()} ${a.stopStep != null ? "stops" : "starts"}`);
  $("nextLabel").textContent = [nextText, ...starting].filter(Boolean).join(" · ");
  renderKnobs();
}

function renderKnobs() {
  const tag = (k) => (k === settings.heightKnob ? " ↕" : k === settings.tiltKnob ? " ↻" : "");
  $("knobs").innerHTML = KNOBS.map((name, k) => (k === settings.heightKnob || k === settings.tiltKnob)
    ? `<div class="k${knobLive ? " live" : ""}"><span>${name}${tag(k)}</span><div class="meter"><div style="width:${Math.round((macroVals[k] / 127) * 100)}%"></div></div></div>` : "").join("");
}

/** B2/B7: while the playing chord's sign is held, its height and tilt steer two knobs. */
function steerKnobs(sign, pose, now) {
  if (!knobAnchor || knobAnchor.sign !== sign.id) {
    knobAnchor = { sign: sign.id, height: pose.height, tilt: pose.tilt, vals: [...macroVals] }; // relative from here
    knobLive = true; renderKnobs();
    return;
  }
  const g = settings.knobGain;
  const targets = [
    [settings.heightKnob, (pose.height - knobAnchor.height) * (127 / 0.45) * g],
    [settings.tiltKnob, (pose.tilt - knobAnchor.tilt) * (127 / 80) * g],
  ];
  let changed = false;
  for (const [k, delta] of targets) {
    if (k < 0) continue;
    const v = Math.max(0, Math.min(127, Math.round(knobAnchor.vals[k] + delta)));
    if (Math.abs(v - macroVals[k]) >= 2 && now - lastKnobSent[k] > 40) {
      engine.setMacro(k, v); macroVals[k] = v; lastKnobSent[k] = now; changed = true;
    }
  }
  if (changed) renderKnobs();
}
function releaseKnobs() {
  if (knobAnchor) { knobAnchor = null; knobLive = false; renderKnobs(); } // latch: values stay where they are
}

function midiSummary(intent) {
  switch (intent.type) {
    case "SET_CHORD": return `${diatonicChord(engine.key.tonic, engine.key.mode, intent.degree, { sevenths: engine.sevenths }).name}: ch1+2+3`;
    case "CHORD_OFF": return "note offs ch1–3";
    case "DRONE_TOGGLE": return "ch4 root+5th+8ve";
    case "SET_SCENE": return `ch16 note ${CONTRACT.sceneNoteBase + intent.scene - 1}`;
    case "STOP_ALL": return "ch16 note 48 + CC123";
    case "RHYTHM_TOGGLE": return `ch${CONTRACT.channels[PATTERNS[intent.pattern].role]} pattern, next bar`;
    case "RHYTHM_STOP": return "stops ch5/6/10 next bar";
  }
  return "";
}

// ================= signs (training data), in sign sets (D1) =================
// One main set is used everywhere. Alternate sets exist only if made in Settings; a new set
// starts as a copy of the current one, so signs keep meaning the same thing.
const SETS_KEY = "bandmate.signsets.v1";
const classifier = new SignClassifier({ strictness: settings.strict });
let sets = null; // { active, sets: { id: { name, data } } }

async function loadSets() {
  try { sets = await kvGet(SETS_KEY); } catch (e) { console.warn("IndexedDB unavailable", e); }
  if (!sets) {
    // First run of this version: bring over signs saved by earlier versions (localStorage).
    let data = null;
    const v3 = localStorage.getItem("bandmate.signs.v3");
    const v1 = localStorage.getItem("bandmate.signs.v1");
    if (v3) data = JSON.parse(v3);
    else if (v1) data = JSON.parse(v1);
    sets = { active: "main", sets: { main: { name: "Main", data: data ?? { version: 3, signs: [] } } } };
  }
  useSet(sets.active, true);
}

function useSet(id, initial = false) {
  if (!sets.sets[id]) id = "main";
  sets.active = id;
  try {
    const r = classifier.load(sets.sets[id].data);
    if (r.reRecord && classifier.signs.length) info("Hand tracking changed (signs now work at any tilt, with either hand), so your old signs kept their names and actions but need recording again.");
  } catch (e) { console.warn("could not load sign set", e); classifier.signs = []; }
  loadRestIfMissing();
  selectedId = null;
  if (!initial) { saveSigns(); renderSigns(); renderSetPicker(); info(`using sign set "${sets.sets[id].name}"`); }
}

let saveTimer = null;
function saveSigns() {
  classifier.changed();
  sets.sets[sets.active].data = classifier.toJSON();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => kvSet(SETS_KEY, sets).catch((e) => setStatus(`Could not save signs: ${e.message}`, true)), 150);
}

function renderSetPicker() {
  const sel = $("signSet");
  sel.length = 0;
  for (const [id, st] of Object.entries(sets.sets)) sel.append(new Option(st.name, id));
  sel.value = sets.active;
  $("deleteSet").disabled = sets.active === "main";
  $("setLabel").textContent = sets.active === "main" ? "" : `Sign set: ${sets.sets[sets.active].name}`;
}
$("signSet").onchange = () => useSet($("signSet").value);
$("newSet").onclick = () => {
  const name = prompt("Name for the new sign set (it starts as a copy of the current one):", `${sets.sets[sets.active].name} copy`);
  if (!name) return;
  const id = newId("set");
  sets.sets[id] = { name, data: JSON.parse(JSON.stringify(classifier.toJSON())) };
  useSet(id);
};
$("renameSet").onclick = () => {
  const name = prompt("Rename this sign set:", sets.sets[sets.active].name);
  if (name) { sets.sets[sets.active].name = name; saveSigns(); renderSetPicker(); }
};
$("deleteSet").onclick = () => {
  if (sets.active === "main" || !confirm(`Delete the sign set "${sets.sets[sets.active].name}"? The main set is kept.`)) return;
  delete sets.sets[sets.active];
  useSet("main");
};

const restSign = () => classifier.signs.find((s) => s.id === REST_ID);
const userSigns = () => classifier.signs.filter((s) => s.id !== REST_ID);
const trained = () => userSigns().filter((s) => sampleCount(s) > 0);
const newId = (p) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const shapeName = (i) => (i === 0 ? "Main shape" : `Synonym ${i}`);
let selectedId = null;

INTENT_CHOICES.forEach((c, i) => $("edIntent").append(new Option(c.label, i)));

function renderSigns() {
  const tb = $("signList");
  tb.innerHTML = "";
  for (const s of classifier.signs) {
    const isRest = s.id === REST_ID;
    const tr = document.createElement("tr");
    tr.dataset.id = s.id;
    tr.className = (s.id === selectedId ? "sel " : "") + (isRest ? "rest" : "");
    const n = sampleCount(s), shapes = s.variants.filter((v) => v.samples.length).length;
    const shapesText = n ? (isRest ? `${n} samples` : `${shapes} shape${shapes === 1 ? "" : "s"} · ${n} samples`) : `<span style='color:var(--${isRest ? "warn" : "bad"})'>${isRest ? "record first!" : "record!"}</span>`;
    tr.innerHTML = `<td>${esc(s.name)}</td><td>${isRest ? "never triggers" : esc(describeIntent(s.intent))}</td><td class="kbd">${shapesText}</td><td>${isRest ? "" : `<button class="small" title="Teach another hand shape that means the same thing">+ synonym</button>`}</td>`;
    tr.onclick = () => { selectedId = s.id; renderSigns(); };
    tr.querySelector("button")?.addEventListener("click", (e) => { e.stopPropagation(); selectedId = s.id; addVariant(s); });
    tb.appendChild(tr);
  }
  const sel = current();
  $("editor").hidden = !sel;
  if (sel) {
    const isRest = sel.id === REST_ID;
    $("edName").disabled = isRest;
    if (document.activeElement !== $("edName")) $("edName").value = sel.name;
    $("edIntentRow").hidden = isRest;
    $("edButtons").hidden = isRest;
    $("edIntent").value = String(intentIndex(sel.intent));
    renderVariants(sel);
  }
  renderBindings();
  renderCheat();
}

$("newSign").onclick = () => {
  const n = userSigns().length + 1;
  const used = new Set(userSigns().map((s) => JSON.stringify(s.intent)));
  const firstFree = INTENT_CHOICES.find((c) => !used.has(JSON.stringify(c.intent))) ?? INTENT_CHOICES[0];
  const sign = { id: newId("s"), name: `Sign ${n}`, intent: firstFree.intent, variants: [{ id: newId("v"), samples: [] }] };
  classifier.signs.push(sign);
  selectedId = sign.id;
  saveSigns(); renderSigns();
  $("edName").focus(); $("edName").select();
};
$("edName").oninput = () => { const s = current(); if (s) { s.name = $("edName").value || "Unnamed"; saveSigns(); renderSigns(); } };
$("edIntent").onchange = () => { const s = current(); if (s) { s.intent = INTENT_CHOICES[Number($("edIntent").value)].intent; saveSigns(); renderSigns(); } };
$("edDelete").onclick = () => {
  const s = current();
  if (s && confirm(`Delete the sign "${s.name}"?`)) { classifier.signs = classifier.signs.filter((x) => x !== s); selectedId = null; saveSigns(); renderSigns(); }
};
$("edAddVariant").onclick = () => { const s = current(); if (s) addVariant(s); };
function current() { return classifier.signs.find((s) => s.id === selectedId); }

function renderVariants(sign) {
  const box = $("edVariants");
  box.innerHTML = "";
  const isRest = sign.id === REST_ID;
  sign.variants.forEach((v, i) => {
    const row = document.createElement("div");
    row.className = "variant";
    row.innerHTML = `<span class="vname">${isRest ? "Normal playing" : shapeName(i)}</span><span class="kbd">${v.samples.length} samples</span><span class="spacer"></span>`;
    const rec = Object.assign(document.createElement("button"), { className: "rec small", textContent: v.samples.length ? "● Record more" : "● Record" });
    rec.disabled = !!recording;
    rec.onclick = () => startRecording(sign, v);
    row.append(rec);
    if (v.samples.length) {
      const clr = Object.assign(document.createElement("button"), { className: "small", textContent: "Clear" });
      clr.onclick = () => { if (confirm(`Clear these ${v.samples.length} samples?`)) { v.samples = []; saveSigns(); renderSigns(); } };
      row.append(clr);
    }
    if (sign.variants.length > 1) {
      const del = Object.assign(document.createElement("button"), { className: "small", textContent: "✕", title: "Remove this shape" });
      del.onclick = () => { if (!v.samples.length || confirm(`Remove ${shapeName(i)} of "${sign.name}"?`)) { sign.variants = sign.variants.filter((x) => x !== v); saveSigns(); renderSigns(); } };
      row.append(del);
    }
    box.append(row);
  });
}

/** A synonym: a new hand shape for the same sign. Records it right away. */
function addVariant(sign) {
  const empty = sign.variants.find((v) => !v.samples.length);
  const v = empty ?? { id: newId("v"), samples: [] };
  if (!empty) sign.variants.push(v);
  saveSigns(); renderSigns();
  startRecording(sign, v);
}

$("exportSigns").onclick = () => {
  const blob = new Blob([JSON.stringify(classifier.toJSON())], { type: "application/json" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "bandmate-signs.json" });
  a.click(); URL.revokeObjectURL(a.href);
};
$("importSigns").onclick = () => $("importFile").click();
$("importFile").onchange = async () => {
  const f = $("importFile").files[0];
  if (!f) return;
  try {
    const r = classifier.load(JSON.parse(await f.text()));
    loadRestIfMissing(); selectedId = null; saveSigns(); renderSigns();
    info(`loaded ${userSigns().length} signs from ${f.name}${r.reRecord ? " (old format: names and actions only, please record them again)" : ""}`);
  } catch (e) { setStatus(`Could not load ${f.name}: ${e.message}`, true); }
  $("importFile").value = "";
};
function loadRestIfMissing() {
  if (!restSign()) classifier.signs.unshift({ id: REST_ID, name: "Just playing", intent: { type: "NONE" }, variants: [{ id: "v1", samples: [] }] });
}

// ================= guided recording (A2b) =================
// Prompts over the video walk through phases. Each phase: a short "get ready" countdown,
// then capture. Captured samples are only kept if the recording isn't cancelled.
let recording = null;

function phasesFor(sign) {
  if (sign.id === REST_ID) {
    return [{ title: "Play normally", sub: "Drum, rest your hands, reach for the cymbals, hold your sticks. Don't make any of your signs.", ms: 30000, ready: 4000 }];
  }
  const phases = [{ title: `Hold "${sign.name}" steady`, sub: "Keep it in view, the way you'd show it while playing.", ms: 3000, ready: 3000 }];
  if (isContinuous(sign.intent)) {
    const tk = KNOBS[settings.tiltKnob]?.toLowerCase(), hk = KNOBS[settings.heightKnob]?.toLowerCase();
    phases.push({ title: "Now tilt it left and right", sub: `Slowly rock your hand like a dial.${tk ? ` (Tilt will control ${tk}.)` : ""}`, ms: 4000 });
    phases.push({ title: "Now raise and lower it", sub: `Move it slowly up and down.${hk ? ` (Height will control ${hk}.)` : ""}`, ms: 4000 });
  } else {
    phases.push({ title: "Now tilt it and move it around a little", sub: "Small changes, so it's recognized even when it's not perfect.", ms: 4000 });
  }
  phases.push({ title: "Now hold it with a stick in your hand", sub: "If you'll show it while holding a stick. Otherwise press Skip.", ms: 4000, skippable: true });
  return phases;
}

function startRecording(sign, variant) {
  if (recording) return;
  if (!recognizer || !video.srcObject) { setStatus("Start the camera first (button at the top), then record.", true); return; }
  if (mode !== "train") setMode("train");
  const phases = phasesFor(sign);
  recording = { sign, variant, phases, i: 0, stage: "ready", until: performance.now() + (phases[0].ready ?? 2000), buffer: [], lastAt: 0, rest: sign.id === REST_ID };
  renderSigns();
  $("guide").classList.add("show");
}

function finishRecording(keep) {
  const r = recording;
  recording = null;
  $("guide").className = "guide";
  $("stage").classList.remove("recording");
  if (keep && r.buffer.length) {
    r.variant.samples.push(...r.buffer);
    saveSigns();
    info(`recorded ${r.buffer.length} samples for "${r.sign.name}"${r.buffer.length < 15 ? " (few: was your hand in view?)" : ""}`);
  } else if (!keep) info(`recording of "${r.sign.name}" cancelled`);
  renderSigns();
}

function nextPhase() {
  const r = recording;
  if (!r) return;
  r.i++;
  if (r.i >= r.phases.length) return finishRecording(true);
  r.stage = "ready";
  r.until = performance.now() + (r.phases[r.i].ready ?? 2000);
}

$("gSkip").onclick = () => nextPhase();
$("gCancel").onclick = () => recording && finishRecording(false);

function recordingTick(now, hands) {
  const r = recording;
  const ph = r.phases[r.i];
  const g = $("guide");
  $("gStep").textContent = `${r.sign.id === REST_ID ? "Just playing" : r.sign.name} · step ${r.i + 1} of ${r.phases.length}`;
  $("gTitle").textContent = ph.title;
  $("gSub").textContent = ph.sub;
  $("gSkip").hidden = !ph.skippable && r.phases.length === 1;
  if (r.stage === "ready") {
    const left = Math.ceil((r.until - now) / 1000);
    g.className = "guide show";
    $("gCount").textContent = `Get ready… ${left}`;
    $("gBar").style.width = "0%";
    if (now >= r.until) { r.stage = "capture"; r.start = now; r.until = now + ph.ms; }
    return;
  }
  g.className = "guide show capture";
  $("stage").classList.add("recording");
  // ~12 samples a second. Signs: the highest hand (the one showing the sign). Rest: every hand.
  if (hands.length && now - r.lastAt > 80) {
    if (r.rest) hands.forEach((h) => r.buffer.push(h.feature));
    else r.buffer.push(hands.reduce((a, b) => (b.pose.height > a.pose.height ? b : a)).feature);
    r.lastAt = now;
  }
  $("gBar").style.width = `${Math.min(100, ((now - r.start) / ph.ms) * 100)}%`;
  $("gCount").textContent = `● recording · ${r.buffer.length} samples${hands.length ? "" : " · no hand in view!"}`;
  if (now >= r.until) nextPhase();
}

// ================= mode =================
let mode = "play";
function setMode(m) {
  mode = m;
  $("modeTrain").classList.toggle("on", m === "train");
  $("modePlay").classList.toggle("on", m === "play");
  $("trainCard").hidden = m !== "train";
  $("playCard").hidden = m !== "play";
  $("stage").classList.toggle("train", m === "train");
  gate.lastFired = null;
  renderBindings();
}
$("modeTrain").onclick = () => setMode("train");
$("modePlay").onclick = () => { if (recording) finishRecording(false); setMode("play"); };

// ================= play table, pads, cheat sheet =================
function renderBindings() {
  const tb = $("bindings");
  tb.innerHTML = "";
  const t = trained();
  $("playTitle").textContent = t.length ? `Play: your ${t.length} sign${t.length === 1 ? "" : "s"}` : "Play: no signs yet";
  for (const s of t) {
    const tr = document.createElement("tr");
    tr.dataset.sign = s.id;
    tr.innerHTML = `<td>${esc(s.name)}</td><td>${esc(describeIntent(s.intent))}</td><td class="kbd">${esc(midiSummary(s.intent))}</td>`;
    tb.appendChild(tr);
  }
  if (!t.length) tb.innerHTML = `<tr><td colspan="3">Nothing to play yet. Go to <b>① Train</b> and teach a sign first.</td></tr>`;
  if (t.length && !sampleCount(restSign())) tb.insertAdjacentHTML("beforeend", `<tr><td colspan="3" class="kbd" style="color:var(--warn)">Tip: record "Just playing" in Train so drumming never triggers a sign.</td></tr>`);
  const pads = $("pads");
  pads.innerHTML = "";
  for (let i = 0; i < 7; i++) {
    const ch = diatonicChord(engine.key.tonic, engine.key.mode, i, { sevenths: engine.sevenths });
    const b = document.createElement("button");
    b.innerHTML = `${ch.numeral}<br><span class="kbd">${ch.name}</span>`;
    b.onclick = () => runIntent({ type: "SET_CHORD", degree: i }, `button ${ch.numeral}`);
    pads.appendChild(b);
  }
  [["chord off", { type: "CHORD_OFF" }], ["drone", { type: "DRONE_TOGGLE" }], ["stop all", { type: "STOP_ALL" }]].forEach(([l, it]) => {
    const b = document.createElement("button"); b.textContent = l; b.onclick = () => runIntent(it, "button"); pads.appendChild(b);
  });
  const rp = $("rpads");
  rp.innerHTML = "";
  for (const [id, p] of Object.entries(PATTERNS)) {
    const b = document.createElement("button"); b.textContent = p.name; b.onclick = () => runIntent({ type: "RHYTHM_TOGGLE", pattern: id }, "button"); rp.appendChild(b);
  }
}

// C4: small skeleton drawings of each sign (from a training sample, not a photo).
function drawSkeleton(canvas, feature) {
  const ctx = canvas.getContext("2d");
  const W = (canvas.width = 128), H = (canvas.height = 128);
  ctx.clearRect(0, 0, W, H);
  const pts = [];
  for (let i = 0; i < 21; i++) pts.push([-feature[i * 3], feature[i * 3 + 1]]); // mirror to the performer's view
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const sc = (W - 20) / Math.max(maxX - minX, maxY - minY, 0.01);
  const ox = (W - (maxX - minX) * sc) / 2, oy = (H - (maxY - minY) * sc) / 2;
  const P = (p) => [ox + (p[0] - minX) * sc, oy + (p[1] - minY) * sc];
  ctx.strokeStyle = "#7cc4ff"; ctx.lineWidth = 4; ctx.lineCap = "round";
  for (const { start, end } of GestureRecognizer.HAND_CONNECTIONS) {
    const a = P(pts[start]), b = P(pts[end]);
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  }
  ctx.fillStyle = "#6fdc8c";
  for (const p of pts) { const q = P(p); ctx.beginPath(); ctx.arc(q[0], q[1], 4, 0, Math.PI * 2); ctx.fill(); }
}
function renderCheat() {
  const box = $("cheatItems");
  box.innerHTML = "";
  const t = trained();
  $("cheat").hidden = !t.length;
  for (const s of t) {
    for (const v of s.variants.filter((v) => v.samples.length)) {
      const item = document.createElement("div");
      item.className = "item";
      item.dataset.sign = s.id;
      const c = document.createElement("canvas");
      drawSkeleton(c, v.samples[Math.floor(v.samples.length / 6)]); // an early, steady sample
      item.append(c);
      item.insertAdjacentHTML("beforeend", `<b>${esc(s.name)}</b><span>${esc(describeIntent(s.intent))}</span>`);
      box.append(item);
    }
  }
}

function highlight(candidate, fired) {
  for (const tr of $("bindings").querySelectorAll("tr[data-sign]")) {
    tr.classList.toggle("hot", tr.dataset.sign === fired);
    tr.classList.toggle("cand", tr.dataset.sign === candidate && tr.dataset.sign !== fired);
  }
  for (const el of $("cheatItems").children) el.classList.toggle("hot", el.dataset.sign === fired);
  for (const tr of $("signList").querySelectorAll("tr[data-id]")) tr.classList.toggle("cand", tr.dataset.id === candidate && tr.dataset.id !== selectedId);
}

let checkTimer = null;
function flashCheck() {
  $("check").classList.add("show");
  clearTimeout(checkTimer);
  checkTimer = setTimeout(() => $("check").classList.remove("show"), 650);
}

// ================= settings drawer =================
$("openSettings").onclick = () => ($("settings").hidden = false);
$("closeSettings").onclick = () => ($("settings").hidden = true);
TONICS.forEach((t) => $("tonic").append(new Option(t, t)));
$("tonic").value = settings.tonic; $("mode").value = settings.mode;
$("tonic").onchange = $("mode").onchange = () => {
  settings.tonic = $("tonic").value; settings.mode = $("mode").value; saveSettings();
  engine.setKey(settings.tonic, settings.mode); renderBindings();
};
function bind(id, key, apply, parse = (v) => v) {
  const el = $(id);
  if (el.type === "checkbox") el.checked = settings[key]; else el.value = settings[key];
  el.onchange = el.oninput = () => {
    settings[key] = el.type === "checkbox" ? el.checked : parse(el.value);
    saveSettings(); apply?.(settings[key]);
  };
  apply?.(settings[key]);
}
bind("sevenths", "sevenths", (v) => { engine.sevenths = v; renderBindings(); });
bind("quant", "quant", (v) => { engine.quantize = v; });
bind("bpm", "bpm", (v) => clock.setBpm(Math.max(40, Math.min(220, v || 90))), Number);
bind("metro", "metro");
bind("mute", "mute", (v) => synth.setMuted(v));
bind("dwell", "dwell", (v) => { gate.dwellMs = Math.max(0, v || 0); }, Number);
bind("strict", "strict", (v) => { classifier.strictness = v; $("strictVal").textContent = Number(v).toFixed(1); }, Number);
bind("motion", "motion", null, Number);
for (const id of ["heightKnob", "tiltKnob"]) {
  $(id).append(new Option("nothing", -1));
  KNOBS.forEach((n, i) => $(id).append(new Option(n, i)));
}
bind("heightKnob", "heightKnob", () => renderKnobs(), Number);
bind("tiltKnob", "tiltKnob", () => renderKnobs(), Number);
bind("knobGain", "knobGain", null, Number);
$("panic").onclick = () => runIntent({ type: "STOP_ALL" }, "Panic");
$("clearLog").onclick = () => (logEl.innerHTML = "");

function onBeat(b) {
  const i = b % clock.beatsPerBar;
  [...$("beats").children].forEach((s, k) => { s.classList.toggle("on", k === i); s.classList.toggle("one", k === 0); });
  if (settings.metro) synth.metronome(i === 0);
}

document.addEventListener("keydown", (e) => {
  if (["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName)) return;
  if (recording) {
    if (e.key === "Escape") finishRecording(false);
    else if (e.key.toLowerCase() === "s") nextPhase();
    return;
  }
  if (e.key >= "1" && e.key <= "7") runIntent({ type: "SET_CHORD", degree: Number(e.key) - 1 }, `key ${e.key}`);
  else if (e.key === "0") runIntent({ type: "CHORD_OFF" }, "key 0");
  else if (e.key.toLowerCase() === "d") runIntent({ type: "DRONE_TOGGLE" }, "key D");
  else if (e.key === "Escape") runIntent({ type: "STOP_ALL" }, "Esc");
});

function setStatus(text, err = false) { const s = $("status"); s.textContent = text; s.classList.toggle("err", err); }

// ================= Web MIDI (the path to Ableton) =================
async function setupMidi() {
  if (!navigator.requestMIDIAccess) { $("midiOut").disabled = true; return; }
  try {
    const access = await navigator.requestMIDIAccess();
    const fill = () => {
      const sel = $("midiOut");
      sel.length = 1;
      for (const out of access.outputs.values()) sel.append(new Option(out.name, out.id));
      // Re-pick the saved port by name, so it comes back after a replug or restart.
      const saved = [...access.outputs.values()].find((o) => o.name === settings.midiOut);
      sel.value = saved ? saved.id : "";
      const was = midiPort;
      midiPort = saved ?? null;
      if (settings.midiOut && !saved) {
        // The chosen port vanished (loopMIDI closed, interface unplugged): keep sound going in the browser.
        if (was) { info(`MIDI port "${settings.midiOut}" disconnected: playing in the browser until it's back.`); setStatus(`MIDI port "${settings.midiOut}" not found: browser sound is on until it comes back.`, true); }
        synth.setMuted(false);
      } else if (saved && !was && settings.midiOut) { synth.setMuted(settings.mute); info(`MIDI port "${saved.name}" connected.`); }
    };
    fill();
    access.onstatechange = fill;
    $("midiOut").onchange = () => {
      quietPanic = true; engine.panic(); quietPanic = false; droneIsOn = false; // release notes on the old port
      midiPort = $("midiOut").value ? access.outputs.get($("midiOut").value) : null;
      settings.midiOut = midiPort?.name ?? ""; saveSettings();
      info(`MIDI out → ${midiPort ? midiPort.name : "none"}`);
      renderNow();
    };
  } catch { $("midiOut").disabled = true; }
}

// ================= camera + MediaPipe, with recovery (D5) =================
// Whatever fails (permission, camera unplugged or frozen, model download), the page says so
// over the video, fades out the held chord, and keeps retrying on its own.
let recognizer, drawer, lastVideoTime = -1, lastFrameAt = 0, looping = false;
let started = false, cameraOk = false, retryTimer = null;
const video = $("video"), canvas = $("overlay"), ctx2d = canvas.getContext("2d");

function showAlert(text, sub = "") { $("alert").innerHTML = `${esc(text)}${sub ? `<small>${esc(sub)}</small>` : ""}`; $("alert").classList.add("show"); }
function hideAlert() { $("alert").classList.remove("show"); }

/** Let the music die away instead of ringing forever while we can't see the performer. */
function fadeOut() {
  if (engine.currentChord) engine.chordOff();
  if (droneIsOn) { engine.droneOff(); droneIsOn = false; }
  player.list().forEach((id) => player.stop(id));
  renderNow();
}

async function loadModel() {
  while (!recognizer) {
    try {
      setStatus("Loading the hand model…");
      const fileset = await FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm");
      const opts = (delegate) => ({
        baseOptions: { modelAssetPath: "https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task", delegate },
        runningMode: "VIDEO", numHands: 2,
        minHandDetectionConfidence: 0.6, minHandPresenceConfidence: 0.6, minTrackingConfidence: 0.5,
      });
      try { recognizer = await GestureRecognizer.createFromOptions(fileset, opts("GPU")); }
      catch { recognizer = await GestureRecognizer.createFromOptions(fileset, opts("CPU")); }
      hideAlert();
    } catch (e) {
      console.error(e);
      showAlert("Couldn't load the hand-tracking model.", "It downloads from the internet the first time. Retrying every 5 seconds… The test buttons still make sound.");
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

const CAMERA_ERRORS = {
  NotAllowedError: ["The camera is blocked for this page.", "Click the camera icon in the address bar and choose Allow. It will connect by itself."],
  NotFoundError: ["No camera found.", "Plug one in. It will connect by itself."],
  NotReadableError: ["The camera is busy in another app.", "Close the other app (Zoom, Teams, OBS…). It will connect by itself."],
  OverconstrainedError: ["The camera doesn't support the requested size.", "Retrying…"],
};

async function startCamera() {
  clearTimeout(retryTimer);
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" }, audio: false });
    video.srcObject?.getTracks().forEach((t) => t.stop());
    video.srcObject = stream;
    await video.play();
    stream.getVideoTracks()[0].addEventListener("ended", () => cameraLost("The camera was disconnected."));
    $("placeholder")?.remove();
    canvas.width = video.videoWidth; canvas.height = video.videoHeight;
    drawer = new DrawingUtils(ctx2d);
    cameraOk = true;
    lastFrameAt = performance.now();
    hideAlert();
    $("start").textContent = "Running";
    setStatus(`Running. Camera ${video.videoWidth}×${video.videoHeight}. Keys sound: ${synth.keysKind}.`);
    if (!looping) { looping = true; requestAnimationFrame(loop); }
    return true;
  } catch (e) {
    console.warn(e);
    const [text, sub] = CAMERA_ERRORS[e.name] ?? [`Camera problem: ${e.message}`, "Retrying…"];
    showAlert(text, sub);
    retryTimer = setTimeout(startCamera, 3000);
    return false;
  }
}

function cameraLost(reason) {
  if (!cameraOk) return;
  cameraOk = false;
  info(reason);
  showAlert(reason, "Fading out the chord and trying to reconnect…");
  fadeOut();
  releaseKnobs();
  if (recording) finishRecording(false);
  retryTimer = setTimeout(startCamera, 1500);
}

// Watchdog: a frozen camera (no new frames) counts as lost too.
setInterval(() => {
  if (cameraOk && performance.now() - lastFrameAt > 2500) cameraLost("The camera stopped sending pictures.");
}, 1000);
navigator.mediaDevices?.addEventListener?.("devicechange", () => { if (started && !cameraOk) startCamera(); });

$("start").onclick = async () => {
  $("start").disabled = true;
  started = true;
  setStatus("Starting sound (loading piano samples)…");
  if (!synth.ready) {
    await synth.start(); synth.setMuted(settings.mute); clock.start(); await setupMidi();
    macroVals.forEach((v, k) => engine.setMacro(k, v)); // start the synth and Live from the same knob positions
  }
  await loadModel();
  setStatus("Asking for the camera…");
  if (await startCamera() && !sampleCount(restSign())) { setMode("train"); selectedId = REST_ID; renderSigns(); }
};

/** F1/F2/F4: which sign (if any) is being shown this frame. Each hand is judged on its own. */
function recognize(hands, speeds) {
  let best = null, anyRest = false, anyMoving = false, closest = null;
  hands.forEach((h, i) => {
    if (speeds[i] > settings.motion) { anyMoving = true; return; }
    const c = classifier.classify(h.feature);
    if (!closest || c.distance / (c.limit || 1) < closest.distance / (closest.limit || 1)) closest = c;
    if (c.rest) anyRest = true;
    if (c.sign && (!best || c.distance / c.limit < best.c.distance / best.c.limit)) best = { c, h };
  });
  return { best, anyRest, anyMoving, closest };
}

function loop() {
  try { frame(); } catch (e) {
    console.error(e);
    showAlert("Hand tracking hit an error.", `${e.message}. Restarting it…`);
    fadeOut();
    recognizer = null;
    loadModel().then(() => hideAlert());
  }
  requestAnimationFrame(loop);
}

function frame() {
  if (!recognizer || !cameraOk) return;
  if (video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    const now = performance.now();
    lastFrameAt = now;
    const result = recognizer.recognizeForVideo(video, now);
    draw(result);
    const hands = frameHands(result, video.videoWidth / video.videoHeight);
    const speeds = motion.update(hands, now);

    if (recording) recordingTick(now, hands);

    let key = null, name = hands.length ? "" : "no hand", detail = "", steering = null;
    if (hands.length && !trained().length) name = "hand (no signs taught yet)";
    else if (hands.length) {
      const r = recognize(hands, speeds);
      if (r.best) {
        const { c } = r.best;
        key = c.sign.id;
        steering = r.best.h;
        name = c.sign.name + (c.variant > 0 ? ` (${shapeName(c.variant).toLowerCase()})` : "");
        detail = describeIntent(c.sign.intent);
      } else name = r.anyRest ? "just playing" : r.anyMoving ? "moving" : "?";
      if (mode === "train" && r.closest?.best) detail = `closest: ${r.closest.best.name}, distance ${r.closest.distance.toFixed(2)} / limit ${r.closest.limit.toFixed(2)}`;
    }

    const g = gate.update(recording ? null : key, now);
    $("signLabel").textContent = name;
    $("mapsLabel").textContent = detail;
    const bar = $("dwellBar");
    bar.style.width = `${Math.round((key ? g.progress : 0) * 100)}%`;
    bar.classList.toggle("full", !!key && g.progress >= 1);
    highlight(g.candidate, gate.lastFired);

    if (g.fired) {
      const sign = classifier.signs.find((s) => s.id === g.fired);
      flashCheck();
      if (mode === "play" && sign) runIntent(sign.intent, sign.name);
    }

    // Knobs: only while the sign that is playing is held (and not moving fast).
    const held = steering && key === gate.lastFired ? classifier.signs.find((s) => s.id === key) : null;
    if (mode === "play" && held && isContinuous(held.intent)) steerKnobs(held, steering.pose, now);
    else releaseKnobs();
  }
}

function draw(result) {
  ctx2d.clearRect(0, 0, canvas.width, canvas.height);
  const color = recording?.stage === "capture" ? "rgba(255,90,90,.9)" : "rgba(124,196,255,.85)";
  for (const lm of result.landmarks) {
    drawer.drawConnectors(lm, GestureRecognizer.HAND_CONNECTIONS, { color, lineWidth: 4 });
    drawer.drawLandmarks(lm, { color: "#6fdc8c", fillColor: "#0f1115", lineWidth: 2, radius: 4 });
  }
}

// ================= AI bandmate + settings assistant (B11, C6) =================
const AI_KEY = "bandmate.openrouterKey";
$("aiKey").value = localStorage.getItem(AI_KEY) ?? "";
$("aiKey").onchange = () => { localStorage.setItem(AI_KEY, $("aiKey").value.trim()); info($("aiKey").value.trim() ? "OpenRouter key saved in this browser" : "OpenRouter key removed"); };
AI_MODELS.forEach(([id, label]) => $("aiModel").append(new Option(label, id)));
$("aiModel").value = settings.aiModel ?? AI_MODELS[0][0];
$("aiModel").onchange = () => { settings.aiModel = $("aiModel").value; saveSettings(); };

const ROMANS = ["I", "II", "III", "IV", "V", "VI", "VII"];
/** Set a control's value and fire its change handler, so the UI, settings and engine stay in step. */
function setControl(id, value) {
  const el = $(id);
  if (el.type === "checkbox") el.checked = !!value; else el.value = value;
  el.dispatchEvent(new Event("change"));
}
const SETTING_MAP = {
  hold_ms: (v) => setControl("dwell", clampNum(v, 0, 1500)),
  strictness: (v) => setControl("strict", clampNum(v, 0.6, 2)),
  motion_limit: (v) => setControl("motion", clampNum(v, 0.5, 20)),
  height_knob: (v) => setControl("heightKnob", knobIndex(v)),
  tilt_knob: (v) => setControl("tiltKnob", knobIndex(v)),
  knob_sensitivity: (v) => setControl("knobGain", clampNum(v, 0.5, 2)),
  chord_changes_land: (v) => setControl("quant", /bar/.test(v) ? "bar" : /beat/.test(v) ? "beat" : "none"),
  seventh_chords: (v) => setControl("sevenths", v === true || v === "true"),
  metronome: (v) => setControl("metro", v === true || v === "true"),
  mute_browser_sound: (v) => setControl("mute", v === true || v === "true"),
};
function clampNum(v, lo, hi) { const n = Number(v); if (!Number.isFinite(n)) throw new Error(`"${v}" is not a number`); return Math.max(lo, Math.min(hi, n)); }
function knobIndex(v) { if (/nothing|none|off/i.test(String(v))) return -1; const i = KNOBS.findIndex((k) => k.toLowerCase() === String(v).toLowerCase()); if (i < 0) throw new Error(`unknown knob ${v}`); return i; }

function aiExecute(name, a) {
  switch (name) {
    case "set_chord": {
      runIntent({ type: "SET_CHORD", degree: a.degree - 1 }, "Kazoo");
      return `chord ${ROMANS[a.degree - 1]} (${diatonicChord(engine.key.tonic, engine.key.mode, a.degree - 1, { sevenths: engine.sevenths }).name})`;
    }
    case "chord_off": runIntent({ type: "CHORD_OFF" }, "Kazoo"); return "chord off";
    case "drone": if (!!a.on !== droneIsOn) runIntent({ type: "DRONE_TOGGLE" }, "Kazoo"); return `drone ${a.on ? "on" : "off"}`;
    case "rhythm": {
      if (a.pattern === "all") { if (!a.on) runIntent({ type: "RHYTHM_STOP" }, "Kazoo"); return a.on ? "say which rhythm to start" : "rhythms stop at the next bar"; }
      if (!PATTERNS[a.pattern]) throw new Error(`no rhythm ${a.pattern}`);
      if (a.on !== player.isOn(a.pattern)) runIntent({ type: "RHYTHM_TOGGLE", pattern: a.pattern }, "Kazoo");
      return `${PATTERNS[a.pattern].name.toLowerCase()} ${a.on ? "starts" : "stops"} at the next bar`;
    }
    case "set_knob": {
      const k = knobIndex(a.knob);
      const v = Math.max(0, Math.min(127, Math.round(a.value ?? macroVals[k] + (a.change ?? 0))));
      engine.setMacro(k, v); macroVals[k] = v; renderKnobs();
      return `${KNOBS[k]} ${v}/127`;
    }
    case "launch_scene": runIntent({ type: "SET_SCENE", scene: a.scene }, "Kazoo"); return `scene ${a.scene}${midiPort ? "" : " (only does something with Ableton connected)"}`;
    case "set_key": setControl("tonic", a.tonic); setControl("mode", a.mode); return `key ${a.tonic} ${a.mode}`;
    case "set_tempo": setControl("bpm", Math.max(40, Math.min(220, a.bpm))); return `tempo ${settings.bpm}`;
    case "stop_all": runIntent({ type: "STOP_ALL" }, "Kazoo"); return "stopped everything";
    case "change_setting": {
      const f = SETTING_MAP[a.setting];
      if (!f) throw new Error(`no setting ${a.setting}`);
      f(a.value);
      return `${a.setting} = ${a.value}`;
    }
  }
  throw new Error(`unknown tool ${name}`);
}

function aiState() {
  return {
    key: `${engine.key.tonic} ${engine.key.mode}`,
    chord: engine.currentChord ? `${engine.currentChord.numeral} (${engine.currentChord.name})` : "none",
    drone: droneIsOn,
    rhythms: player.list(),
    knobs: Object.fromEntries(KNOBS.map((k, i) => [k, macroVals[i]])),
    tempo: settings.bpm,
    abletonConnected: !!midiPort,
    settings: { hold_ms: settings.dwell, strictness: settings.strict, motion_limit: settings.motion, height_knob: KNOBS[settings.heightKnob] ?? "nothing", tilt_knob: KNOBS[settings.tiltKnob] ?? "nothing", knob_sensitivity: settings.knobGain, chord_changes_land: settings.quant, seventh_chords: settings.sevenths, metronome: settings.metro, mute_browser_sound: settings.mute },
    signs: trained().map((s) => `${s.name}: ${describeIntent(s.intent)}`),
  };
}

let captionTimer = null;
function caption(html, ms = 3500) {
  $("caption").innerHTML = html;
  $("caption").classList.add("show");
  clearTimeout(captionTimer);
  if (ms) captionTimer = setTimeout(() => $("caption").classList.remove("show"), ms);
}
function chatMsg(kind, text) {
  const div = document.createElement("div");
  div.className = `m ${kind}`;
  div.textContent = text;
  $("chatMsgs").append(div);
  $("chatMsgs").scrollTop = 1e9;
}
let lastHeard = "";
const assistant = new Assistant({
  getKey: () => localStorage.getItem(AI_KEY) ?? "",
  getModel: () => settings.aiModel ?? AI_MODELS[0][0],
  execute: aiExecute,
  state: aiState,
  onEvent: ({ kind, text }) => {
    chatMsg(kind, text);
    if (kind === "tool") addLog(`<span class="ai">✦ Kazoo: ${esc(text)}</span>`);
    if (kind === "assistant") caption(`<span class="you">${esc(lastHeard)}</span>${esc(text)}`);
  },
});
$("chatForm").onsubmit = (e) => {
  e.preventDefault();
  const text = $("chatInput").value.trim();
  if (!text) return;
  $("chatInput").value = "";
  lastHeard = `“${text}”`;
  assistant.ask(text);
};

// Push-to-talk with Chrome's speech recognition.
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null;
function toggleTalk() {
  if (!SR) { caption("Speech recognition isn't available in this browser (use Chrome or Edge).", 4000); return; }
  if (rec) { rec.stop(); return; }
  rec = new SR();
  rec.lang = "en-US";
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  $("talk").classList.add("listening");
  $("talk").textContent = "🎤 Listening…";
  caption(`<span class="you">listening…</span>`, 0);
  let finalText = "";
  rec.onresult = (e) => {
    const r = [...e.results].map((x) => x[0].transcript).join(" ");
    if (e.results[e.results.length - 1].isFinal) finalText = r;
    caption(`<span class="you">“${esc(r)}”</span>`, 0);
  };
  rec.onerror = (e) => caption(e.error === "not-allowed" ? "Microphone is blocked: allow it in the address bar." : `Didn't catch that (${e.error}).`, 3000);
  rec.onend = () => {
    rec = null;
    $("talk").classList.remove("listening");
    $("talk").textContent = "🎤 Talk";
    if (finalText.trim()) { lastHeard = `“${finalText.trim()}”`; assistant.ask(finalText.trim()); }
    else if ($("caption").textContent.includes("listening")) $("caption").classList.remove("show");
  };
  rec.start();
}
$("talk").onclick = toggleTalk;
document.addEventListener("keydown", (e) => {
  if (["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName) || recording) return;
  if (e.key.toLowerCase() === "v" && !e.repeat) toggleTalk();
});

await loadSets();
renderSetPicker();
setMode(trained().length ? "play" : "train");
renderSigns();
renderNow();
info(`Every MIDI message the app sends, exactly as Ableton would get it on the "Bandmate" port. Newest on top.`);

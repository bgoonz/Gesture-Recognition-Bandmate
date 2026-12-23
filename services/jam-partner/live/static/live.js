const BLOCK = 1920;
const $ = (id) => document.getElementById(id);
const setup = await (await fetch("/setup")).json();
const names = setup.instruments.map((one) => one.name);

let audio; // { context, player, source, stream }
let socket;

const playing = () => $("start").classList.contains("playing");

function say(text, bad = false) {
  $("status").textContent = text;
  $("status").classList.toggle("bad", bad);
}

// ---- volumes and styles ----

function addControl(name, { style, on = true }) {
  const row = document.createElement("div");
  row.className = "instrument";
  row.innerHTML = `
    <label><input type="checkbox"> <strong></strong></label>
    <input type="range" min="0" max="2" step="0.05" value="1">
    ${style === undefined ? "" : '<input type="text" maxlength="300">'}`;
  const [toggle, level, text] = row.querySelectorAll("input");
  row.querySelector("strong").textContent = name;
  toggle.checked = on;
  level.setAttribute("aria-label", `${name} volume`);
  toggle.onchange = level.oninput = sendMix;
  if (text) {
    text.value = localStorage.getItem(`style:${name}`) ?? style;
    text.setAttribute("aria-label", `${name} style`);
    text.onchange = () => localStorage.setItem(`style:${name}`, text.value);
  }
  $("instruments").append(row);
  return { text, volume: () => (toggle.checked ? Number(level.value) : 0) };
}

const controls = Object.fromEntries(setup.instruments.map(({ name, style }) => [name, addControl(name, { style })]));
// Off at first: most audio interfaces already let you hear yourself.
const monitor = addControl("your guitar", { on: false });

const volumes = () => Object.fromEntries(names.map((name) => [name, controls[name].volume()]));

function sendMix() {
  audio?.player.port.postMessage({ do: "mix", gains: names.map((name) => controls[name].volume()), monitor: monitor.volume() });
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "volumes", volumes: volumes() }));
}

// ---- the guitar ----

async function openInput(deviceId) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      deviceId: deviceId ? { exact: deviceId } : undefined,
      channelCount: { ideal: 2 },
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  });
  if (!audio) {
    const context = new AudioContext({ sampleRate: 48000, latencyHint: "interactive" });
    await context.audioWorklet.addModule("/static/band-player.js");
    const player = new AudioWorkletNode(context, "band-player", { outputChannelCount: [2] });
    player.port.onmessage = ({ data }) => (data.pcm ? sendGuitar(data) : showLevels(data));
    player.connect(context.destination);
    audio = { context, player };
  }
  audio.source?.disconnect();
  audio.stream?.getTracks().forEach((track) => track.stop());
  audio.stream = stream;
  audio.source = audio.context.createMediaStreamSource(stream);
  audio.source.connect(audio.player);
  await audio.context.resume();
  sendMix();
  await showInputs(stream);
  if (!playing()) {
    $("start").disabled = false;
    say("Ready when you are.");
  }
}

async function showInputs(stream) {
  const devices = (await navigator.mediaDevices.enumerateDevices()).filter((one) => one.kind === "audioinput");
  $("input").replaceChildren(...devices.map((one) => new Option(one.label || "Audio input", one.deviceId)));
  $("input").value = stream.getAudioTracks()[0].getSettings().deviceId;
  $("input-row").hidden = false;
  $("connect").hidden = true;
  $("level-hint").textContent = "Play your loudest. The bar should get most of the way across without turning red.";
}

function inputProblem(problem) {
  say(problem.name === "NotAllowedError"
    ? "The browser blocked the input. Allow the microphone for this page, then try again."
    : `That input didn't open: ${problem.message}`, true);
}

$("connect").onclick = () => openInput().catch(inputProblem);
$("input").onchange = () => openInput($("input").value).catch(inputProblem);

function showLevels({ peak, late, answers, behind }) {
  const db = 20 * Math.log10(Math.max(peak, 1e-4));
  $("level").style.width = `${Math.min(100, Math.max(0, (db + 60) / 0.6))}%`;
  $("level").classList.toggle("hot", peak > 0.97);
  if (!answers) return;
  $("late").textContent = late ? `${late} of ${answers}` : "none";
  $("late").classList.toggle("bad", late / answers > 0.01);
  if (behind !== null) $("behind").textContent = `${Math.max(0, Math.round(behind * 1000))} ms`;
}

function sendGuitar({ sequence, pcm }) {
  if (socket?.readyState !== WebSocket.OPEN) return;
  const message = new ArrayBuffer(4 + BLOCK * 2);
  new DataView(message).setUint32(0, sequence, true);
  new Int16Array(message, 4).set(pcm);
  socket.send(message);
}

// ---- a session ----

function start() {
  $("start").classList.add("playing");
  $("start").textContent = "Stop";
  for (const name of names) controls[name].text.disabled = true;
  $("late").textContent = "none";
  $("behind").textContent = "–";
  say("Waking up the band. This can take a minute or two…");

  let problem;
  const mine = (socket = new WebSocket(`ws://${location.host}/band`));
  mine.binaryType = "arraybuffer";
  mine.onopen = () => {
    const styles = Object.fromEntries(names.map((name) => [name, controls[name].text.value]));
    mine.send(JSON.stringify({ type: "start", styles, volumes: volumes(), record: $("record").checked }));
  };
  mine.onmessage = ({ data }) => {
    if (data instanceof ArrayBuffer) return playAnswer(data);
    const news = JSON.parse(data);
    if (news.ready) bandIsReady();
    if (news.seconds !== undefined) {
      $("time").textContent = `${Math.floor(news.seconds / 60)}:${String(news.seconds % 60).padStart(2, "0")}`;
      $("cost").textContent = `$${news.dollars.toFixed(2)}`;
    }
    if (news.take) refreshTakes();
    if (news.error) problem = news.error;
    if (news.ended && news.ended !== "stopped") problem ??= `The session ${news.ended}.`;
  };
  mine.onclose = () => {
    audio.player.port.postMessage({ do: "stop" });
    $("start").classList.remove("playing");
    $("start").textContent = "Start";
    $("start").disabled = false;
    for (const name of names) controls[name].text.disabled = false;
    say(problem ?? "Stopped. The GPU is off.", Boolean(problem));
  };
}

function bandIsReady() {
  const { context, player, stream } = audio;
  const inputDelay = stream.getAudioTracks()[0].getSettings().latency || 0;
  const deviceDelay = inputDelay + (context.outputLatency || context.baseLatency || 0);
  player.port.postMessage({ do: "start", instruments: names.length, deviceDelay });
  say("Play! The band joins in after a few seconds.");
}

function playAnswer(data) {
  const sequence = new DataView(data).getUint32(0, true);
  const parts = names.map((_, i) => new Int16Array(data, 8 + i * BLOCK * 2, BLOCK));
  audio.player.port.postMessage({ do: "answer", sequence, parts });
}

function stop() {
  $("start").disabled = true;
  say("Stopping…");
  audio.player.port.postMessage({ do: "stop" });
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "stop" }));
  else socket.close();
}

$("start").onclick = () => (playing() ? stop() : start());

// ---- takes ----

function showTakes(takes) {
  if (!takes.length) return;
  $("takes").replaceChildren(...takes.map(({ name, parts }) => {
    const take = document.createElement("div");
    take.className = "take";
    const title = document.createElement("strong");
    title.textContent = name.replaceAll(".", ":");
    take.append(title, ...parts.map((part) => {
      const label = document.createElement("label");
      const player = document.createElement("audio");
      Object.assign(player, { controls: true, preload: "none", src: `/takes/${encodeURIComponent(name)}/${part}.wav` });
      label.append(part, player);
      return label;
    }));
    return take;
  }));
}

async function refreshTakes() {
  showTakes((await (await fetch("/setup")).json()).takes);
}

showTakes(setup.takes);
$("price").textContent = setup.dollarsPerMinute
  ? `About ${Math.round(setup.dollarsPerMinute * 500)} cents for five minutes, counted from Start. It stops by itself after ${setup.minutes} minutes, or when you close this page.`
  : "Rehearsal: made-up music, free.";

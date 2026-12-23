"""Offline listening test for Magenta RealTime 3 on a rented GPU. See README.md."""

import io
import json
import tempfile
from pathlib import Path

import modal

from engine import MODELS, download_image, download_models, engine_image, models, run_engine
from page import listening_page

# (label, does the model hear the chords, role, style)
VERSIONS = [
    ("bass-from-drums", False, "bass", "warm electric bass guitar, funk"),
    ("bass-from-drums-and-chords", True, "bass", "warm electric bass guitar, funk"),
    ("rhodes-from-drums-and-chords", True, "other", "warm Rhodes chords"),
]

app = modal.App("jam-partner-listening-test")


@app.function(image=download_image.add_local_python_source("page"), volumes={str(MODELS): models}, timeout=1200)
def prepare() -> None:
    download_models()


@app.function(image=engine_image.add_local_python_source("clips", "measure", "page"), gpu="L4", cpu=2, memory=8192,
              volumes={str(MODELS): models}, timeout=1200, max_containers=1, scaledown_window=2, retries=0)
def render() -> dict:
    import numpy as np
    import soundfile as sf

    from clips import RATE, chord_pad, load_clips
    from measure import beat_lock, chord_match

    def encode(audio) -> bytes:
        buffer = io.BytesIO()
        sf.write(buffer, audio / max(1.0, float(np.max(np.abs(audio)))), RATE, format="FLAC")
        return buffer.getvalue()

    files, results = {}, []
    with tempfile.TemporaryDirectory() as folder:
        heard, answer = Path(folder, "heard.wav"), Path(folder, "answer.wav")
        for clip_name, clip in load_clips().items():
            pad = chord_pad(clip)
            files[f"{clip_name}/drums.flac"] = encode(clip.audio)
            # The drummer's own timing against the same grid, to compare the model with.
            results.append({"clip": clip_name, "version": "drums", **beat_lock(clip.audio, clip)})
            for version, with_chords, role, style in VERSIONS:
                backing = clip.audio + pad if with_chords else clip.audio
                sf.write(heard, backing, RATE)
                run_engine("--wav", heard, answer, role, style)
                stem, _ = sf.read(answer, always_2d=True)
                stem = stem[: len(backing)]
                name = f"{clip_name}/{version}"
                files[f"{name}.flac"] = encode(stem + backing[: len(stem), None])
                files[f"{name}-alone.flac"] = encode(stem)
                mono = stem.mean(axis=1)
                results.append({
                    "clip": clip_name, "version": version, "style": style,
                    "level": float(np.sqrt(np.mean(mono**2))),
                    "chord_match": chord_match(mono, clip), **beat_lock(mono, clip),
                })
        # Same model fed in real time, to see whether this GPU keeps up. Uses the last clip.
        speed = run_engine("--stream", heard, answer, "bass", VERSIONS[0][3], "--pace")
    return {"files": files, "results": results, "live_speed": speed[-4000:]}


@app.local_entrypoint()
def main(out: str = "results") -> None:
    prepare.remote()
    report = render.remote()
    folder = Path(out)
    for name, data in report["files"].items():
        target = folder / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
    (folder / "index.html").write_text(listening_page(report["results"]), encoding="utf-8")
    summary = {"results": report["results"], "live_speed": report["live_speed"]}
    (folder / "report.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2))

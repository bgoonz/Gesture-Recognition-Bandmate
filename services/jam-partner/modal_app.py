"""Offline listening test for Magenta RealTime 3 on a rented GPU. See README.md."""

import io
import json
import subprocess
import tempfile
from pathlib import Path

import modal

from page import listening_page

MRT_CPP = "https://github.com/betweentwomidnights/mrt.cpp.git"
MRT_CPP_COMMIT = "de64e40bc27fc58597f2f2f85342e2ccd338dd73"
GGUF = "https://huggingface.co/thepatch/Magenta-RealTime-3-GGUF/resolve/c9924b9df4d30ead750c178499b590736fa69891"
GOOGLE = "https://huggingface.co/google/magenta-realtime-3/resolve/d432ee581d834114ee99e1b11cca1b1d91f5b61b"
MODEL, CODEC = "magenta-realtime-3-base-Q8_0.gguf", "spectrostream-mrt3-F32.gguf"
STYLE_FILES = ("spm.model", "text_encoder.tflite", "mapper.tflite", "pretrained_vector_quantizer.tflite")
MODELS = Path("/models")
ENGINE = "/build/bin/mrt-generate"

# (label, does the model hear the chords, role, style)
VERSIONS = [
    ("bass-from-drums", False, "bass", "warm electric bass guitar, funk"),
    ("bass-from-drums-and-chords", True, "bass", "warm electric bass guitar, funk"),
    ("rhodes-from-drums-and-chords", True, "other", "warm Rhodes chords"),
]

engine_image = (
    modal.Image.from_registry("nvidia/cuda:12.8.1-devel-ubuntu24.04", add_python="3.12")
    .apt_install("build-essential", "ca-certificates", "cmake", "git", "libicu-dev", "libsentencepiece-dev", "ninja-build")
    .pip_install("ai-edge-litert==2.4.1", "numpy", "scipy", "soundfile")
    .run_commands(
        f"git clone {MRT_CPP} /src && git -C /src checkout {MRT_CPP_COMMIT}"
        " && git -C /src submodule update --init --depth 1 ggml",
        "git clone --depth 1 --filter=blob:none --sparse --branch v2.4.1"
        " https://github.com/google-ai-edge/LiteRT.git /litert-sdk"
        " && git -C /litert-sdk sparse-checkout set litert/c litert/build_common",
        "mkdir -p /opt/litert /cuda-link"
        " && cp $(python -c 'import ai_edge_litert, pathlib;"
        ' print(pathlib.Path(ai_edge_litert.__file__).with_name("libLiteRt.so"))\') /opt/litert/'
        " && ln -s $(find /usr/local/cuda/targets -path '*/stubs/libcuda.so' -print -quit) /cuda-link/libcuda.so.1",
        # GGML_NATIVE=OFF: the machine that builds this isn't the one that runs it. 86 is the A10, 89 the L4.
        "cmake -S /src -B /build -G Ninja -DCMAKE_BUILD_TYPE=Release -DGGML_NATIVE=OFF"
        " -DMRT_CUDA=ON -DGGML_CUDA_GRAPHS=ON '-DCMAKE_CUDA_ARCHITECTURES=86;89'"
        " -DCMAKE_EXE_LINKER_FLAGS=-Wl,-rpath-link,/cuda-link"
        " -DMRT_MUSICCOCA=ON -DMRT_LITERT_INCLUDE_DIR=/litert-sdk -DMRT_LITERT_LIBRARY=/opt/litert/libLiteRt.so"
        " && cmake --build /build --target mrt-generate",
    )
    .env({"LD_LIBRARY_PATH": "/opt/litert"})
    .add_local_python_source("clips", "measure", "page")
)

download_image = modal.Image.debian_slim().apt_install("curl").add_local_python_source("page")

app = modal.App("jam-partner-listening-test")
models = modal.Volume.from_name("jam-partner-models", create_if_missing=True)


@app.function(image=download_image, volumes={str(MODELS): models}, timeout=1200)
def download_models() -> None:
    wanted = {MODEL: f"{GGUF}/{MODEL}", CODEC: f"{GGUF}/{CODEC}"}
    wanted |= {f"musiccoca/{name}": f"{GOOGLE}/resources/musiccoca/{name}" for name in STYLE_FILES}
    for name, url in wanted.items():
        target = MODELS / name
        if target.exists():
            continue
        target.parent.mkdir(exist_ok=True)
        partial = target.with_name(target.name + ".part")
        subprocess.run(["curl", "-fsSL", "--retry", "3", "-o", str(partial), url], check=True)
        partial.rename(target)
    models.commit()


def _engine(mode: str, source: Path, output: Path, role: str, style: str, *extra: str) -> str:
    command = [ENGINE, mode, MODELS / MODEL, MODELS / CODEC, source, output, "--backend", "cuda", "--role", role,
               "--musiccoca", MODELS / "musiccoca", "--prompt", style, "--seed", "42", *extra]
    output.unlink(missing_ok=True)  # the engine refuses to overwrite a file
    result = subprocess.run([str(part) for part in command], capture_output=True, text=True)
    if result.returncode:
        raise RuntimeError(f"mrt-generate failed ({result.returncode}): {result.stderr[-3000:]}")
    return result.stderr


@app.function(image=engine_image, gpu="L4", cpu=2, memory=8192, volumes={str(MODELS): models},
              timeout=1200, max_containers=1, scaledown_window=2, retries=0)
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
            files[f"{clip_name}/drums.flac"] = encode(clip.drums)
            # The drummer's own timing against the same grid, to compare the model with.
            results.append({"clip": clip_name, "version": "drums", **beat_lock(clip.drums, clip)})
            for version, with_chords, role, style in VERSIONS:
                backing = clip.drums + pad if with_chords else clip.drums
                sf.write(heard, backing, RATE)
                _engine("--wav", heard, answer, role, style)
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
        speed = _engine("--stream", heard, answer, "bass", VERSIONS[0][3], "--pace")
    return {"files": files, "results": results, "live_speed": speed[-4000:]}


@app.local_entrypoint()
def main(out: str = "results") -> None:
    download_models.remote()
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

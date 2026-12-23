"""The model and the program that runs it on Modal, shared by both tests."""

import subprocess
from pathlib import Path

import modal

MRT_CPP = "https://github.com/betweentwomidnights/mrt.cpp.git"
MRT_CPP_COMMIT = "de64e40bc27fc58597f2f2f85342e2ccd338dd73"
GGUF = "https://huggingface.co/thepatch/Magenta-RealTime-3-GGUF/resolve/c9924b9df4d30ead750c178499b590736fa69891"
GOOGLE = "https://huggingface.co/google/magenta-realtime-3/resolve/d432ee581d834114ee99e1b11cca1b1d91f5b61b"
# Lighter, for three copies on one GPU.
LIVE_MODEL = "magenta-realtime-3-base-Q4_K_M.gguf"
MODEL, CODEC = "magenta-realtime-3-base-Q8_0.gguf", "spectrostream-mrt3-F32.gguf"
STYLE_FILES = ("spm.model", "text_encoder.tflite", "mapper.tflite", "pretrained_vector_quantizer.tflite")
MODELS = Path("/models")
ENGINE = "/build/bin/mrt-generate"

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
    .add_local_python_source("engine")
)

download_image = modal.Image.debian_slim().apt_install("curl").add_local_python_source("engine")

models = modal.Volume.from_name("jam-partner-models", create_if_missing=True)


def download_models() -> None:
    wanted = {name: f"{GGUF}/{name}" for name in (MODEL, LIVE_MODEL, CODEC)}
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


def run_engine(mode: str, source: Path, output: Path, role: str, style: str, *extra: str) -> str:
    command = [ENGINE, mode, MODELS / MODEL, MODELS / CODEC, source, output, "--backend", "cuda", "--role", role,
               "--musiccoca", MODELS / "musiccoca", "--prompt", style, "--seed", "42", *extra]
    output.unlink(missing_ok=True)  # the engine refuses to overwrite a file
    result = subprocess.run([str(part) for part in command], capture_output=True, text=True)
    if result.returncode:
        raise RuntimeError(f"mrt-generate failed ({result.returncode}): {result.stderr[-3000:]}")
    return result.stderr

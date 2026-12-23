"""Rents the GPU for one session. Nothing stays online after the session ends."""

import os

import modal

from engine import MODELS, engine_image, models
from live.wire import SESSION_SECONDS

ENVIRONMENT = "bandmate"
GPU = "L40S"
CORES, MEMORY_GB = 4, 16
REGION, REGION_PRICE = "us", 1.15
STARTING_SECONDS = 180

# Dollars per hour, from `modal billing rates` on December 23, 2026.
GPU_PRICE = {"L4": 0.74, "A10": 0.99, "L40S": 1.99, "A100-40GB": 2.19, "H100": 4.29}
CORE_PRICE, GB_PRICE = 0.0473, 0.008


def dollars_per_second(gpu: str) -> float:
    return REGION_PRICE * (GPU_PRICE.get(gpu, 0) + CORES * CORE_PRICE + MEMORY_GB * GB_PRICE) / 3600


def make_app(key: str, gpu: str = GPU, fake: bool = False) -> tuple[modal.App, modal.Function]:
    """An app that lives only as long as `app.run()`. With `fake`, no GPU and no model."""
    app = modal.App("jam-partner-live")

    @app.function(
        image=engine_image.add_local_python_source("live"),
        gpu=None if fake else gpu,
        cpu=CORES,
        memory=MEMORY_GB * 1024,
        volumes={str(MODELS): models},
        secrets=[modal.Secret.from_dict({"JAM_KEY": key, "JAM_ENGINE": "fake" if fake else "real"})],
        region=REGION,
        max_containers=1,
        scaledown_window=2,
        timeout=STARTING_SECONDS + SESSION_SECONDS + 30,
        serialized=True,  # it is made fresh for each session, so it can't be found by name
    )
    @modal.asgi_app()
    def band():
        from live.band import asgi_app

        return asgi_app(os.environ["JAM_KEY"])

    return app, band

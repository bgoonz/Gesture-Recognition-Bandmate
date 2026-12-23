"""Saves a session's guitar and band as WAV files that line up with each other."""

from datetime import datetime
from pathlib import Path

import numpy as np
import soundfile as sf

from live.wire import BLOCK, FROM_BAND, LEAD, RATE, TO_BAND

TAKES = Path(__file__).parent.parent / "results" / "takes"


class Take:
    def __init__(self, instruments: list[str]):
        self.folder = TAKES / datetime.now().strftime("%Y-%m-%d %H.%M.%S")
        self.folder.mkdir(parents=True)
        self.instruments = instruments
        self._files = {name: sf.SoundFile(self.folder / f"{name}.wav", "w", RATE, 1, "PCM_16")
                       for name in ["guitar", *instruments]}
        for name in instruments:  # the band's first block belongs LEAD blocks in
            self._files[name].write(np.zeros(LEAD * BLOCK, "<i2"))

    def guitar(self, message: bytes) -> None:
        self._files["guitar"].write(np.frombuffer(message, "<i2", offset=TO_BAND.size))

    def band(self, message: bytes) -> None:
        parts = np.frombuffer(message, "<i2", offset=FROM_BAND.size).reshape(len(self.instruments), BLOCK)
        for name, part in zip(self.instruments, parts):
            self._files[name].write(part)

    def finish(self, volumes: dict[str, float]) -> str | None:
        """Add a mix at the volumes that were set last. Nothing is kept if nothing was played."""
        for file in self._files.values():
            file.close()
        length = sf.info(self.folder / "guitar.wav").frames
        if not length:
            for name in self._files:
                (self.folder / f"{name}.wav").unlink()
            self.folder.rmdir()
            return None
        mix = np.zeros(length, np.float32)
        for name in self._files:
            audio, _ = sf.read(self.folder / f"{name}.wav", frames=length, dtype="float32")
            mix[: len(audio)] += volumes.get(name, 1.0) * audio
        loudest = float(np.max(np.abs(mix), initial=0))
        sf.write(self.folder / "together.wav", mix / max(1.0, loudest), RATE)
        return self.folder.name


def list_takes() -> list[dict]:
    order = ["together", "guitar", "drums", "bass", "keyboard", "band"]
    folders = sorted((f for f in TAKES.glob("*") if (f / "together.wav").exists()), reverse=True)
    return [{"name": f.name, "parts": sorted((p.stem for p in f.glob("*.wav")), key=order.index)} for f in folders[:10]]

"""Test inputs: real drummers from the Groove MIDI Dataset, plus a synthetic chord pad."""

import csv
import io
import urllib.request
import zipfile
from dataclasses import dataclass

import numpy as np
import soundfile as sf
from scipy.signal import butter, resample_poly, sosfilt

RATE = 48_000
SECONDS = 60
BEATS_PER_CHORD = 8  # two bars of 4/4
GROOVE_ZIP = "https://storage.googleapis.com/magentadata/datasets/groove/groove-v1.0.0.zip"

# A minor, F, C, G. The MIDI root of each chord comes first.
CHORDS = [("Am", (57, 60, 64)), ("F", (53, 57, 60)), ("C", (48, 52, 55)), ("G", (55, 59, 62))]


@dataclass(frozen=True)
class Source:
    drummer_file: str
    # Playback speed at the start and end of the clip. (1, 1) leaves it alone.
    speed: tuple[float, float] = (1.0, 1.0)


SOURCES = {
    "steady": Source("drummer1/session3/16_funk_117_beat_4-4.wav"),
    "fills": Source("drummer8/session1/28_rock_102_beat_4-4.wav"),
    "speeds-up": Source("drummer1/session3/16_funk_117_beat_4-4.wav", (0.93, 1.10)),
}


@dataclass(frozen=True)
class Clip:
    audio: np.ndarray  # what the player played
    beats: np.ndarray  # time of every beat, in seconds

    @property
    def seconds(self) -> float:
        return len(self.audio) / RATE

    def first(self, beats: int) -> "Clip":
        """The clip cut short after this many beats."""
        return Clip(self.audio[: int(self.beats[beats] * RATE)], self.beats[:beats])


class _RemoteFile(io.RawIOBase):
    """Reads parts of a file over HTTP, so a few clips don't need the whole 5 GB archive."""

    def __init__(self, url: str):
        self.url, self.position = url, 0
        with urllib.request.urlopen(urllib.request.Request(url, method="HEAD")) as response:
            self.size = int(response.headers["Content-Length"])

    def readable(self) -> bool:
        return True

    def seekable(self) -> bool:
        return True

    def tell(self) -> int:
        return self.position

    def seek(self, offset: int, whence: int = io.SEEK_SET) -> int:
        self.position = offset + {io.SEEK_SET: 0, io.SEEK_CUR: self.position, io.SEEK_END: self.size}[whence]
        return self.position

    def readinto(self, buffer) -> int:
        end = min(self.position + len(buffer), self.size)
        if self.position >= end:
            return 0
        request = urllib.request.Request(self.url, headers={"Range": f"bytes={self.position}-{end - 1}"})
        with urllib.request.urlopen(request) as response:
            data = response.read()
        buffer[: len(data)] = data
        self.position += len(data)
        return len(data)


def _load(archive: zipfile.ZipFile, name: str) -> np.ndarray:
    audio, rate = sf.read(io.BytesIO(archive.read(f"groove/{name}")), always_2d=True)
    mono = resample_poly(audio.mean(axis=1), RATE, rate)
    return 0.7 * mono / np.max(np.abs(mono))


def load_clips() -> dict[str, Clip]:
    with zipfile.ZipFile(io.BufferedReader(_RemoteFile(GROOVE_ZIP), 1 << 20)) as archive:
        rows = csv.DictReader(io.StringIO(archive.read("groove/info.csv").decode()))
        tempo = {row["audio_filename"]: float(row["bpm"]) for row in rows}
        recordings = {name: _load(archive, name) for name in {s.drummer_file for s in SOURCES.values()}}

    clips = {}
    for label, source in SOURCES.items():
        recording = recordings[source.drummer_file]
        out_times = np.arange(SECONDS * RATE) / RATE
        start, end = source.speed
        # Position in the recording at each output sample. Changing speed also shifts the drums' pitch slightly.
        in_times = start * out_times + (end - start) * out_times**2 / (2 * SECONDS)
        drums = np.interp(in_times, np.arange(len(recording)) / RATE, recording, right=0.0)
        # The dataset was played to a click that starts at zero.
        beat_in = np.arange(0, in_times[-1], 60 / tempo[source.drummer_file])
        clips[label] = Clip(drums.astype(np.float32), np.interp(beat_in, in_times, out_times))
    return clips


def chord_spans(clip: Clip) -> list[tuple[float, float, int]]:
    """(start, end, index into CHORDS) for each chord in the clip."""
    edges = [*clip.beats[::BEATS_PER_CHORD], clip.seconds]
    return [(a, b, i % len(CHORDS)) for i, (a, b) in enumerate(zip(edges, edges[1:]))]


def chord_pad(clip: Clip, peak: float = 0.25, cutoff: int = 2_000) -> np.ndarray:
    pad = np.zeros(len(clip.audio))
    for start, end, chord in chord_spans(clip):
        first, last = int(start * RATE), min(int(end * RATE), len(pad))
        t = np.arange(last - first) / RATE
        voice = sum(
            np.sin(2 * np.pi * 440 * 2 ** ((note - 69) / 12) * harmonic * t) / harmonic**1.5
            for note in CHORDS[chord][1]
            for harmonic in range(1, 7)
        )
        fade = np.minimum(1, np.minimum(t, t[::-1]) / 0.03)
        pad[first:last] = voice * fade
    pad = sosfilt(butter(2, cutoff, fs=RATE, output="sos"), pad)
    return (peak * pad / np.max(np.abs(pad))).astype(np.float32)

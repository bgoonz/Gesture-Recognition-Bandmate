"""Rough numbers to set beside the listening test. They don't replace ears."""

import numpy as np
from scipy.signal import find_peaks, stft

from clips import CHORDS, RATE, Clip, chord_spans

SKIP_SECONDS = 8  # the model starts with nothing to go on
WINDOW, HOP = 8192, 480


def _spectrum(audio: np.ndarray, window: int):
    frequencies, times, values = stft(audio, RATE, nperseg=window, noverlap=window - HOP)
    return frequencies, times, np.abs(values)


def chord_match(stem: np.ndarray, clip: Clip) -> float:
    """Share of the stem's pitch energy that falls on notes of the current chord. Chance is about 0.25."""
    frequencies, times, magnitude = _spectrum(stem, WINDOW)
    usable = (frequencies > 50) & (frequencies < 1_000)
    classes = np.round(12 * np.log2(frequencies[usable] / 440) + 69).astype(int) % 12
    energy = magnitude[usable] ** 2
    inside = total = 0.0
    for start, end, chord in chord_spans(clip):
        if start < SKIP_SECONDS:
            continue
        frames = (times >= start) & (times < end)
        notes = {note % 12 for note in CHORDS[chord][1]}
        inside += energy[np.isin(classes, list(notes))][:, frames].sum()
        total += energy[:, frames].sum()
    return float(inside / total) if total else 0.0


def note_starts(stem: np.ndarray) -> np.ndarray:
    """When notes begin, in seconds."""
    _, times, magnitude = _spectrum(stem, 1024)
    flux = np.maximum(np.diff(np.log1p(100 * magnitude), axis=1), 0).sum(axis=0)
    peaks, _ = find_peaks(flux, height=flux.mean() + 1.5 * flux.std(), distance=8)
    return times[1:][peaks]


def beat_lock(stem: np.ndarray, clip: Clip) -> dict[str, float]:
    """How far note starts fall from the nearest 16th note. Random timing averages a quarter of a 16th."""
    onsets = note_starts(stem)
    onsets = onsets[onsets > SKIP_SECONDS]
    index = np.arange(len(clip.beats))
    grid = np.interp(np.arange(0, len(index) - 1, 0.25), index, clip.beats)
    onsets = onsets[onsets < grid[-1]]
    if not len(onsets):
        return {"onsets": 0, "median_error_ms": float("nan"), "random_error_ms": float("nan")}
    error = np.abs(onsets[:, None] - grid[None, :]).min(axis=1)
    return {
        "onsets": len(onsets),
        "median_error_ms": 1000 * float(np.median(error)),
        "random_error_ms": 1000 * float(np.diff(grid).mean() / 4),
    }

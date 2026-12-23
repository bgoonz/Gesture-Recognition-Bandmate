"""Stands in for the engine in tests: same command line and pipes, made-up music, no GPU."""

import argparse
import struct
import sys
import time

import numpy as np

from live.wire import BLOCK, LEAD, RATE

parser = argparse.ArgumentParser()
parser.add_argument("--role", required=True)
role = parser.parse_known_args()[0].role
pitch = {"bass": 82.4, "other": 329.6}.get(role)

for tick in range(sys.maxsize):
    heard = sys.stdin.buffer.read(BLOCK * 4)
    if len(heard) < BLOCK * 4:
        break
    t = (np.arange(BLOCK) + (tick + LEAD) * BLOCK) / RATE
    since_beat = t % 0.5
    if pitch:
        audio = 0.2 * np.sin(2 * np.pi * pitch * t) * np.exp(-4 * since_beat)
    else:
        audio = 0.4 * np.sin(2 * np.pi * 60 * since_beat) * np.exp(-30 * since_beat)
    sys.stdout.buffer.write(np.repeat((audio * 32767).astype("<i2"), 2).tobytes() + struct.pack("<III", 1000, 8000, 1000))
    sys.stdout.buffer.flush()
    time.sleep(0.01)

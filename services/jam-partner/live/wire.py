"""What the page, the server on this PC and the band in the cloud agree on.

A session starts with one JSON message. After that every message is one 40 ms block:
  to the band:   sequence number, then the guitar
  from the band: the sequence number it answers, slowest instrument's work in microseconds,
                 then one block per instrument, for LEAD blocks after the one it answers
Audio is mono, 48 kHz, signed 16-bit, little endian.
"""

import struct

RATE = 48_000
BLOCK = 1_920
BLOCK_SECONDS = BLOCK / RATE
# The model plays 320 ms ahead. The engine can hand over at most five blocks of that.
LEAD = 5

TO_BAND = struct.Struct("<I")
FROM_BAND = struct.Struct("<II")

SESSION_SECONDS = 600
SILENT_CONNECTION_SECONDS = 60

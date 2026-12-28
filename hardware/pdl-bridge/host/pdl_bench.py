#!/usr/bin/env python3
"""Send PDL v1 control frames to the isolated RP2350/ST7789 bench."""

from __future__ import annotations

import argparse
import struct
import sys
import time
import zlib

import serial

MAGIC = b"PDL1"
VERSION = 1
HEADER = struct.Struct("<4sBBIIH")
TRAILER = struct.Struct("<I")
T_HELLO = 0x01
T_HELLO_ACK = 0x02
T_SESSION_BEGIN = 0x10
T_SESSION_END = 0x11
T_HEARTBEAT = 0x12
T_ANIMATION_SELECT = 0x30

ANIMATIONS = {
    "pulse": 0,
    "wave": 1,
    "particles": 2,
    "spectrum": 3,
    "aurora": 4,
}


def encode_frame(kind: int, sequence: int, session: int, payload: bytes = b"") -> bytes:
    if len(payload) > 4096:
        raise ValueError("payload exceeds PDL v1 limit")
    head = HEADER.pack(MAGIC, VERSION, kind, sequence & 0xFFFFFFFF,
                       session & 0xFFFFFFFF, len(payload))
    body = head + payload
    return body + TRAILER.pack(zlib.crc32(body) & 0xFFFFFFFF)


def read_frame(port: serial.Serial, timeout_s: float) -> tuple[int, int, int, bytes]:
    deadline = time.monotonic() + timeout_s
    sync = bytearray()

    while time.monotonic() < deadline:
        byte = port.read(1)
        if not byte:
            continue
        sync += byte
        if len(sync) > 4:
            del sync[0]
        if bytes(sync) == MAGIC:
            break
    else:
        raise TimeoutError("no PDL frame received before timeout")

    rest = port.read(HEADER.size - 4)
    if len(rest) != HEADER.size - 4:
        raise TimeoutError("truncated PDL header")

    header = MAGIC + rest
    magic, version, kind, sequence, session, payload_len = HEADER.unpack(header)
    if magic != MAGIC or version != VERSION or payload_len > 4096:
        raise ValueError("invalid PDL response header")

    payload = port.read(payload_len)
    crc_bytes = port.read(TRAILER.size)
    if len(payload) != payload_len or len(crc_bytes) != TRAILER.size:
        raise TimeoutError("truncated PDL response")

    expected_crc, = TRAILER.unpack(crc_bytes)
    actual_crc = zlib.crc32(header + payload) & 0xFFFFFFFF
    if expected_crc != actual_crc:
        raise ValueError("PDL response CRC32 mismatch")

    return kind, sequence, session, payload


def main() -> int:
    parser = argparse.ArgumentParser(description="Control the separate PDL ST7789 bench panel")
    parser.add_argument("--port", required=True, help="USB CDC port, e.g. COM5 or /dev/ttyACM0")
    parser.add_argument("--animation", choices=ANIMATIONS, default="aurora")
    parser.add_argument("--duration", type=float, default=20.0)
    args = parser.parse_args()

    if args.duration <= 0:
        parser.error("--duration must be positive")

    session_id = 0x50444731
    sequence = 1

    try:
        with serial.Serial(args.port, 115200, timeout=0.08, write_timeout=2) as port:
            time.sleep(0.25)
            port.reset_input_buffer()
            port.write(encode_frame(T_HELLO, sequence, session_id))
            sequence += 1

            kind, _response_sequence, response_session, payload = read_frame(port, 3.0)
            if kind != T_HELLO_ACK or response_session != session_id:
                raise RuntimeError("device did not return a matching HELLO_ACK")
            if len(payload) < 8 or payload[7] != 1:
                raise RuntimeError("device is not identified as the isolated bench panel")
            width = payload[2] | (payload[3] << 8)
            height = payload[4] | (payload[5] << 8)
            print(f"PDL device ready: {width}x{height}, bench mode only")

            port.write(encode_frame(T_SESSION_BEGIN, sequence, session_id))
            sequence += 1
            port.write(encode_frame(
                T_ANIMATION_SELECT, sequence, session_id,
                bytes((ANIMATIONS[args.animation], 0))
            ))
            sequence += 1
            print(f"Animation {args.animation} selected for {args.duration:.1f}s")

            deadline = time.monotonic() + args.duration
            while time.monotonic() < deadline:
                port.write(encode_frame(T_HEARTBEAT, sequence, session_id))
                sequence = (sequence + 1) & 0xFFFFFFFF
                time.sleep(0.4)

            port.write(encode_frame(T_SESSION_END, sequence, session_id))
            print("Bench session ended.")
            return 0

    except (serial.SerialException, TimeoutError, ValueError, RuntimeError) as exc:
        print(f"PDL bench error: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())

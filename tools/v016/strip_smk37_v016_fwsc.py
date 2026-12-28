#!/usr/bin/env python3
"""Safely de-interleave the official SMK-37 Pro V016 .fwsc package.

This only reads the factory package and writes an unpacked .ufw copy.
It never communicates with a keyboard or modifies firmware.
"""
from __future__ import annotations

import argparse
import hashlib
from pathlib import Path
import sys

BLOCK_SIZE = 0x30
PAYLOAD_SIZE = 0x2F
BLOCK_COUNT = 36
IDENTITY = b"SMK-37 Pro_016"
EXPECTED_SIZE = 705_252
EXPECTED_SHA256 = "2d98ce72530e71d617384963423820536f094501299e2cfec0a8d3c3fb6bcfb0"


def expected_marker(index: int) -> int:
    if index < len(IDENTITY):
        return (IDENTITY[index] + index + 1) & 0xFF
    return 0x7D


def deinterleave(package: bytes) -> bytes:
    if len(package) != EXPECTED_SIZE:
        raise ValueError(
            f"Unexpected V016 package size: {len(package)} (expected {EXPECTED_SIZE})"
        )
    digest = hashlib.sha256(package).hexdigest()
    if digest != EXPECTED_SHA256:
        raise ValueError(
            "Factory package SHA-256 mismatch; refusing to parse a different image. "
            f"Got {digest}"
        )

    header = bytearray()
    for index in range(BLOCK_COUNT):
        start = index * BLOCK_SIZE
        block = package[start : start + BLOCK_SIZE]
        if len(block) != BLOCK_SIZE:
            raise ValueError(f"Truncated interleave block {index}")
        marker = block[PAYLOAD_SIZE]
        expected = expected_marker(index)
        if marker != expected:
            raise ValueError(
                f"Interleave marker mismatch at block {index}: "
                f"got 0x{marker:02X}, expected 0x{expected:02X}"
            )
        header.extend(block[:PAYLOAD_SIZE])

    return bytes(header) + package[BLOCK_COUNT * BLOCK_SIZE :]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, help="Official SMK37-Pro-V16.fwsc")
    parser.add_argument("output", type=Path, help="Destination .ufw path")
    args = parser.parse_args()

    package = args.input.read_bytes()
    result = deinterleave(package)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_bytes(result)

    print(f"Input bytes: {len(package)}")
    print(f"Input SHA-256: {hashlib.sha256(package).hexdigest()}")
    print(f"Removed interleave markers: {BLOCK_COUNT}")
    print(f"Output bytes: {len(result)}")
    print(f"Output SHA-256: {hashlib.sha256(result).hexdigest()}")
    print("Package identity: SMK-37 Pro V016")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except (OSError, ValueError) as error:
        print(f"ERROR: {error}", file=sys.stderr)
        raise SystemExit(2)

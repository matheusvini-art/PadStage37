#!/usr/bin/env python3
"""Wrap a raw JieLi pi32v2 SMK-37 app.bin in a minimal ELF32 container."""
from __future__ import annotations

import argparse
from pathlib import Path
import struct

BASE = 0x02000120
ELF_LOAD_OFFSET = 0x120
ELF_ALIGN = 0x1000


def wrap(app: bytes) -> bytes:
    if not app:
        raise ValueError("app.bin is empty")
    ident = b"\x7fELF" + bytes((1, 1, 1, 0)) + bytes(8)
    # ELF32, little-endian, executable, JieLi pi32v2 e_machine = 241.
    header = struct.pack(
        "<16sHHIIIIIHHHHHH",
        ident, 2, 241, 1, BASE, 52, 0, 0,
        52, 32, 1, 0, 0, 0
    )
    program = struct.pack(
        "<IIIIIIII",
        1, ELF_LOAD_OFFSET, BASE, BASE,
        len(app), len(app), 5, ELF_ALIGN
    )
    prefix = header + program
    if len(prefix) > ELF_LOAD_OFFSET:
        raise ValueError("ELF headers overlap the app load segment")
    return prefix + bytes(ELF_LOAD_OFFSET - len(prefix)) + app


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("app_bin", type=Path)
    parser.add_argument("output_elf", type=Path)
    args = parser.parse_args()
    elf = wrap(args.app_bin.read_bytes())
    args.output_elf.parent.mkdir(parents=True, exist_ok=True)
    args.output_elf.write_bytes(elf)
    print(f"ELF written: {args.output_elf} ({len(elf)} bytes)")
    print(f"Entry/load address: 0x{BASE:08X}; e_machine=241 (pi32v2)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

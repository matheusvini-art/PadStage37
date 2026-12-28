#!/usr/bin/env python3
"""Wrap a raw JieLi pi32v2 app.bin in an ELF32 relocatable object with a .fw section.

The vendor objdump disassembles executable ELF sections; a PT_LOAD-only executable
has no section table and therefore produces an empty disassembly.
"""
from __future__ import annotations

import argparse
from pathlib import Path
import struct

BASE = 0x02000120
APP_OFFSET = 0x40
ALIGN = 4


def align(value: int, alignment: int) -> int:
    return (value + alignment - 1) & ~(alignment - 1)


def wrap(app: bytes) -> bytes:
    if not app:
        raise ValueError("app.bin is empty")

    names = b"\x00.fw\x00.shstrtab\x00"
    names_offset = align(APP_OFFSET + len(app), 4)
    section_headers_offset = align(names_offset + len(names), 4)

    ident = b"\x7fELF" + bytes((1, 1, 1, 0)) + bytes(8)
    # ELF32, little-endian, ET_REL, JieLi pi32v2 e_machine = 241.
    header = struct.pack(
        "<16sHHIIIIIHHHHHH",
        ident, 1, 241, 1, 0, 0, section_headers_offset, 0,
        52, 0, 0, 40, 3, 2
    )

    # null section
    null = bytes(40)
    # .fw: app's bytes at the verified V016 execution base.
    fw = struct.pack(
        "<IIIIIIIIII",
        1,        # sh_name -> ".fw"
        1,        # SHT_PROGBITS
        0x6,      # SHF_ALLOC | SHF_EXECINSTR
        BASE,
        APP_OFFSET,
        len(app),
        0, 0,
        ALIGN,
        0
    )
    # .shstrtab
    shstrtab = struct.pack(
        "<IIIIIIIIII",
        5, 3, 0, 0, names_offset, len(names), 0, 0, 1, 0
    )

    image = bytearray(header)
    if len(image) > APP_OFFSET:
        raise ValueError(f"ELF header exceeds app offset: {len(image)}")
    image.extend(bytes(APP_OFFSET - len(image)))
    image.extend(app)
    image.extend(bytes(names_offset - len(image)))
    image.extend(names)
    image.extend(bytes(section_headers_offset - len(image)))
    image.extend(null)
    image.extend(fw)
    image.extend(shstrtab)
    return bytes(image)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("app_bin", type=Path)
    parser.add_argument("output_elf", type=Path)
    args = parser.parse_args()
    elf = wrap(args.app_bin.read_bytes())
    args.output_elf.parent.mkdir(parents=True, exist_ok=True)
    args.output_elf.write_bytes(elf)
    print(f"ELF written: {args.output_elf} ({len(elf)} bytes)")
    print(f".fw section address: 0x{BASE:08X}; e_machine=241 (pi32v2)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

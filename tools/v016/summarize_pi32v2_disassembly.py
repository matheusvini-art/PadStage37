#!/usr/bin/env python3
"""Summarize stock V016 MMIO references without printing vendor disassembly."""
from __future__ import annotations

import argparse
from pathlib import Path
import re
import struct

BASE = 0x02000120
CONTEXT_PCS = (
    0x020077AA, 0x020078E4, 0x02007D18, 0x02008D0C, 0x02008DE8,
    0x0200995A, 0x0201190E, 0x02036CD2, 0x0203721E, 0x020396BC,
    0x02039866, 0x02039882, 0x0203989A, 0x020398EC, 0x02039996,
    0x02071680,
    0x02004FEE, 0x0201B452, 0x0201EB4A, 0x020244F4, 0x0202E004,
    0x02004E20, 0x02004FD6, 0x0201B41C, 0x0201B552, 0x0201E1A0, 0x020244E6,
    0x0202DDB6, 0x0202DE62, 0x020913CA,
)
TARGETS = {
    "USB controller base 0x11800": ("71680", "0x11800", "0x00011800"),
    "SPI1 LCD base 0x11D00": ("72960", "0x11d00", "0x00011d00"),
    "IOMAP_CON1 0x51020": ("331808", "0x51020", "0x00051020"),
    "UART1 base 0x12100": ("73984", "0x12100", "0x00012100"),
}


def pc_of(line: str) -> int | None:
    match = re.search(r"(?<![0-9A-Za-z])(?:0x)?([0-9a-fA-F]{6,8}):(?:\s|$)", line)
    return int(match.group(1), 16) if match else None


def summarize(disassembly: Path, app_path: Path) -> list[str]:
    lines = disassembly.read_text(errors="replace").splitlines()
    app = app_path.read_bytes()
    out = [f"Disassembly line count: {len(lines)}"]

    for label, tokens in TARGETS.items():
        pcs = []
        for line in lines:
            if any(token.lower() in line.lower() for token in tokens):
                pc = pc_of(line)
                if pc is not None and pc not in pcs:
                    pcs.append(pc)
        out.append(f"{label}: {len(pcs)} references")
        out.append("  PCs: " + (", ".join(f"0x{pc:08X}" for pc in pcs[:32]) or "none"))

    pc_index = {}
    for index, line in enumerate(lines):
        pc = pc_of(line)
        if pc is not None:
            pc_index[pc] = index
    out.append("\\nSelected peripheral/task instruction contexts (short excerpt):")
    for target in CONTEXT_PCS:
        index = pc_index.get(target)
        out.append(f"\\nPC 0x{target:08X}:")
        if index is None:
            out.append("  no exact disassembly line")
            continue
        start, end = max(0, index - 8), min(len(lines), index + 13)
        for line in lines[start:end]:
            address = pc_of(line)
            if address is not None:
                out.append(f"  0x{address:08X}")
    for term in ("midi_route", "usb_update_mode", "SMK-37 Pro_016"):
        encoded = term.encode("ascii")
        at = app.find(encoded)
        if at < 0:
            out.append(f"String {term!r}: not found")
            continue
        address = BASE + at
        tokens = (f"0x{address:08x}", f"0x{address:08X}", str(address))
        refs = []
        for line in lines:
            if any(token in line for token in tokens):
                pc = pc_of(line)
                if pc is not None and pc not in refs:
                    refs.append(pc)
        pointer = struct.pack("<I", address)
        data_refs = []
        cursor = 0
        while True:
            cursor = app.find(pointer, cursor)
            if cursor < 0:
                break
            data_refs.append(cursor)
            cursor += 1
        out.append(f"String {term!r}: file+0x{at:X}, XIP 0x{address:08X}")
        out.append("  disassembly literal references: " + (", ".join(f"0x{pc:08X}" for pc in refs[:32]) or "none found"))
        out.append("  little-endian pointer table offsets: " + (", ".join(f"0x{offset:X}" for offset in data_refs[:32]) or "none found"))
    return out


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("disassembly", type=Path)
    parser.add_argument("app_bin", type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    result = "\n".join(summarize(args.disassembly, args.app_bin)) + "\n"
    if args.output:
        args.output.write_text(result)
    print(result, end="")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

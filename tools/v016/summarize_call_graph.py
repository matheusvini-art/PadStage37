#!/usr/bin/env python3
"""Build a compact call-target map for V016 USB/LCD/task entry analysis.

The raw proprietary disassembly remains in the ephemeral CI runner and is not
uploaded. This report emits only addresses and abstract operation categories.
"""
from __future__ import annotations

import argparse
from collections import Counter
from pathlib import Path
import re

MMIO_PCS = (
    0x020077AA, 0x020078E4, 0x02007D18, 0x02008D0C, 0x02008DE8,
    0x0200995A, 0x0201190E, 0x02036CD2, 0x0203721E, 0x020396BC,
    0x02039866, 0x02039882, 0x0203989A, 0x020398EC, 0x02039996,
    0x02071680,
    0x02004FEE, 0x0201B452, 0x0201EB4A, 0x020244F4, 0x0202E004,
    0x02004E20, 0x02004FD6, 0x0201B41C, 0x0201B552, 0x0201E1A0, 0x020244E6,
    0x0202DDB6, 0x0202DE62, 0x020913CA,
)


def fields(line: str):
    match = re.search(r"(?<![0-9A-Za-z])(?:0x)?([0-9a-fA-F]{6,8}):(?:\s|$)", line)
    if not match:
        return None
    pc = int(match.group(1), 16)
    mnemonic = line.split("\t")[-1].strip().lower()
    return pc, mnemonic


def call_target(mnemonic: str):
    if not mnemonic.startswith("call "):
        return None
    match = re.search(r":\s*([0-9a-fA-F]{6,8})\s*>", mnemonic)
    return int(match.group(1), 16) if match else None


def op_kind(mnemonic: str) -> str:
    if mnemonic.startswith("call "):
        return "call"
    if mnemonic.startswith(("if ", "goto ", "jz", "jnz", "ifs", "ifns")):
        return "branch"
    if "[" in mnemonic and "]" in mnemonic:
        if re.match(r"\[[^]]+\]\s*=", mnemonic):
            return "memory-write"
        if re.search(r"=\s*\[", mnemonic):
            return "memory-read"
        return "memory-op"
    if mnemonic.startswith(("push", "pop", "rts", "reti", "rti")):
        return "stack/control"
    return "compute"


def summarize(path: Path) -> str:
    instructions = []
    by_pc = {}
    call_counts = Counter()

    for line in path.read_text(errors="replace").splitlines():
        item = fields(line)
        if item is None:
            continue
        pc, mnemonic = item
        instructions.append((pc, mnemonic))
        by_pc[pc] = mnemonic
        target = call_target(mnemonic)
        if target is not None:
            call_counts[target] += 1

    prologue_entries = sorted(
        target for target in call_counts
        if by_pc.get(target, "").startswith("push")
    )
    out = [
        f"Decoded instructions: {len(instructions)}",
        f"Direct-call targets: {len(call_counts)}",
        f"Call targets beginning with a stack prologue: {len(prologue_entries)}",
        "",
        "Selected USB/LCD/task reference PCs (candidate containing function is inferred):"
    ]

    def candidate_entry(pc: int):
        earlier = [entry for entry in prologue_entries if entry <= pc]
        return earlier[-1] if earlier else None

    for pc in MMIO_PCS:
        mnemonic = by_pc.get(pc)
        if mnemonic is None:
            out.append(f"0x{pc:08X}: no decoded instruction")
            continue
        start = candidate_entry(pc)
        target = call_target(mnemonic)
        extra = f", call-target=0x{target:08X}" if target is not None else ""
        out.append(
            f"0x{pc:08X}: {op_kind(mnemonic)}, candidate-entry="
            f"{'0x%08X' % start if start is not None else 'unknown'}{extra}"
        )

    out.append("")
    out.append("Most frequent direct-call targets in the decoded image:")
    for target, count in call_counts.most_common(40):
        out.append(f"0x{target:08X}: {count} calls")

    return "\n".join(out) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("disassembly", type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    report = summarize(args.disassembly)
    if args.output:
        args.output.write_text(report)
    print(report, end="")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

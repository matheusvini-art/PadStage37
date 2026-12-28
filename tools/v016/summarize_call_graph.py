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
    m = re.search(r"(?<![0-9A-Za-z])(?:0x)?([0-9a-fA-F]{6,8}):(?:\\s|$)", line)
    if not m:
        return None
    pc = int(m.group(1), 16)
    mnemonic = line.split("\\t")[-1].strip().lower()
    return pc, mnemonic


def call_target(mnemonic: str):
    if not mnemonic.startswith("call "):
        return None
    m = re.search(r":\\s*([0-9a-fA-F]{6,8})\\s*>", mnemonic)
    return int(m.group(1), 16) if m else None


def op_kind(mnemonic: str) -> str:
    if mnemonic.startswith("call "):
        return "call"
    if mnemonic.startswith(("if ", "goto ", "jz", "jnz", "ifs", "ifns")):
        return "branch"
    if "[" in mnemonic and "]" in mnemonic:
        if re.match(r"\\[[^]]+\\]\\s*=", mnemonic):
            return "memory-write"
        if "=\\s*\\[", mnemonic:
            return "memory-read"
        return "memory-op"
    if mnemonic.startswith(("push", "pop", "rts", "reti", "rti")):
        return "stack/control"
    return "compute"


def summarize(path: Path) -> str:
    records = []
    by_pc = {}
    calls = Counter()
    for line in path.read_text(errors="replace").splitlines():
        item = fields(line)
        if item is None:
            continue
        pc, mnemonic = item
        records.append((pc, mnemonic))
        by_pc[pc] = mnemonic
        target = call_target(mnemonic)
        if target is not None:
            calls[target] += 1

    call_targets = set(calls)
    entries = sorted(
        target for target in call_targets
        if by_pc.get(target, "").startswith("push")
    )

    out = [f"Decoded instructions: {len(records)}",
           f"Direct-call targets: {len(call_targets)}",
           f"Call targets beginning with a stack prologue: {len(entries)}"]

    def context(pc: int):
        starts = [entry for entry in entries if entry <= pc]
        start = starts[-1] if starts else None
        if start is None:
            return None, []
        later = [entry for entry in entries if entry > start]
        end = later[0] if later else (records[-1][0] + 1)
        inner_calls = [(at, call_target(mn)) for at, mn in records
                       if start <= at < end and call_target(mn) is not None]
        return start, inner_calls

    out.append("\\nMMIO / USB / LCD / task-reference function candidates:")
    for pc in MMIO_PCS:
        if pc not in by_pc:
            out.append(f"0x{pc:08X}: no decoded instruction")
            continue
        start, inner_calls = context(pc)
        out.append(f"0x{pc:08X}: {op_kind(by_pc[pc])}, candidate function "
                   f"{'0x%08X' % start if start is not None else 'unknown'}, "
                   f"{len(inner_calls)} direct calls")
        if inner_calls:
            targets = sorted({target for _, target in inner_calls})
            out.append("  call targets: " + ", ".join(f"0x{x:08X}" for x in targets[:24]))

    out.append("\\nFunctions frequently called near selected MMIO/task paths:")
    selected = set(MMIO_PCS)
    selected_starts = set()
    for pc in selected:
        start, _ = context(pc)
        if start is not None:
            selected_starts.add(start)
    counts = Counter()
    for pc, mnemonic in records:
        if any(start <= pc < next((e for e in entries if e > start), records[-1][0] + 1)
               for start in selected_starts):
            target = call_target(mnemonic)
            if target is not None:
                counts[target] += 1
    for target, count in counts.most_common(30):
        out.append(f"0x{target:08X} called {count}x (global {calls[target]}x)")

    return "\\n".join(out) + "\\n"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("disassembly", type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    result = summarize(args.disassembly)
    if args.output:
        args.output.write_text(result)
    print(result, end="")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

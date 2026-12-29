#!/usr/bin/env python3
"""Map V016 dynamic PC-profile deltas to approximate direct-call owners.

The output contains addresses, counts and abstract operation classes only.
It intentionally omits raw disassembly and instruction text.
"""
from __future__ import annotations
import argparse
from bisect import bisect_right
from collections import Counter
import json
from pathlib import Path
import re

PC_RE = re.compile(r"(?<![0-9A-Za-z])(?:0x)?([0-9a-fA-F]{6,8}):(?:\s|$)")
CALL_RE = re.compile(r":\s*([0-9a-fA-F]{6,8})\s*>")

USB_PCS = (
    0x020077AA, 0x020078E4, 0x02007D18, 0x02008D0C, 0x02008DE8,
    0x02007908, 0x0200790A, 0x0200790E, 0x02007910,
    0x0200995A, 0x0201190E, 0x02036CD2, 0x0203721E, 0x020396BC,
    0x02039866, 0x02039882, 0x0203989A, 0x020398EC, 0x02039996,
    0x02071680,
)
LCD_PCS = (
    0x02004FEE, 0x0201B452, 0x0201EB4A, 0x020244F4, 0x0202E004,
    0x02004E20, 0x02004FD6, 0x0201B41C, 0x0201B552, 0x0201E1A0,
    0x020244E6,
)
MIDI_ROUTE_XREFS = (0x0202DDB6, 0x0202DE62)

def parse_disassembly(path: Path):
    by_pc = {}
    calls = []
    for line in path.read_text(errors="replace").splitlines():
        match = PC_RE.search(line)
        if not match:
            continue
        pc = int(match.group(1), 16)
        asm = line.split("\t")[-1].strip().lower()
        by_pc[pc] = asm
        if asm.startswith("call "):
            target = CALL_RE.search(asm)
            if target:
                calls.append(int(target.group(1), 16))
    entries = sorted(set(calls))
    def owner(pc: int):
        index = bisect_right(entries, pc) - 1
        return entries[index] if index >= 0 else None
    usb_owners = {owner(pc) for pc in USB_PCS}
    lcd_owners = {owner(pc) for pc in LCD_PCS}
    midi_route_owners = {owner(pc) for pc in MIDI_ROUTE_XREFS}
    def kind(asm: str):
        if asm.startswith("call "): return "call"
        if asm.startswith(("if ", "goto ", "jz", "jnz", "ifs", "ifns")): return "branch"
        if "[" in asm and "]" in asm:
            if re.match(r"\[[^]]+\]\s*=", asm): return "memory-write"
            if re.search(r"=\s*\[", asm): return "memory-read"
            return "memory-op"
        if asm.startswith(("push", "pop", "rts", "reti", "rti")): return "stack/control"
        return "compute"
    return by_pc, entries, owner, usb_owners, lcd_owners, midi_route_owners, kind

def parse_profile(path: Path):
    values = Counter()
    for line in path.read_text(errors="replace").splitlines():
        parts = line.split()
        if len(parts) != 3 or parts[0] != "0":
            continue
        pc = int(parts[1], 16)
        values[pc] += int(parts[2])
    if not values:
        raise ValueError(f"No CPU0 profile samples in {path}")
    return values

def summarize(disassembly: Path, profile_dir: Path, top_n: int = 30):
    by_pc, entries, owner, usb_owners, lcd_owners, midi_owners, kind = parse_disassembly(disassembly)
    baseline = parse_profile(profile_dir / "baseline.prof")
    result = {
        "method": "profile sample deltas mapped to nearest direct-call target",
        "function_boundary_caveat": "Inferred owner uses direct CALL targets only; indirect calls, callbacks and task queues are not resolved.",
        "baseline_cpu0_samples": sum(baseline.values()),
        "direct_call_targets_used_as_approximate_entries": len(entries),
        "candidate_owner_sets": {
            "usb": [f"0x{x:08X}" for x in sorted(x for x in usb_owners if x is not None)],
            "lcd_spi1": [f"0x{x:08X}" for x in sorted(x for x in lcd_owners if x is not None)],
            "midi_route_string_xrefs": [f"0x{x:08X}" for x in sorted(x for x in midi_owners if x is not None)],
        },
        "comparisons": {}
    }
    def row(pc, delta, current):
        entry = owner(pc)
        asm_kind = kind(by_pc.get(pc, ""))
        tags = []
        if entry in usb_owners: tags.append("usb-candidate-owner")
        if entry in lcd_owners: tags.append("lcd-spi1-candidate-owner")
        if entry in midi_owners: tags.append("midi-route-string-owner")
        return {
            "pc": f"0x{pc:08X}", "owner": f"0x{entry:08X}" if entry is not None else None,
            "operation_class": asm_kind, "baseline_samples": baseline[pc],
            "session_samples": current[pc], "delta": delta, "candidate_tags": tags
        }
    for name in ("cable-0", "cable-1", "cable-2"):
        current = parse_profile(profile_dir / f"{name}.prof")
        keys = set(baseline) | set(current)
        delta = {pc: current[pc] - baseline[pc] for pc in keys}
        pos = sorted(((pc,d) for pc,d in delta.items() if d>0), key=lambda item:(-item[1],item[0]))[:top_n]
        neg = sorted(((pc,d) for pc,d in delta.items() if d<0), key=lambda item:(item[1],item[0]))[:top_n]
        result["comparisons"][name] = {
            "cpu0_samples": sum(current.values()),
            "positive_deltas": [row(pc,d,current) for pc,d in pos],
            "negative_deltas": [row(pc,d,current) for pc,d in neg],
        }
    return result

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("disassembly", type=Path)
    parser.add_argument("profile_dir", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--top", type=int, default=30)
    args = parser.parse_args()
    data = summarize(args.disassembly,args.profile_dir,args.top)
    rendered = json.dumps(data,indent=2) + "\n"
    args.output.write_text(rendered)
    print(rendered,end="")

if __name__ == "__main__":
    main()

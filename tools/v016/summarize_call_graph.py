#!/usr/bin/env python3
"""Build a compact call graph summary for V016 USB/LCD reverse engineering.

Raw firmware and disassembly remain in the ephemeral CI runner. The report
contains only addresses, call counts and abstract operation categories.
"""
from __future__ import annotations

import argparse
from bisect import bisect_right
from collections import Counter, defaultdict, deque
from pathlib import Path
import re

USB_PCS = (
    0x020077AA, 0x020078E4, 0x02007D18, 0x02008D0C, 0x02008DE8,
    0x0200995A, 0x0201190E, 0x02036CD2, 0x0203721E, 0x020396BC,
    0x02039866, 0x02039882, 0x0203989A, 0x020398EC, 0x02039996,
    0x02071680,
)
LCD_PCS = (
    0x02004FEE, 0x0201B452, 0x0201EB4A, 0x020244F4, 0x0202E004,
    0x02004E20, 0x02004FD6, 0x0201B41C, 0x0201B552, 0x0201E1A0, 0x020244E6,
)
TASK_REFS = (0x0202DDB6, 0x0202DE62, 0x020913CA)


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
    if mnemonic.startswith(("[--sp]", "push", "pop", "rts", "reti", "rti")):
        return "stack/control"
    return "compute"


def summarize(path: Path, app_path: Path | None = None) -> str:
    instructions = []
    by_pc = {}
    calls = Counter()

    for line in path.read_text(errors="replace").splitlines():
        item = fields(line)
        if item is None:
            continue
        pc, mnemonic = item
        instructions.append((pc, mnemonic))
        by_pc[pc] = mnemonic
        target = call_target(mnemonic)
        if target is not None:
            calls[target] += 1

    # The pi32v2 reverse-engineering method treats every direct CALL target as
    # a function entry; function bodies are summarized only by call targets.
    entries = sorted(calls)
    function_calls = defaultdict(set)
    call_sites = defaultdict(list)
    indirect_calls = Counter()
    entry_index = -1
    for pc, mnemonic in instructions:
        while entry_index + 1 < len(entries) and entries[entry_index + 1] <= pc:
            entry_index += 1
        if entry_index >= 0:
            owner_entry = entries[entry_index]
            target = call_target(mnemonic)
            if target is not None:
                function_calls[owner_entry].add(target)
                call_sites[target].append((owner_entry, pc))
            elif mnemonic.startswith("call "):
                indirect_calls[owner_entry] += 1

    def owner(pc):
        index = bisect_right(entries, pc) - 1
        return entries[index] if index >= 0 else None

    usb_roots = sorted({owner(pc) for pc in USB_PCS if owner(pc) is not None})
    lcd_nodes = sorted({owner(pc) for pc in LCD_PCS if owner(pc) is not None})
    task_nodes = sorted({owner(pc) for pc in TASK_REFS if owner(pc) is not None})

    out = [
        f"Decoded instructions: {len(instructions)}",
        f"Direct-call targets treated as function entries: {len(entries)}",
        "",
        "USB peripheral instruction -> inferred owner function:"
    ]
    for pc in USB_PCS:
        out.append(f"  0x{pc:08X} -> "
                   f"{'0x%08X' % owner(pc) if owner(pc) is not None else 'unknown'} "
                   f"({op_kind(by_pc.get(pc, ''))})")

    out.append("LCD/SPI1 instruction -> inferred owner function:")
    for pc in LCD_PCS:
        out.append(f"  0x{pc:08X} -> "
                   f"{'0x%08X' % owner(pc) if owner(pc) is not None else 'unknown'} "
                   f"({op_kind(by_pc.get(pc, ''))})")

    out.append("MIDI/update task reference -> inferred owner function:")
    for pc in TASK_REFS:
        out.append(f"  0x{pc:08X} -> "
                   f"{'0x%08X' % owner(pc) if owner(pc) is not None else 'unknown'}")

    out.append("")
    out.append("Distinct inferred USB owner functions: " +
               ", ".join(f"0x{x:08X}" for x in usb_roots))
    out.append("Distinct inferred LCD owner functions: " +
               ", ".join(f"0x{x:08X}" for x in lcd_nodes))
    out.append("Distinct inferred task-reference functions: " +
               ", ".join(f"0x{x:08X}" for x in task_nodes))

    # Direct-call reachability only. Absence of a path is not proof against
    # indirect calls, callbacks, RTOS mailboxes or function-pointer tables.
    targets = set(lcd_nodes)
    for root in usb_roots:
        queue = deque([(root, [root])])
        seen = {root}
        found = None
        while queue:
            node, chain = queue.popleft()
            if node in targets:
                found = chain
                break
            for nxt in sorted(function_calls.get(node, ())):
                if nxt not in seen:
                    seen.add(nxt)
                    queue.append((nxt, chain + [nxt]))
        if found:
            out.append("Direct-call path USB -> LCD: " +
                       " -> ".join(f"0x{x:08X}" for x in found))
        else:
            out.append(f"No direct-call path found from USB candidate 0x{root:08X} "
                       "to the LCD candidate set (indirect/callback paths are not resolved).")

    if app_path is not None:
        app = app_path.read_bytes()
        out.append("")
        out.append("Data references to the suspected midi_route task entry (offsets only):")
        for candidate in (0x0202DE7C, 0x0202DE7D, 0x0202DD5C):
            pointer = candidate.to_bytes(4, "little")
            offsets = []
            at = 0
            while True:
                at = app.find(pointer, at)
                if at < 0:
                    break
                offsets.append(at)
                at += 1
            out.append(f"0x{candidate:08X}: " +
                       (", ".join(f"app+0x{x:X}" for x in offsets[:40]) or "no literal pointer found"))

    out.append("")
    out.append("Callees from each inferred USB/task owner (addresses only):")
    relevant = sorted(set(usb_roots) | set(task_nodes))
    for node in relevant:
        targets_for_node = sorted(function_calls.get(node, ()))
        out.append(f"0x{node:08X}: " +
                   (", ".join(f"0x{x:08X}" for x in targets_for_node[:50]) or "(no direct calls)"))
        if indirect_calls[node]:
            out.append(f"  indirect call-like instructions: {indirect_calls[node]}")

    out.append("")
    out.append("Direct callers of inferred LCD functions:")
    for node in lcd_nodes:
        sites = call_sites.get(node, [])
        owners = sorted({owner_entry for owner_entry, _ in sites})
        out.append(f"0x{node:08X}: " +
                   (", ".join(f"0x{x:08X}" for x in owners[:32]) or "(no direct callers)"))

    out.append("Highest-frequency callees of inferred USB/task owners:")
    relevant = set(usb_roots) | set(task_nodes)
    counts = Counter()
    for node in relevant:
        for target in function_calls.get(node, ()):
            counts[target] += 1
    for target, count in counts.most_common(40):
        out.append(f"0x{target:08X}: referenced by {count} owner function(s), "
                   f"global calls={calls[target]}")

    return "\n".join(out) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("disassembly", type=Path)
    parser.add_argument("app_bin", type=Path, nargs="?")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    report = summarize(args.disassembly, args.app_bin)
    if args.output:
        args.output.write_text(report)
    print(report, end="")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""Compare stock V016 emulator PC samples with/without one read-only SysEx query.

The profile contains only PC addresses and sample counts, not vendor code.
"""
from __future__ import annotations
import argparse
from collections import Counter
from pathlib import Path
import re


def load_profile(path: Path):
    samples = {0: Counter(), 1: Counter()}
    for line in path.read_text(errors="replace").splitlines():
        parts = line.split()
        if len(parts) != 3 or parts[0] not in ("0", "1"):
            continue
        try:
            core = int(parts[0])
            pc = int(parts[1], 16)
            count = int(parts[2])
        except ValueError:
            continue
        samples[core][pc] += count
    return samples


def log_stats(path: Path):
    text = path.read_text(errors="replace")
    return {
        "usb_out": len(re.findall(r"usb out:", text)),
        "usb_in": len(re.findall(r"usb in:", text)),
        "lcd_ramwr": len(re.findall(r"lcd: RAMWR window", text)),
        "configured": 'product: "SMK-37 Pro"' in text,
    }


def fmt(counter: Counter, limit: int = 20):
    return [f"0x{pc:08X} {count}" for pc, count in counter.most_common(limit)]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("baseline_profile", type=Path)
    parser.add_argument("identity_profile", type=Path)
    parser.add_argument("baseline_log", type=Path)
    parser.add_argument("identity_log", type=Path)
    args = parser.parse_args()

    baseline = load_profile(args.baseline_profile)
    identity = load_profile(args.identity_profile)
    totals = {
        "baseline_cpu0": sum(baseline[0].values()),
        "identity_cpu0": sum(identity[0].values()),
        "baseline_cpu1": sum(baseline[1].values()),
        "identity_cpu1": sum(identity[1].values()),
    }
    print("V016 USB/SysEx PC profile comparison (sampled during 950–955 ms)")
    print(f"Sample totals: {totals}")
    print(f"Baseline bus/LCD: {log_stats(args.baseline_log)}")
    print(f"Identity bus/LCD: {log_stats(args.identity_log)}")

    for core in (0, 1):
        print(f"\nCORE {core} — baseline top PCs:")
        for line in fmt(baseline[core]):
            print("  " + line)
        print(f"CORE {core} — identity-query top PCs:")
        for line in fmt(identity[core]):
            print("  " + line)

        delta = identity[core].copy()
        delta.subtract(baseline[core])
        positive = Counter({pc: n for pc, n in delta.items() if n > 0})
        negative = Counter({pc: -n for pc, n in delta.items() if n < 0})
        print(f"CORE {core} — positive query-minus-baseline sample deltas:")
        for line in fmt(positive):
            print("  +" + line)
        print(f"CORE {core} — negative query-minus-baseline sample deltas:")
        for line in fmt(negative):
            print("  -" + line)

    if totals["baseline_cpu0"] == 0 or totals["identity_cpu0"] == 0:
        print("ERROR: the profile window produced no CPU0 samples; this run is not valid evidence.")
        return 2

    print("\nInterpretation: profile deltas are sampled execution clues, not proof of call-graph reachability or LCD pixel writes.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

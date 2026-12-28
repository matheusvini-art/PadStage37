#!/usr/bin/env python3
"""Summarize emulator breakpoints and LCD trace without exposing register dumps."""
from __future__ import annotations
import argparse
from collections import Counter
from pathlib import Path
import re

BREAK = re.compile(r"break c\d+ pc=(0x[0-9a-fA-F]+) \[(\d+)\]")
USB_OUT = re.compile(r"usb out:")
USB_IN = re.compile(r"usb in:")
LCD_RAMWR = re.compile(r"lcd: RAMWR window")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("log", type=Path)
    parser.add_argument("label")
    args = parser.parse_args()
    content = args.log.read_text(errors="replace")
    hits = [(pc.lower(), int(step)) for pc, step in BREAK.findall(content)]
    counts = Counter(pc for pc, _ in hits)
    print(f"Trace {args.label}")
    print(f"  USB OUT frames: {len(USB_OUT.findall(content))}")
    print(f"  USB IN frames: {len(USB_IN.findall(content))}")
    print(f"  LCD RAMWR windows: {len(LCD_RAMWR.findall(content))}")
    print(f"  breakpoint hits: {sum(counts.values())}")
    for pc, count in sorted(counts.items()):
        steps = [step for hit_pc, step in hits if hit_pc == pc]
        print(f"  {pc}: {count} hits; instruction steps {min(steps)}..{max(steps)}")
    if "SMK-37 Pro" in content:
        print("  USB enumeration: SMK-37 Pro")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

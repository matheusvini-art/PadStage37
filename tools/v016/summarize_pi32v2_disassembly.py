#!/usr/bin/env python3
"""Print small, non-vendor summaries around V016 peripheral MMIO references."""
from __future__ import annotations

import argparse
from pathlib import Path
import re

TARGETS = {
    "USB controller base 0x11800": ("71680", "0x11800", "0x00011800"),
    "SPI1 LCD base 0x11D00": ("72960", "0x11d00", "0x00011d00"),
    "IOMAP_CON1 0x51020": ("331808", "0x51020", "0x00051020"),
    "UART1 base 0x12100": ("73984", "0x12100", "0x00012100"),
}


def summarize(path: Path) -> list[str]:
    lines = path.read_text(errors="replace").splitlines()
    out = [f"Disassembly line count: {len(lines)}"]
    for label, tokens in TARGETS.items():
        hits = []
        for index, line in enumerate(lines):
            lower = line.lower()
            if any(token.lower() in lower for token in tokens):
                hits.append(index)
        out.append(f"\n{label}: {len(hits)} textual references")
        for index in hits[:12]:
            start = max(0, index - 2)
            end = min(len(lines), index + 3)
            out.extend(f"  {n + 1}: {lines[n]}" for n in range(start, end))
            out.append("  --")
        if len(hits) > 12:
            out.append(f"  ... {len(hits) - 12} additional hits omitted")
    return out


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("disassembly", type=Path)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    result = "\n".join(summarize(args.disassembly)) + "\n"
    if args.output:
        args.output.write_text(result)
    print(result, end="")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""Temporarily instrument fm1-live's existing one-instruction TPROF loop.

The patch emits only selected PC addresses and register snapshots. It does not
change the firmware image or send additional USB/MIDI messages.
"""
from __future__ import annotations
import argparse
from pathlib import Path

SETUP_NEEDLE = "    let mut tp1: std::collections::HashMap<u32, u64> = Default::default();\n"
STEP_NEEDLE = "                    let pc0 = m.cpu.pc;\n"

SETUP_INSERT = SETUP_NEEDLE + """    // PadStage: opt-in, read-only execution tracing inside the existing TPROF window.
    let padstage_trace_pcs: std::collections::HashSet<u32> =
        std::env::var("PADSTAGE_TRACE_PCS").ok()
            .map(|v| v.split(',')
                .filter_map(|x| u32::from_str_radix(x.trim().trim_start_matches("0x"), 16).ok())
                .collect())
            .unwrap_or_default();
    let padstage_trace_limit: usize = std::env::var("PADSTAGE_TRACE_LIMIT")
        .ok().and_then(|v| v.parse().ok()).unwrap_or(2);
    let mut padstage_trace_hits: std::collections::HashMap<(u8, u32), usize> =
        Default::default();
"""

STEP_INSERT = STEP_NEEDLE + """                    if padstage_trace_pcs.contains(&pc0) {
                        let hit = padstage_trace_hits.entry((0, pc0)).or_insert(0);
                        if *hit < padstage_trace_limit {
                            *hit += 1;
                            eprintln!("PADSTAGE_PC_TRACE core=0 pc={pc0:#010x} regs={:?}", m.cpu.regs);
                        }
                    }
                    if let Some(pc1) = m.cpu1.as_ref().map(|cpu| cpu.pc) {
                        if padstage_trace_pcs.contains(&pc1) {
                            let hit = padstage_trace_hits.entry((1, pc1)).or_insert(0);
                            if *hit < padstage_trace_limit {
                                *hit += 1;
                                eprintln!("PADSTAGE_PC_TRACE core=1 pc={pc1:#010x}");
                            }
                        }
                    }
"""

def instrument(source: str) -> str:
    if "PADSTAGE_PC_TRACE" in source:
        raise ValueError("fm1-live source already contains PadStage PC tracing")
    if source.count(SETUP_NEEDLE) != 1:
        raise ValueError("Expected exactly one TPROF setup anchor")
    if source.count(STEP_NEEDLE) != 1:
        raise ValueError("Expected exactly one TPROF instruction-step anchor")
    source = source.replace(SETUP_NEEDLE, SETUP_INSERT, 1)
    source = source.replace(STEP_NEEDLE, STEP_INSERT, 1)
    return source

def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="fm1-live/src/main.rs")
    args = parser.parse_args()
    original = args.source.read_text(encoding="utf-8")
    patched = instrument(original)
    args.source.write_text(patched, encoding="utf-8")
    print("Temporary fm1-live TPROF PC instrumentation applied; emulator source only.")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())

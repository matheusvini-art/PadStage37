#!/usr/bin/env python3
"""Fail the Android build if experimental LCD MIDI transmission is reintroduced.

The factory SMK-37 Pro V016 has no documented USB-MIDI graphics protocol.
The stock-safe app must not open host-to-device MIDI ports or send custom
controller messages to the keyboard's normal or private MIDI endpoints.
"""
from pathlib import Path

ACTIVITY = Path("app/src/main/java/com/padstage/app/MainActivity.java")

FORBIDDEN = (
    "MidiInputPort",
    "openInputPort(",
    "openLcdInputPorts",
    "sendLcdAnimationNow",
    "CC119",
    "window.__padStageLcdAck",
)


def main() -> None:
    if not ACTIVITY.is_file():
        raise SystemExit(f"Android activity not found: {ACTIVITY}")

    source = ACTIVITY.read_text(encoding="utf-8")
    found = [token for token in FORBIDDEN if token in source]
    if found:
        joined = ", ".join(found)
        raise SystemExit(
            "Unsafe LCD MIDI output detected in MainActivity; "
            f"stock V016 build blocked. Remove: {joined}"
        )

    print(
        "SMK-37 stock V016 LCD safety gate: PASS — "
        "no host-to-device LCD MIDI port or custom LCD command is compiled."
    )


if __name__ == "__main__":
    main()

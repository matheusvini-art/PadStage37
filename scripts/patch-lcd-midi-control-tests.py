#!/usr/bin/env python3
"""Contract tests for the stock-V016 LCD transport safety guard."""
import subprocess
import sys
import tempfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
SCRIPT = REPO / "scripts" / "patch-lcd-midi-control.py"
FORBIDDEN = [
    "MidiInputPort",
    "sendLcdAnimation",
    "CC119",
    "__padStageLcdAck",
    "0xbf, (byte) 119",
]

with tempfile.TemporaryDirectory() as temp:
    root = Path(temp)
    activity = root / "app/src/main/java/com/padstage/app/MainActivity.java"
    activity.parent.mkdir(parents=True)
    activity.write_text(
        "package com.padstage.app;\n"
        "class MainActivity { void receiveMidi() {} }\n",
        encoding="utf-8",
    )
    safe = subprocess.run(
        [sys.executable, str(SCRIPT)], cwd=root, capture_output=True, text=True
    )
    assert safe.returncode == 0, safe.stdout + safe.stderr
    assert "stock-safe V016" in safe.stdout

    for token in FORBIDDEN:
        activity.write_text(
            "package com.padstage.app;\n"
            "class MainActivity { String forbidden = \"" + token + "\"; }\n",
            encoding="utf-8",
        )
        unsafe = subprocess.run(
            [sys.executable, str(SCRIPT)], cwd=root, capture_output=True, text=True
        )
        assert unsafe.returncode != 0, "Unsafe source passed the guard: " + token
        assert "não deve receber comandos experimentais" in unsafe.stderr

print("Stock-V016 LCD safety guard tests passed.")

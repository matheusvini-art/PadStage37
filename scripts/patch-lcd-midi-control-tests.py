#!/usr/bin/env python3
import subprocess
import sys
import tempfile
from pathlib import Path

repo = Path(__file__).resolve().parents[1]
script = repo / "scripts/patch-lcd-midi-control.py"
fixture = r\'''package com.padstage.app;
import android.media.midi.*;
import android.webkit.*;
import java.util.*;
class MainActivity {
    private final Map<Integer, List<MidiOutputPort>> openPorts = new HashMap<>();
    private void sendMidiEvent(int deviceId, int portIndex, int[] values) {}
    private void disconnectMidi(int id) {}
    class Bridge {
        @JavascriptInterface public void scan() {}
    }
}
\'''


def run_gate(root: Path) -> subprocess.CompletedProcess:
    return subprocess.run(
        [sys.executable, str(script)],
        cwd=root,
        capture_output=True,
        text=True,
        check=False,
    )


with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    target = root / "app/src/main/java/com/padstage/app/MainActivity.java"
    target.parent.mkdir(parents=True)
    target.write_text(fixture, encoding="utf-8")

    result = run_gate(root)
    if result.returncode != 0:
        print(result.stdout)
        print(result.stderr, file=sys.stderr)
        raise SystemExit("Safe Android MIDI bridge should pass the LCD safety gate.")
    assert target.read_text(encoding="utf-8") == fixture

    # Every legacy/custom LCD-output path must make the build fail closed.
    for token in (
        "MidiInputPort",
        "openInputPort(",
        "openLcdInputPorts",
        "sendLcdAnimationNow",
        "CC119",
        "window.__padStageLcdAck",
    ):
        target.write_text(fixture + "\\n// legacy marker: " + token + "\\n", encoding="utf-8")
        blocked = run_gate(root)
        assert blocked.returncode != 0, f"Unsafe token was not blocked: {token}"
        assert token in blocked.stderr, f"Blocked-token diagnostic missing: {token}"

print("Android stock V016 LCD safety gate tests: PASS")

#!/usr/bin/env python3
import os
import subprocess
import sys
import tempfile
from pathlib import Path

repo = Path(__file__).resolve().parents[1]
script = repo / "scripts/patch-lcd-midi-control.py"
fixture = r'''package com.padstage.app;
import android.media.midi.*;
import android.webkit.*;
import java.io.*;
import java.util.*;
import android.os.*;
import org.json.*;
class MainActivity {
    private MidiManager midi;
    private Handler ui;
    private final Set<Integer> wantedDevices = new HashSet<>();
    private final Map<Integer, MidiDevice> openDevices = new HashMap<>();
    private final Map<Integer, List<MidiOutputPort>> openPorts = new HashMap<>();
    private final Map<Integer, String> midiStates = new HashMap<>();
    private String midiLastError = "";
    private void close(Closeable c) {}
    private void js(String code) {}
    private void connectMidi(MidiDeviceInfo info) {
        final int deviceId = info.getId();
        final String deviceName = String.valueOf(info.getProperties().getString(MidiDeviceInfo.PROPERTY_NAME));
        MidiDevice device = null;
        List<MidiOutputPort> ports = new ArrayList<>();
        openPorts.put(deviceId, ports);
    }
    private void sendMidiEvent(int deviceId, int portIndex, int[] values) {
        JSONArray data = new JSONArray();
    }
    private void disconnectMidi(int id) {
        wantedDevices.remove(id);
        List<MidiOutputPort> ports = openPorts.remove(id);
    }
    private void announceMidiDevices() {
        JSONArray devices = new JSONArray();
        JSONObject row = new JSONObject();
                    row.put("inputPorts", info.getInputPortCount());
    }
    class Bridge {
        @JavascriptInterface public void scan() { ui.post(MainActivity.this::scanMidi); }
    }
    private void scanMidi() {}
}
'''
with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    target = root / "app/src/main/java/com/padstage/app/MainActivity.java"
    target.parent.mkdir(parents=True)
    target.write_text(fixture)
    try:
        subprocess.run([sys.executable, str(script)], cwd=root, check=True, capture_output=True, text=True)
    except subprocess.CalledProcessError as error:
        print(error.stdout or "")
        print(error.stderr or "", file=sys.stderr)
        raise
    patched = target.read_text()
    assert "Map<Integer, List<MidiInputPort>> openLcdInputPorts" in patched
    assert "import android.media.midi.MidiInputPort;" in patched
    assert "device.openInputPort(inputIndex)" in patched
    assert "0xbf" in patched and "119" in patched
    assert "private static boolean isSmk37Device" in patched
    assert "openLcdInputPorts.remove(id)" in patched
    assert "@JavascriptInterface public void sendLcdAnimation(int mode)" in patched
    assert "MainActivity.this.sendLcdAnimationNow(mode)" in patched
    assert "byte[] command = new byte[] {(byte) 0xbf, (byte) 119, (byte) value};" in patched
    assert "identity.contains(\"SMK-37\")" in patched
    assert "values[0] == 0xbf && values[1] == 118" in patched
    assert "window.__padStageLcdAck" in patched
print("Android SMK-37 LCD command patcher tests: PASS")

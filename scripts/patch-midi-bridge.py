#!/usr/bin/env python3
"""Instrument the reconstructed Android USB-MIDI path without changing audio code."""
from pathlib import Path

path = Path("app/src/main/java/com/padstage/app/MainActivity.java")
source = path.read_text()

fields_anchor = "    private final Set<Integer> wantedDevices = new HashSet<>();"
fields = fields_anchor + """
    private final Map<Integer, String> midiStates = new HashMap<>();
    private final Map<Integer, Long> midiEventCounts = new HashMap<>();
    private String midiLastError = "";
"""
if "private final Map<Integer, String> midiStates" not in source:
    if fields_anchor not in source:
        raise SystemExit("MainActivity: wantedDevices field anchor not found")
    source = source.replace(fields_anchor, fields, 1)

if "private void sendMidiEvent(int deviceId" not in source:
    start = source.index("    private void connectMidi(MidiDeviceInfo info) {")
    end = source.index("    private void disconnectMidi(", start)
    connect = r'''    private void connectMidi(MidiDeviceInfo info) {
        if (midi == null || !wantedDevices.add(info.getId())) return;
        final int deviceId = info.getId();
        final String deviceName = String.valueOf(info.getProperties().getString(MidiDeviceInfo.PROPERTY_NAME));
        midiStates.put(deviceId, info.getOutputPortCount() <= 0 ? "DETECTED_NO_OUTPUT_PORT" : "OPENING");
        announceMidiDevices();
        if (info.getOutputPortCount() <= 0) {
            midiLastError = deviceName + ": Android detectou o dispositivo, mas ele não expõe portas MIDI de saída.";
            announceMidiDevices();
            return;
        }

        midi.openDevice(info, device -> {
            if (device == null) {
                wantedDevices.remove(deviceId);
                midiStates.put(deviceId, "OPEN_FAILED");
                midiLastError = deviceName + ": MidiManager.openDevice retornou null.";
                announceMidiDevices();
                return;
            }
            if (!wantedDevices.contains(deviceId) || !isMidiDevicePresent(deviceId)) {
                wantedDevices.remove(deviceId);
                close(device);
                return;
            }

            openDevices.put(deviceId, device);
            List<MidiOutputPort> ports = new ArrayList<>();
            int connected = 0;
            for (int portIndex = 0; portIndex < info.getOutputPortCount(); portIndex++) {
                MidiOutputPort port = null;
                try {
                    port = device.openOutputPort(portIndex);
                    if (port == null) {
                        midiLastError = deviceName + ": output port " + portIndex + " retornou null.";
                        continue;
                    }
                    final int currentPort = portIndex;
                    final MidiStreamDecoder decoder = new MidiStreamDecoder();
                    port.connect(new MidiReceiver() {
                        @Override public void onSend(byte[] message, int offset, int length, long timestamp) {
                            decoder.accept(message, offset, length,
                                    event -> sendMidiEvent(deviceId, currentPort, event));
                        }
                    });
                    ports.add(port);
                    connected++;
                } catch (RuntimeException error) {
                    midiLastError = deviceName + ": falha na porta " + portIndex + " — " + error.getMessage();
                    close(port);
                }
            }
            openPorts.put(deviceId, ports);
            midiStates.put(deviceId, connected > 0 ? "CONNECTED" : "NO_RECEIVER");
            if (connected == 0 && midiLastError.isEmpty())
                midiLastError = deviceName + ": nenhuma porta MIDI pôde ser conectada.";
            announceMidiDevices();
        }, ui);
    }

    private void sendMidiEvent(int deviceId, int portIndex, int[] values) {
        JSONArray data = new JSONArray();
        for (int value : values) data.put(value);
        long count;
        synchronized (midiEventCounts) {
            count = midiEventCounts.getOrDefault(deviceId, 0L) + 1L;
            midiEventCounts.put(deviceId, count);
        }
        js("window.__midi&&window.__midi(" + deviceId + "," + portIndex + "," + data + ")");
        if (count == 1L || count % 32L == 0L) {
            ui.post(() -> js("window.__midiDiagnostic&&window.__midiDiagnostic(" + midiDiagnosticsJson() + ")"));
        }
    }

'''
    source = source[:start] + connect + source[end:]

if "private String midiDiagnosticsJson()" not in source:
    start = source.index("    private void announceMidiDevices() {")
    end = source.index("    private AudioDeviceInfo[] outputs()", start)
    announce = r'''    private void announceMidiDevices() {
        JSONArray devices = new JSONArray();
        if (midi != null) {
            for (MidiDeviceInfo info : midi.getDevices()) {
                JSONObject row = new JSONObject();
                try {
                    String name = info.getProperties().getString(MidiDeviceInfo.PROPERTY_NAME);
                    row.put("id", info.getId());
                    row.put("name", name == null ? "Controlador MIDI USB" : name);
                    row.put("outputPorts", info.getOutputPortCount());
                    row.put("inputPorts", info.getInputPortCount());
                    row.put("state", midiStates.getOrDefault(info.getId(), "DETECTED"));
                    devices.put(row);
                } catch (org.json.JSONException ignored) {}
            }
        }
        js("window.__devices&&__devices(" + devices.toString() + ")");
        js("window.__midiDiagnostic&&window.__midiDiagnostic(" + midiDiagnosticsJson() + ")");
        js("window.__midiStatus&&__midiStatus(" + JSONObject.quote(openDevices.isEmpty()
                ? "MIDI aguardando controlador USB" : "MIDI conectado: " + openDevices.size() + " dispositivo(s)") + ")");
    }

    private String midiDiagnosticsJson() {
        int detected = midi == null ? 0 : midi.getDevices().length;
        int opened = openDevices.size();
        long events = 0;
        synchronized (midiEventCounts) {
            for (Long count : midiEventCounts.values()) events += count;
        }
        JSONObject result = new JSONObject();
        try {
            result.put("devices", detected);
            result.put("opened", opened);
            result.put("events", events);
            result.put("lastError", midiLastError);
            result.put("summary", midiLastError.isEmpty()
                    ? "Dispositivos detectados: " + detected + " · dispositivos abertos: " + opened + " · mensagens: " + events
                    : midiLastError);
        } catch (org.json.JSONException ignored) {}
        return result.toString();
    }

'''
    source = source[:start] + announce + source[end:]

if "midiDiagnostics()" not in source:
    bridge_anchor = "        @JavascriptInterface public void scan() { ui.post(MainActivity.this::scanMidi); }"
    bridge_replacement = '        @JavascriptInterface public String midiDiagnostics() { return midiDiagnosticsJson(); }\n' + bridge_anchor
    if bridge_anchor not in source:
        raise SystemExit("MainActivity: Bridge.scan anchor not found")
    source = source.replace(bridge_anchor, bridge_replacement, 1)

# Mark unplugged devices and clear only their resources; never stop the audio engine.
disconnect_anchor = """        wantedDevices.remove(id);
        List<MidiOutputPort> ports = openPorts.remove(id);"""
disconnect_replacement = """        wantedDevices.remove(id);
        midiStates.put(id, "REMOVED");
        List<MidiOutputPort> ports = openPorts.remove(id);"""
if disconnect_anchor in source:
    source = source.replace(disconnect_anchor, disconnect_replacement, 1)
elif 'midiStates.put(id, "REMOVED")' not in source:
    raise SystemExit("MainActivity: disconnectMidi anchor not found")

decoder_path = Path("app/src/main/java/com/padstage/app/MidiStreamDecoder.java")
decoder_source = r'''package com.padstage.app;

/** Stateful MIDI 1.0 byte-stream decoder; keep one instance per USB output port. */
final class MidiStreamDecoder {
    interface Listener { void onMessage(int[] message); }

    private int runningStatus = -1;
    private int expectedData = 0;
    private int pendingCount = 0;
    private int systemCommonRemaining = 0;
    private boolean inSysEx = false;
    private final int[] pending = new int[2];

    void accept(byte[] bytes, int offset, int length, Listener listener) {
        if (bytes == null || listener == null || offset < 0 || length < 0
                || offset > bytes.length - length) return;

        for (int index = offset; index < offset + length; index++) {
            int value = bytes[index] & 0xff;

            // Realtime messages may appear between any two bytes and must not
            // disturb channel running status or an in-progress SysEx message.
            if (value >= 0xf8) continue;

            if (inSysEx) {
                if (value == 0xf7) inSysEx = false;
                continue;
            }

            if (value >= 0xf0) {
                runningStatus = -1;
                expectedData = 0;
                pendingCount = 0;
                if (value == 0xf0) {
                    inSysEx = true;
                    systemCommonRemaining = 0;
                } else if (value == 0xf1 || value == 0xf3) {
                    systemCommonRemaining = 1;
                } else if (value == 0xf2) {
                    systemCommonRemaining = 2;
                } else {
                    systemCommonRemaining = 0;
                }
                continue;
            }

            // A new status byte cancels an incomplete System Common message.
            // Check it before consuming System Common data bytes.
            if (value >= 0x80) {
                systemCommonRemaining = 0;
                runningStatus = value;
                int type = runningStatus & 0xf0;
                expectedData = (type == 0xc0 || type == 0xd0) ? 1 : 2;
                pendingCount = 0;
                continue;
            }

            if (systemCommonRemaining > 0) {
                systemCommonRemaining--;
                continue;
            }

            if (runningStatus < 0 || expectedData == 0) continue;
            pending[pendingCount++] = value & 0x7f;
            if (pendingCount == expectedData) {
                int[] event = expectedData == 1
                        ? new int[]{runningStatus, pending[0]}
                        : new int[]{runningStatus, pending[0], pending[1]};
                listener.onMessage(event);
                pendingCount = 0;
            }
        }
    }
}
'''
decoder_path.write_text(decoder_source)

path.write_text(source)
print("USB-MIDI discovery, per-port MIDI stream decoder and diagnostics applied.")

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
                    port.connect(new MidiReceiver() {
                        private int status;
                        private int expected;
                        private int count;
                        private final int[] data = new int[2];
                        private boolean inSysEx;

                        @Override public void onSend(byte[] message, int offset, int length, long timestamp) {
                            if (message == null || offset < 0 || length < 0 || offset + length > message.length) return;
                            for (int i = offset; i < offset + length; i++) {
                                int value = message[i] & 0xff;
                                if (value >= 0xf8) continue; // realtime does not disturb running status
                                if (value >= 0xf0) {
                                    inSysEx = value == 0xf0;
                                    status = 0;
                                    expected = 0;
                                    count = 0;
                                    continue;
                                }
                                if (inSysEx) continue;
                                if (value >= 0x80) {
                                    status = value;
                                    int type = status & 0xf0;
                                    expected = (type == 0xc0 || type == 0xd0) ? 1 : 2;
                                    count = 0;
                                    continue;
                                }
                                if (status == 0 || expected == 0) continue;
                                data[count++] = value & 0x7f;
                                if (count >= expected) {
                                    int[] event = expected == 1
                                            ? new int[]{status, data[0]}
                                            : new int[]{status, data[0], data[1]};
                                    sendMidiEvent(deviceId, currentPort, event);
                                    count = 0; // preserve channel status for running status
                                }
                            }
                        }
                    });
                    ports.add(port);
                    connected++;
                } catch (IOException | RuntimeException error) {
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

path.write_text(source)
print("USB-MIDI discovery, per-port events and diagnostics applied.")

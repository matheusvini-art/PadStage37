#!/usr/bin/env python3
"""Apply robust, observable USB-MIDI discovery/receiver patch to reconstructed Android source."""
from pathlib import Path

p = Path("app/src/main/java/com/padstage/app/MainActivity.java")
s = p.read_text()

if "private final Map<Integer, List<MidiOutputPort>> midiPorts" not in s:
    anchor = "  private final Set<Integer> wanted = new HashSet<>();"
    if anchor not in s:
        raise SystemExit("MainActivity: wanted set anchor not found")
    s = s.replace(anchor, anchor + """
  private final Map<Integer, List<MidiOutputPort>> midiPorts = new HashMap<>();
  private final Map<Integer, String> midiStates = new HashMap<>();
  private final Map<Integer, Long> midiEventCounts = new HashMap<>();
  private String midiLastError = "";
""", 1)

if "import org.json.JSONObject;" not in s:
    s = s.replace("import org.json.JSONArray;", "import org.json.JSONArray;\nimport org.json.JSONObject;", 1)

old_removed = """        wanted.remove(d.getId());
        close(open.remove(d.getId()));
        announce();"""
new_removed = """        wanted.remove(d.getId());
        List<MidiOutputPort> ports = midiPorts.remove(d.getId());
        if (ports != null) for (MidiOutputPort port : ports) close(port);
        close(open.remove(d.getId()));
        midiStates.put(d.getId(), "REMOVED");
        announce();"""
if old_removed in s:
    s = s.replace(old_removed, new_removed, 1)
elif 'midiStates.put(d.getId(), "REMOVED")' not in s:
    raise SystemExit("MainActivity: MIDI removal callback anchor not found")

start = s.index("  private void connect(MidiDeviceInfo info) {")
end = s.index("  private void announce()", start)
replacement = r'''  private void connect(MidiDeviceInfo info) {
    final int deviceId = info.getId();
    final String deviceName = String.valueOf(info.getProperties().getString(MidiDeviceInfo.PROPERTY_NAME));
    if (!wanted.add(deviceId)) return;
    midiStates.put(deviceId, info.getOutputPortCount() == 0 ? "DETECTED_NO_OUTPUT_PORT" : "OPENING");
    announce();
    if (info.getOutputPortCount() == 0) {
      midiLastError = deviceName + ": nenhum output MIDI disponível";
      wanted.remove(deviceId);
      announce();
      return;
    }
    midi.openDevice(info, device -> {
      if (device == null) {
        wanted.remove(deviceId);
        midiStates.put(deviceId, "OPEN_FAILED");
        midiLastError = deviceName + ": Android retornou MidiDevice null ao abrir";
        announce();
        return;
      }
      open.put(deviceId, device);
      List<MidiOutputPort> connectedPorts = new ArrayList<>();
      int connected = 0;
      for (int portIndex = 0; portIndex < info.getOutputPortCount(); portIndex++) {
        MidiOutputPort port = null;
        try {
          port = device.openOutputPort(portIndex);
          if (port == null) {
            midiLastError = deviceName + ": output port " + portIndex + " retornou null";
            continue;
          }
          final int currentPort = portIndex;
          port.connect(new MidiReceiver() {
            private int runningStatus = 0;
            private int data1 = -1;
            private int expected = 0;
            private int received = 0;
            private boolean inSysEx = false;

            @Override public void onSend(byte[] msg, int off, int count, long timestamp) {
              if (msg == null || off < 0 || count < 0 || off + count > msg.length) return;
              for (int k = off; k < off + count; k++) {
                int value = msg[k] & 0xff;
                if (value >= 0xf8) continue; // realtime bytes may occur between channel-message bytes
                if (value >= 0xf0) {
                  inSysEx = value == 0xf0;
                  runningStatus = 0;
                  data1 = -1;
                  received = 0;
                  expected = 0;
                  continue;
                }
                if (inSysEx) {
                  if (value == 0xf7) inSysEx = false;
                  continue;
                }
                if (value >= 0x80) {
                  runningStatus = value;
                  int type = value & 0xf0;
                  expected = (type == 0xc0 || type == 0xd0) ? 1 : 2;
                  received = 0;
                  data1 = -1;
                  continue;
                }
                if (runningStatus == 0 || expected == 0) continue;
                if (received == 0) {
                  data1 = value & 0x7f;
                  received = 1;
                } else {
                  int data2 = value & 0x7f;
                  int status = runningStatus;
                  int first = data1;
                  received = 0;
                  data1 = -1;
                  if (expected == 1) {
                    // The second byte completes a two-byte channel message.
                    sendMidiEvent(deviceId, currentPort, new int[]{status, first});
                  } else {
                    sendMidiEvent(deviceId, currentPort, new int[]{status, first, data2});
                  }
                }
                if (expected == 1 && received == 1) {
                  int status = runningStatus;
                  int first = data1;
                  received = 0;
                  data1 = -1;
                  sendMidiEvent(deviceId, currentPort, new int[]{status, first});
                }
              }
            }
          });
          connectedPorts.add(port);
          connected++;
        } catch (IOException | RuntimeException e) {
          midiLastError = deviceName + ": falha ao conectar output port " + portIndex + " — " + e.getMessage();
          close(port);
        }
      }
      midiPorts.put(deviceId, connectedPorts);
      midiStates.put(deviceId, connected > 0 ? "CONNECTED" : "NO_RECEIVER");
      if (connected == 0 && midiLastError.isEmpty()) midiLastError = deviceName + ": nenhuma porta MIDI pôde ser conectada";
      announce();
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
    // Keep UI telemetry lightweight during rapid playing; refresh on first event and every 32 messages.
    if (count == 1L || count % 32L == 0L) {
      ui.post(() -> js("window.__midiDiagnostic&&window.__midiDiagnostic(" + midiDiagnosticsJson() + ")"));
    }
  }

'''
s = s[:start] + replacement + s[end:]

start = s.index("  private void announce()")
end = s.index("  private void js(", start)
replacement = r'''  private void announce() {
    JSONArray devices = new JSONArray();
    if (midi != null) {
      for (MidiDeviceInfo info : midi.getDevices()) {
        JSONObject item = new JSONObject();
        try {
          item.put("id", info.getId());
          item.put("name", String.valueOf(info.getProperties().getString(MidiDeviceInfo.PROPERTY_NAME)));
          item.put("outputPorts", info.getOutputPortCount());
          item.put("inputPorts", info.getInputPortCount());
          item.put("state", midiStates.getOrDefault(info.getId(), "DETECTED"));
          devices.put(item);
        } catch (org.json.JSONException ignored) {}
      }
    }
    js("window.__devices&&window.__devices(" + devices + ")");
    js("window.__midiDiagnostic&&window.__midiDiagnostic(" + midiDiagnosticsJson() + ")");
  }

  private String midiDiagnosticsJson() {
    int detected = midi == null ? 0 : midi.getDevices().length;
    int opened = open.size();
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
s = s[:start] + replacement + s[end:]

if "midiDiagnostics()" not in s:
    anchor = "    @JavascriptInterface public void scan() {"
    if anchor not in s:
        raise SystemExit("MainActivity: Bridge.scan anchor not found")
    s = s.replace(anchor, '    @JavascriptInterface public String midiDiagnostics() { return midiDiagnosticsJson(); }\n' + anchor, 1)

old_destroy = """    for (MidiDevice d : open.values()) close(d);
    web.destroy();"""
new_destroy = """    for (List<MidiOutputPort> ports : midiPorts.values()) for (MidiOutputPort port : ports) close(port);
    midiPorts.clear();
    for (MidiDevice d : open.values()) close(d);
    open.clear();
    web.destroy();"""
if old_destroy in s:
    s = s.replace(old_destroy, new_destroy, 1)
elif "for (List<MidiOutputPort> ports : midiPorts.values())" not in s:
    raise SystemExit("MainActivity: onDestroy anchor not found")

p.write_text(s)
print("USB-MIDI diagnostics and multi-port receiver patch applied.")

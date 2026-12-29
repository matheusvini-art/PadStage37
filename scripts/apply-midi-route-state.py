#!/usr/bin/env python3
"""Keep each MIDI Note Off on the same native/JS route used by its Note On."""
from pathlib import Path

ROOT = Path.cwd()
ACTIVITY = ROOT / "app/src/main/java/com/padstage/app/MainActivity.java"
source = ACTIVITY.read_text(encoding="utf-8")

field_anchor = "    private volatile boolean midiLearnPending;"
field_new = """    private volatile boolean midiLearnPending;
    private final Object midiRouteLock = new Object();
    private final Map<String, Integer> nativeMidiNoteRoutes = new HashMap<>();
    private final Map<String, Integer> javascriptMidiNoteRoutes = new HashMap<>();"""
if field_new not in source:
    if source.count(field_anchor) != 1:
        raise SystemExit("MIDI route-state field anchor not found exactly once.")
    source = source.replace(field_anchor, field_new, 1)

helper_anchor = "    private void dispatchMidiMessage(int deviceId, int status, int data1, int data2) {"
helpers = """    private String midiRouteKey(int deviceId, int channel, int note) {
        return deviceId + ":" + channel + ":" + note;
    }

    private void rememberMidiRoute(Map<String, Integer> routes, String key) {
        synchronized (midiRouteLock) {
            routes.put(key, routes.getOrDefault(key, 0) + 1);
        }
    }

    private boolean consumeMidiRoute(Map<String, Integer> routes, String key) {
        synchronized (midiRouteLock) {
            Integer count = routes.get(key);
            if (count == null || count <= 0) return false;
            if (count == 1) routes.remove(key);
            else routes.put(key, count - 1);
            return true;
        }
    }

    private void clearMidiRouteCounts(int deviceId) {
        String prefix = deviceId + ":";
        synchronized (midiRouteLock) {
            nativeMidiNoteRoutes.keySet().removeIf(key -> key.startsWith(prefix));
            javascriptMidiNoteRoutes.keySet().removeIf(key -> key.startsWith(prefix));
        }
    }

"""
if "private void rememberMidiRoute(" not in source:
    if source.count(helper_anchor) != 1:
        raise SystemExit("MIDI dispatch helper anchor not found exactly once.")
    source = source.replace(helper_anchor, helpers + helper_anchor, 1)

old_dispatch = """    private void dispatchMidiMessage(int deviceId, int status, int data1, int data2) {
        int type = status & 0xF0;
        int channel = status & 0x0F;
        int note = data1 & 0x7F;
        int value = data2 & 0x7F;
        boolean ready = audioEngine != null && audioEngine.isRunning() && audioEngine.hasMidiPerformanceConfig();

        // MIDI Learn consumes only Note On. Existing held notes still receive Note Off.
        boolean learningNote = midiLearnPending && type == 0x90 && value > 0;
        if (learningNote || !ready) {
            js("window.__midi&&__midi([" + status + "," + note + "," + value + "])");
            return;
        }
        if (type == 0x90 && value > 0) {
            int route = audioEngine.midiNoteOn(deviceId, channel, note, value);
            if (route == -2) {
                js("window.__midi&&__midi([" + status + "," + note + "," + value + "])");
            } else if (route >= 0) {
                js("window.__nativeMidiPadHit&&__nativeMidiPadHit(" + route + ")");
            } else {
                js("window.__padStageVirtualKey&&__padStageVirtualKey(" + note + ", 'midi-" + channel + "', true)");
            }
            return;
        }
        if (type == 0x80 || (type == 0x90 && value == 0)) {
            audioEngine.midiNoteOff(deviceId, channel, note);
            js("window.__padStageVirtualKey&&__padStageVirtualKey(" + note + ", 'midi-" + channel + "', false)");
            return;
        }
        if (type == 0xB0 && note == 64) {
            audioEngine.midiSustain(deviceId, channel, value >= 64);
            js("window.__midi&&__midi([" + status + "," + note + "," + value + "])");
            return;
        }
        if (type == 0xE0) {
            int bend14 = ((value << 7) | note) - 8192;
            audioEngine.pitchBend((bend14 / 8192f) * 2f);
            return;
        }
        if (type == 0xD0) { audioEngine.aftertouch(note / 127f); return; }
        if (type == 0xA0) { audioEngine.polyAftertouch(note, value / 127f); return; }
        js("window.__midi&&__midi([" + status + "," + note + "," + value + "])");
    }"""
new_dispatch = """    private void dispatchMidiMessage(int deviceId, int status, int data1, int data2) {
        int type = status & 0xF0;
        int channel = status & 0x0F;
        int note = data1 & 0x7F;
        int value = data2 & 0x7F;
        boolean ready = audioEngine != null && audioEngine.isRunning() && audioEngine.hasMidiPerformanceConfig();
        String routeKey = midiRouteKey(deviceId, channel, note);

        // MIDI Learn consumes only Note On. It must not create a sounding voice.
        boolean learningNote = midiLearnPending && type == 0x90 && value > 0;
        if (learningNote) {
            js("window.__midi&&__midi([" + status + "," + note + "," + value + "])");
            return;
        }

        if (type == 0x80 || (type == 0x90 && value == 0)) {
            // A key-up always follows the route that handled its key-down, even
            // when AudioTrack became ready (or was restarted) in between.
            if (consumeMidiRoute(nativeMidiNoteRoutes, routeKey)) {
                if (audioEngine != null) audioEngine.midiNoteOff(deviceId, channel, note);
                js("window.__padStageVirtualKey&&__padStageVirtualKey(" + note + ", 'midi-" + channel + "', false)");
                return;
            }
            if (consumeMidiRoute(javascriptMidiNoteRoutes, routeKey)) {
                js("window.__midi&&__midi([" + status + "," + note + "," + value + "])");
                return;
            }
            if (ready) {
                audioEngine.midiNoteOff(deviceId, channel, note);
                js("window.__padStageVirtualKey&&__padStageVirtualKey(" + note + ", 'midi-" + channel + "', false)");
            } else {
                js("window.__midi&&__midi([" + status + "," + note + "," + value + "])");
            }
            return;
        }

        if (type == 0x90 && value > 0) {
            if (!ready) {
                rememberMidiRoute(javascriptMidiNoteRoutes, routeKey);
                js("window.__midi&&__midi([" + status + "," + note + "," + value + "])");
                return;
            }
            int route = audioEngine.midiNoteOn(deviceId, channel, note, value);
            if (route == -2) {
                rememberMidiRoute(javascriptMidiNoteRoutes, routeKey);
                js("window.__midi&&__midi([" + status + "," + note + "," + value + "])");
            } else {
                rememberMidiRoute(nativeMidiNoteRoutes, routeKey);
                if (route >= 0) {
                    js("window.__nativeMidiPadHit&&__nativeMidiPadHit(" + route + ")");
                } else {
                    js("window.__padStageVirtualKey&&__padStageVirtualKey(" + note + ", 'midi-" + channel + "', true)");
                }
            }
            return;
        }

        if (!ready) {
            js("window.__midi&&__midi([" + status + "," + note + "," + value + "])");
            return;
        }
        if (type == 0xB0 && note == 64) {
            audioEngine.midiSustain(deviceId, channel, value >= 64);
            js("window.__midi&&__midi([" + status + "," + note + "," + value + "])");
            return;
        }
        if (type == 0xE0) {
            int bend14 = ((value << 7) | note) - 8192;
            audioEngine.pitchBend((bend14 / 8192f) * 2f);
            return;
        }
        if (type == 0xD0) { audioEngine.aftertouch(note / 127f); return; }
        if (type == 0xA0) { audioEngine.polyAftertouch(note, value / 127f); return; }
        js("window.__midi&&__midi([" + status + "," + note + "," + value + "])");
    }"""
if new_dispatch not in source:
    if source.count(old_dispatch) != 1:
        raise SystemExit(f"Native MIDI dispatch body not found exactly once ({source.count(old_dispatch)}).")
    source = source.replace(old_dispatch, new_dispatch, 1)

disconnect_old = """        if (audioEngine != null) audioEngine.releaseMidiDevice(id);
        announceMidiDevices();"""
disconnect_new = """        clearMidiRouteCounts(id);
        if (audioEngine != null) audioEngine.releaseMidiDevice(id);
        announceMidiDevices();"""
if disconnect_new not in source:
    if source.count(disconnect_old) != 1:
        raise SystemExit("Disconnect route cleanup anchor not found exactly once.")
    source = source.replace(disconnect_old, disconnect_new, 1)

ACTIVITY.write_text(source, encoding="utf-8")

ENGINE = ROOT / "app/src/main/java/com/padstage/app/PadAudioEngine.java"
engine_source = ENGINE.read_text(encoding="utf-8")
stop_old = """        voices.clear();
        commands.clear();
    }"""
stop_new = """        voices.clear();
        commands.clear();
        synchronized (midiStateLock) {
            midiHeldVoices.clear();
            midiSustainedVoices.clear();
            midiSustainChannels.clear();
        }
    }"""
if stop_new not in engine_source:
    if engine_source.count(stop_old) != 1:
        raise SystemExit("AudioTrack stop cleanup anchor not found exactly once.")
    engine_source = engine_source.replace(stop_old, stop_new, 1)
ENGINE.write_text(engine_source, encoding="utf-8")

print("MIDI route-state protection and AudioTrack restart cleanup applied.")

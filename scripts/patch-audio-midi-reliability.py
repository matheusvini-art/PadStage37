#!/usr/bin/env python3
"""Reliability fixes for native audio headroom and USB-MIDI event delivery."""
from pathlib import Path

engine = Path("app/src/main/java/com/padstage/app/PadAudioEngine.java")
source = engine.read_text()

old_voice = "Voice v = Voice.instrument(voiceId, freq, d[0], vel * .24f, bright);"
new_voice = "Voice v = Voice.instrument(voiceId, freq, d[0], vel * .24f * volume, bright);"
if old_voice in source:
    source = source.replace(old_voice, new_voice, 1)
elif new_voice not in source:
    raise SystemExit("Audio: layer volume is not applied to instrument voices.")

old_pcm = """                float outL = preL * limiterGain;
                float outR = preR * limiterGain;
                l[frame] = outL; r[frame] = outR;
                pcm[frame * 2] = (short) (outL * 32767f);
                pcm[frame * 2 + 1] = (short) (outR * 32767f);"""
new_pcm = """                float outL = preL * limiterGain;
                float outR = preR * limiterGain;
                // Guard the PCM boundary against NaN/Infinity and any transient
                // outside signed 16-bit full scale. Keep stereo linked.
                if (!Float.isFinite(outL) || !Float.isFinite(outR)) {
                    outL = 0f;
                    outR = 0f;
                }
                outL = clamp(outL, -.92f, .92f);
                outR = clamp(outR, -.92f, .92f);
                l[frame] = outL; r[frame] = outR;
                pcm[frame * 2] = (short) (outL * 32767f);
                pcm[frame * 2 + 1] = (short) (outR * 32767f);"""
if old_pcm in source:
    source = source.replace(old_pcm, new_pcm, 1)
elif "Guard the PCM boundary against NaN/Infinity" not in source:
    raise SystemExit("Audio: PCM output boundary anchor not found.")
engine.write_text(source)

activity = Path("app/src/main/java/com/padstage/app/MainActivity.java")
source = activity.read_text()
if "private final ArrayDeque<String> midiPendingEvents" not in source:
    imports_anchor = "import java.util.ArrayList;"
    if imports_anchor not in source:
        raise SystemExit("MIDI: ArrayList import anchor not found.")
    source = source.replace(imports_anchor, imports_anchor + "\nimport java.util.ArrayDeque;", 1)
    fields_anchor = "    private final Map<Integer, Long> midiEventCounts = new HashMap<>();"
    fields_new = fields_anchor + """
    private final ArrayDeque<String> midiPendingEvents = new ArrayDeque<>();
    private boolean midiFlushScheduled;
"""
    if fields_anchor not in source:
        raise SystemExit("MIDI: event counter field anchor not found.")
    source = source.replace(fields_anchor, fields_new, 1)

old_send = """    private void sendMidiEvent(int deviceId, int portIndex, int[] values) {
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
    }"""
new_send = """    private void sendMidiEvent(int deviceId, int portIndex, int[] values) {
        JSONArray data = new JSONArray();
        for (int value : values) data.put(value);
        long count;
        synchronized (midiEventCounts) {
            count = midiEventCounts.getOrDefault(deviceId, 0L) + 1L;
            midiEventCounts.put(deviceId, count);
        }
        JSONObject event = new JSONObject();
        try {
            event.put("deviceId", deviceId);
            event.put("portIndex", portIndex);
            event.put("data", data);
        } catch (org.json.JSONException ignored) { return; }
        synchronized (midiPendingEvents) {
            midiPendingEvents.addLast(event.toString());
            if (!midiFlushScheduled) {
                midiFlushScheduled = true;
                ui.postDelayed(this::flushMidiEvents, 2L);
            }
        }
        if (count == 1L || count % 64L == 0L) {
            ui.post(() -> js("window.__midiDiagnostic&&window.__midiDiagnostic(" + midiDiagnosticsJson() + ")"));
        }
    }

    // Coalesce USB-MIDI callbacks into short ordered batches. Posting one
    // WebView task per MIDI byte/event can starve the main thread and lose notes.
    private void flushMidiEvents() {
        JSONArray batch = new JSONArray();
        boolean more;
        synchronized (midiPendingEvents) {
            int count = 0;
            while (!midiPendingEvents.isEmpty() && count++ < 256) {
                try { batch.put(new JSONObject(midiPendingEvents.removeFirst())); }
                catch (org.json.JSONException ignored) {}
            }
            more = !midiPendingEvents.isEmpty();
            if (!more) midiFlushScheduled = false;
        }
        if (batch.length() > 0 && web != null && pageReady) {
            web.evaluateJavascript("window.__midiBatch&&window.__midiBatch(" + batch.toString() + ")", null);
        }
        if (more) ui.postDelayed(this::flushMidiEvents, 1L);
    }"""
if old_send in source:
    source = source.replace(old_send, new_send, 1)
elif "private void flushMidiEvents()" not in source:
    raise SystemExit("MIDI: sendMidiEvent anchor not found.")
activity.write_text(source)

bridge = Path("bridge.js")
source = bridge.read_text()
old_bridge = """  window.__midi = (deviceId, portIndex, data) => {
    const input = inputs.get(keyOf(deviceId, portIndex));
    if (!input || !Array.isArray(data)) return;
    input.onmidimessage?.({ data: Uint8Array.from(data), receivedTime: performance.now(), target: input });
  };"""
new_bridge = """  const dispatchMidi = (deviceId, portIndex, data, receivedTime) => {
    const input = inputs.get(keyOf(deviceId, portIndex));
    if (!input || !Array.isArray(data)) return;
    input.onmidimessage?.({ data: Uint8Array.from(data), receivedTime, target: input });
  };

  window.__midi = (deviceId, portIndex, data) =>
    dispatchMidi(deviceId, portIndex, data, performance.now());

  window.__midiBatch = events => {
    if (!Array.isArray(events)) return;
    const receivedTime = performance.now();
    for (const event of events) {
      if (!event) continue;
      dispatchMidi(Number(event.deviceId), Number(event.portIndex), event.data, receivedTime);
    }
  };"""
if old_bridge in source:
    source = source.replace(old_bridge, new_bridge, 1)
elif "window.__midiBatch = events =>" not in source:
    raise SystemExit("MIDI: WebView dispatch anchor not found.")
bridge.write_text(source)
print("Audio layer gain/PCM guards and ordered batched USB-MIDI delivery applied.")

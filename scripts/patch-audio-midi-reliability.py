#!/usr/bin/env python3
"""Harden the native mix bus and deliver USB-MIDI events without WebView queue loss."""
from pathlib import Path


def replace_once(text: str, old: str, new: str, label: str) -> str:
    if old in text:
        return text.replace(old, new, 1)
    if new in text:
        return text
    raise SystemExit(f"{label}: expected source anchor was not found")


# ---------------------------------------------------------------------------
# Native audio engine: apply each layer's saved volume and limit the complete
# stereo block. Never change gain sample-by-sample based on the current sample:
# that creates amplitude modulation and audible harmonic distortion.
# ---------------------------------------------------------------------------
engine_path = Path("app/src/main/java/com/padstage/app/PadAudioEngine.java")
engine = engine_path.read_text()

voice_anchor = "Voice v = Voice.instrument(voiceId, freq, d[0], vel * .24f, bright);"
if voice_anchor not in engine:
    raise SystemExit("Audio: instrument voice creation anchor changed.")
if "vel * .24f * volume" in engine:
    raise SystemExit("Audio: duplicated layer gain detected.")
if "sample *= faders[v.layer]" not in engine:
    raise SystemExit("Audio: per-layer fader must be applied exactly once in the render loop.")

old_sample_limiter = """                float preL = wetL * master;
                float preR = wetR * master;
                float inputPeak = Math.max(Math.abs(preL), Math.abs(preR));
                float targetGain = inputPeak > .84f ? (.84f / inputPeak) : 1f;
                // Instant attack avoids a clipped first transient; slow per-sample release avoids pumping.
                if (targetGain < limiterGain) limiterGain = targetGain;
                else limiterGain += (1f - limiterGain) * .00015f;
                float outL = preL * limiterGain;
                float outR = preR * limiterGain;
                l[frame] = outL; r[frame] = outR;
                pcm[frame * 2] = (short) (outL * 32767f);
                pcm[frame * 2 + 1] = (short) (outR * 32767f);"""

new_block_mix = """                float preL = wetL * master;
                float preR = wetR * master;
                // Sanitize invalid DSP values before they can poison the PCM block.
                if (Float.isNaN(preL) || Float.isInfinite(preL)
                        || Float.isNaN(preR) || Float.isInfinite(preR)) {
                    preL = 0f;
                    preR = 0f;
                }
                l[frame] = preL;
                r[frame] = preR;
                blockPeak = Math.max(blockPeak, Math.max(Math.abs(preL), Math.abs(preR)));"""

engine = replace_once(engine, old_sample_limiter, new_block_mix, "Audio block collection")

old_sample_meter = """                float peak = Math.max(Math.abs(outL), Math.abs(outR));
                if (peak > meterPeak) meterPeak = peak;"""
if old_sample_meter in engine:
    engine = engine.replace(old_sample_meter, "", 1)
elif "float peak = Math.max(Math.abs(outL), Math.abs(outR));" in engine:
    raise SystemExit("Audio: obsolete per-sample meter still references removed output variables.")


loop_anchor = "            for (int frame = 0; frame < BLOCK; frame++) {"
block_anchor = "            float blockPeak = 0f;\n" + loop_anchor
if block_anchor not in engine:
    engine = replace_once(engine, loop_anchor, block_anchor, "Audio block peak")

render_anchor = "            long renderElapsed = System.nanoTime() - renderStartedNanos;"
block_limiter = """            // One stereo-linked gain per 4 ms block prevents inter-channel image shifts.
            // Attack is immediate; release is smoothed over roughly 50 ms.
            float targetGain = blockPeak > .88f ? (.88f / blockPeak) : 1f;
            if (targetGain < limiterGain) limiterGain = targetGain;
            else limiterGain += (1f - limiterGain) * .08f;
            for (int frame = 0; frame < BLOCK; frame++) {
                float outL = clamp(l[frame] * limiterGain, -.90f, .90f);
                float outR = clamp(r[frame] * limiterGain, -.90f, .90f);
                pcm[frame * 2] = (short) (outL * 32767f);
                pcm[frame * 2 + 1] = (short) (outR * 32767f);
                float outputPeak = Math.max(Math.abs(outL), Math.abs(outR));
                if (outputPeak > meterPeak) meterPeak = outputPeak;
            }
"""
if "One stereo-linked gain per 4 ms block" not in engine:
    engine = replace_once(engine, render_anchor, block_limiter + render_anchor, "Audio block limiter")
if "float blockPeak = 0f;" not in engine or "One stereo-linked gain per 4 ms block" not in engine:
    raise SystemExit("Audio limiter: incomplete block-level limiter output.")
engine_path.write_text(engine)


# ---------------------------------------------------------------------------
# Android MIDI bridge: keep per-port event order, schedule only one UI flush,
# and retain events until WebView has completed loading.
# ---------------------------------------------------------------------------
activity_path = Path("app/src/main/java/com/padstage/app/MainActivity.java")
activity = activity_path.read_text()

if "private final ArrayDeque<String> midiPendingEvents" not in activity:
    activity = replace_once(
        activity,
        "import java.util.ArrayList;",
        "import java.util.ArrayList;\nimport java.util.ArrayDeque;",
        "MIDI queue import"
    )
    fields_anchor = "    private final Map<Integer, Long> midiEventCounts = new HashMap<>();"
    fields_new = fields_anchor + """
    private final ArrayDeque<String> midiPendingEvents = new ArrayDeque<>();
    private boolean midiFlushScheduled;
"""
    activity = replace_once(activity, fields_anchor, fields_new, "MIDI queue fields")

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
        } catch (org.json.JSONException ignored) {
            return;
        }
        synchronized (midiPendingEvents) {
            midiPendingEvents.addLast(event.toString());
        }
        scheduleMidiFlush();
        if (count == 1L || count % 64L == 0L) {
            ui.post(() -> js("window.__midiDiagnostic&&window.__midiDiagnostic(" + midiDiagnosticsJson() + ")"));
        }
    }

    private void scheduleMidiFlush() {
        synchronized (midiPendingEvents) {
            if (midiPendingEvents.isEmpty() || midiFlushScheduled) return;
            midiFlushScheduled = true;
        }
        ui.post(this::flushMidiEvents);
    }

    private void flushMidiEvents() {
        if (web == null || !pageReady) {
            synchronized (midiPendingEvents) { midiFlushScheduled = false; }
            return;
        }
        JSONArray batch = new JSONArray();
        boolean more;
        synchronized (midiPendingEvents) {
            int count = 0;
            while (!midiPendingEvents.isEmpty() && count < 256) {
                count++;
                try {
                    batch.put(new JSONObject(midiPendingEvents.removeFirst()));
                } catch (org.json.JSONException ignored) {
                    // Only malformed internal queue entries are skipped.
                }
            }
            more = !midiPendingEvents.isEmpty();
            if (!more) midiFlushScheduled = false;
        }
        if (batch.length() > 0) {
            web.evaluateJavascript("window.__midiBatch&&window.__midiBatch(" + batch.toString() + ")", null);
        }
        if (more) ui.post(this::flushMidiEvents);
    }"""

if "private void scheduleMidiFlush()" not in activity:
    activity = replace_once(activity, old_send, new_send, "MIDI event dispatch")

page_anchor = """                pageReady = true;
                announceMidiDevices();
                announceAudioDevices();"""
page_replacement = """                pageReady = true;
                announceMidiDevices();
                announceAudioDevices();
                scheduleMidiFlush();"""
if page_replacement not in activity:
    activity = replace_once(activity, page_anchor, page_replacement, "MIDI flush after page ready")

activity_path.write_text(activity)


# ---------------------------------------------------------------------------
# WebView bridge: dispatch each ordered event synchronously in one JS task.
# ---------------------------------------------------------------------------
bridge_path = Path("bridge.js")
bridge = bridge_path.read_text()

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

bridge = replace_once(bridge, old_bridge, new_bridge, "WebView MIDI batch bridge")
bridge_path.write_text(bridge)

print("Audio block limiter, per-layer gain and ordered MIDI queue applied.")

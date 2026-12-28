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
# Native audio engine: preserve the single per-layer fader stage and limit the
# complete stereo block. Never change gain sample-by-sample based on the current sample:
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
                l[frame] = preL;
                r[frame] = preR;"""

engine = replace_once(engine, old_sample_limiter, new_block_mix, "Audio block collection")

old_sample_meter = """                float peak = Math.max(Math.abs(outL), Math.abs(outR));
                if (peak > meterPeak) meterPeak = peak;"""
engine = engine.replace(old_sample_meter, "", 1)

loop_anchor = "            float blockPeak = 0f;\n            for (int frame = 0; frame < BLOCK; frame++) {"
loop_replacement = "            for (int frame = 0; frame < BLOCK; frame++) {"
if loop_anchor in engine:
    engine = engine.replace(loop_anchor, loop_replacement, 1)
elif "float blockPeak = 0f;" in engine:
    raise SystemExit("Audio: unexpected block-peak declaration.")
elif "            for (int frame = 0; frame < BLOCK; frame++) {" not in engine:
    raise SystemExit("Audio: render loop anchor not found.")

render_anchor = "            long renderElapsed = System.nanoTime() - renderStartedNanos;"
if "meterPeak = limiter.process(l, r, pcm, BLOCK);" not in engine:
    engine = replace_once(engine, render_anchor,
                          "            meterPeak = limiter.process(l, r, pcm, BLOCK);\n" + render_anchor,
                          "Audio block limiter integration")

engine = engine.replace("    private float limiterGain = 1f;\n", "", 1)
if "private final StereoBlockLimiter limiter = new StereoBlockLimiter();" not in engine:
    engine = replace_once(engine, "    private volatile float meterPeak;\n",
                          "    private volatile float meterPeak;\n    private final StereoBlockLimiter limiter = new StereoBlockLimiter();\n",
                          "Audio limiter field")

if "blockPeak" in engine or "limiterGain" in engine or "new float[] {0}" in engine:
    raise SystemExit("Audio limiter refactor left stale inline limiter state.")

engine_path.write_text(engine)

limiter_path = Path("app/src/main/java/com/padstage/app/StereoBlockLimiter.java")
limiter_source = r'''package com.padstage.app;

/** Zero-lookahead, stereo-linked block peak limiter for PCM16 output. */
final class StereoBlockLimiter {
    private static final float PEAK_TARGET = 0.88f;
    private static final float PCM_CEILING = 0.90f;
    private static final float RELEASE_COEFFICIENT = 0.08f;

    private volatile float gain = 1f;
    private volatile float inputPeak;
    private volatile float gainReductionDb;
    private volatile int attenuatedSamples;
    private volatile int clippedSamples;
    private volatile int sanitizedSamples;
    private volatile long limitedBlocks;

    float process(float[] left, float[] right, short[] pcm, int frames) {
        if (left == null || right == null || pcm == null || frames < 0
                || frames > left.length || frames > right.length || frames * 2 > pcm.length) {
            throw new IllegalArgumentException("Invalid stereo block buffers.");
        }

        float blockPeak = 0f;
        int sanitized = 0;
        for (int i = 0; i < frames; i++) {
            float rawL = left[i];
            float rawR = right[i];
            if (!isFinite(rawL)) sanitized++;
            if (!isFinite(rawR)) sanitized++;
            float l = finiteOrZero(rawL);
            float r = finiteOrZero(rawR);
            left[i] = l;
            right[i] = r;
            blockPeak = Math.max(blockPeak, Math.max(Math.abs(l), Math.abs(r)));
        }

        inputPeak = blockPeak;
        sanitizedSamples = sanitized;
        float targetGain = blockPeak > PEAK_TARGET ? PEAK_TARGET / blockPeak : 1f;
        if (targetGain < gain) gain = targetGain;
        else gain += (1f - gain) * RELEASE_COEFFICIENT;
        gainReductionDb = gain < .999999f ? (float) (20.0 * Math.log10(gain)) : 0f;
        if (gain < .999999f) limitedBlocks++;

        float outputPeak = 0f;
        int attenuated = 0;
        int clipped = 0;
        for (int i = 0; i < frames; i++) {
            float scaledL = left[i] * gain;
            float scaledR = right[i] * gain;
            if (gain < .999999f) {
                if (left[i] != 0f) attenuated++;
                if (right[i] != 0f) attenuated++;
            }
            if (Math.abs(scaledL) > PCM_CEILING) clipped++;
            if (Math.abs(scaledR) > PCM_CEILING) clipped++;
            float l = clamp(scaledL, -PCM_CEILING, PCM_CEILING);
            float r = clamp(scaledR, -PCM_CEILING, PCM_CEILING);
            pcm[i * 2] = (short) (l * 32767f);
            pcm[i * 2 + 1] = (short) (r * 32767f);
            outputPeak = Math.max(outputPeak, Math.max(Math.abs(l), Math.abs(r)));
        }
        attenuatedSamples = attenuated;
        clippedSamples = clipped;
        return outputPeak;
    }

    float currentGain() { return gain; }
    float inputPeak() { return inputPeak; }
    float gainReductionDb() { return gainReductionDb; }
    int attenuatedSamples() { return attenuatedSamples; }
    int clippedSamples() { return clippedSamples; }
    int sanitizedSamples() { return sanitizedSamples; }
    long limitedBlocks() { return limitedBlocks; }

    private static boolean isFinite(float value) {
        return !Float.isNaN(value) && !Float.isInfinite(value);
    }

    private static float finiteOrZero(float value) {
        return isFinite(value) ? value : 0f;
    }

    private static float clamp(float value, float min, float max) {
        return Math.max(min, Math.min(max, value));
    }
}
'''
limiter_path.write_text(limiter_source)

# ---------------------------------------------------------------------------
# Non-invasive audio diagnostics: distinguish mix overload, limiter activity
# and render deadline misses before changing sound gain or polyphony.
# ---------------------------------------------------------------------------
engine = engine_path.read_text()
fields_anchor = "    private volatile int activeVoices;\n"
fields_replacement = fields_anchor + """    private volatile int activeKeyVoices;
    private volatile int activePadVoices;
    private volatile float mixInputPeak;
    private volatile float preLimiterPeak;
    private volatile long renderDeadlineMisses;
"""
if fields_replacement not in engine:
    engine = replace_once(engine, fields_anchor, fields_replacement, "Audio diagnostic counters")

json_anchor = """                + ",\\"routedDeviceId\\":" + routedId + "}";"""
json_replacement = """                + ",\\"activeKeyVoices\\":" + activeKeyVoices
                + ",\\"activePadVoices\\":" + activePadVoices
                + ",\\"mixInputPeak\\":" + mixInputPeak
                + ",\\"preLimiterPeak\\":" + preLimiterPeak
                + ",\\"limiterGain\\":" + limiter.currentGain()
                + ",\\"limiterReductionDb\\":" + limiter.gainReductionDb()
                + ",\\"limiterAttenuatedSamples\\":" + limiter.attenuatedSamples()
                + ",\\"limiterClippedSamples\\":" + limiter.clippedSamples()
                + ",\\"limiterSanitizedSamples\\":" + limiter.sanitizedSamples()
                + ",\\"limiterActiveBlocks\\":" + limiter.limitedBlocks()
                + ",\\"renderDeadlineMisses\\":" + renderDeadlineMisses
                + ",\\"routedDeviceId\\":" + routedId + "}";"""
engine = replace_once(engine, json_anchor, json_replacement, "Audio diagnostics JSON fields")

mix_anchor = """            Arrays.fill(l, 0f); Arrays.fill(r, 0f);
            meterPeak = 0f;"""
mix_replacement = """            Arrays.fill(l, 0f); Arrays.fill(r, 0f);
            meterPeak = 0f;
            float blockMixInputPeak = 0f;"""
engine = replace_once(engine, mix_anchor, mix_replacement, "Audio block input peak")

input_anchor = """                float inL = drumL * dVol + keyL * kVol;
                float inR = drumR * dVol + keyR * kVol;"""
input_replacement = """                float inL = drumL * dVol + keyL * kVol;
                float inR = drumR * dVol + keyR * kVol;
                blockMixInputPeak = Math.max(blockMixInputPeak,
                        Math.max(Math.abs(inL), Math.abs(inR)));"""
engine = replace_once(engine, input_anchor, input_replacement, "Pre-EQ mix peak")

limiter_anchor = """            meterPeak = limiter.process(l, r, pcm, BLOCK);"""
limiter_replacement = """            meterPeak = limiter.process(l, r, pcm, BLOCK);
            mixInputPeak = blockMixInputPeak;
            preLimiterPeak = limiter.inputPeak();"""
engine = replace_once(engine, limiter_anchor, limiter_replacement, "Pre-limiter peak capture")

deadline_anchor = """            if (renderElapsed > maxRenderNanos) maxRenderNanos = renderElapsed;"""
deadline_replacement = deadline_anchor + """
            if (renderElapsed > (BLOCK * 1_000_000_000L) / RATE) renderDeadlineMisses++;"""
engine = replace_once(engine, deadline_anchor, deadline_replacement, "Audio render deadline counter")

voices_anchor = """            activeVoices = voices.size();"""
voices_replacement = """            int keyVoiceCount = 0, padVoiceCount = 0;
            for (Voice voice : voices) {
                if (voice.isPad) padVoiceCount++;
                else keyVoiceCount++;
            }
            activeKeyVoices = keyVoiceCount;
            activePadVoices = padVoiceCount;
            activeVoices = keyVoiceCount + padVoiceCount;"""
engine = replace_once(engine, voices_anchor, voices_replacement, "Per-family voice counts")
engine_path.write_text(engine)

print("Stereo block limiter extracted, integrated and made independently testable.")
print("Audio diagnostics added: mix peak, limiter reduction/clipping and render deadline misses.")



# ---------------------------------------------------------------------------
# Android MIDI bridge: keep per-port event order, schedule only one UI flush,
# and retain events until WebView has completed loading.
# ---------------------------------------------------------------------------
activity_path = Path("app/src/main/java/com/padstage/app/MainActivity.java")
activity = activity_path.read_text()

connect_anchor = "        if (midi == null || !wantedDevices.add(info.getId())) return;"
connect_replacement = connect_anchor + """
        synchronized (midiPendingEvents) {
            disconnectedMidiDevices.remove(info.getId());
        }"""
if connect_replacement not in activity:
    activity = replace_once(activity, connect_anchor, connect_replacement, "MIDI reconnect queue state")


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
    private final Set<Integer> disconnectedMidiDevices = new HashSet<>();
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
            if (disconnectedMidiDevices.contains(deviceId)) return;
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

queue_cleanup = """    private void removePendingMidiEventsForDevice(int deviceId) {
        synchronized (midiPendingEvents) {
            disconnectedMidiDevices.add(deviceId);
            java.util.Iterator<String> iterator = midiPendingEvents.iterator();
            while (iterator.hasNext()) {
                String encoded = iterator.next();
                try {
                    if (new JSONObject(encoded).optInt("deviceId", -1) == deviceId) iterator.remove();
                } catch (org.json.JSONException malformed) {
                    iterator.remove();
                }
            }
        }
    }

"""
if "private void removePendingMidiEventsForDevice(int deviceId)" not in activity:
    activity = replace_once(activity, "    private void disconnectMidi(int id) {",
                             queue_cleanup + "    private void disconnectMidi(int id) {",
                             "MIDI disconnect queue cleanup")
disconnect_anchor = """    private void disconnectMidi(int id) {
        wantedDevices.remove(id);"""
disconnect_replacement = """    private void disconnectMidi(int id) {
        removePendingMidiEventsForDevice(id);
        wantedDevices.remove(id);"""
if disconnect_replacement not in activity:
    activity = replace_once(activity, disconnect_anchor, disconnect_replacement,
                             "Discard queued events from disconnected MIDI device")

old_disconnect_stop = """        close(device);
        if (audioEngine != null) audioEngine.stopAll();
        announceMidiDevices();"""
new_disconnect_stop = """        close(device);
        announceMidiDevices();"""
if old_disconnect_stop in activity:
    activity = activity.replace(old_disconnect_stop, new_disconnect_stop, 1)
elif "private void disconnectMidi(int id)" in activity:
    start = activity.index("    private void disconnectMidi(int id)")
    end = activity.index("    private void announceMidiDevices()", start)
    if "audioEngine.stopAll()" in activity[start:end]:
        raise SystemExit("MIDI disconnect still globally stops audio.")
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

print("Stereo block limiter and ordered USB-MIDI queue applied.")

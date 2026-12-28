#!/usr/bin/env python3
"""Harden PadStage's Android PCM renderer for bounded work and recovery."""
from __future__ import annotations

from pathlib import Path


ROOT = Path("app/src/main/java/com/padstage/app")


def once(source: str, old: str, new: str, label: str) -> str:
    count = source.count(old)
    if count != 1:
        raise SystemExit(f"{label}: expected one source anchor, found {count}.")
    return source.replace(old, new, 1)


def patch_engine() -> None:
    path = ROOT / "PadAudioEngine.java"
    source = path.read_text(encoding="utf-8")
    support = ROOT / "AudioEngineSupport.java"
    if not support.is_file():
        raise SystemExit("AudioEngineSupport.java is required before patching the renderer.")

    # The reconstructed base may already have removed the old unbounded queue import.
    source = source.replace("import java.util.concurrent.ConcurrentLinkedQueue;", "", 1)
    source = once(
        source,
        "private static final int MAX_RECORD_SECONDS = 180;",
        "private static final int MAX_RECORD_SECONDS = 180;\n"
        "    private static final int MAX_COMMANDS_PER_BLOCK = 128;\n"
        "    private static final int RECORD_CHUNK_FRAMES = RATE * 2;",
        "Bounded audio work limits",
    )
    source = once(
        source,
        "private final ConcurrentLinkedQueue<Runnable> commands = new ConcurrentLinkedQueue<>();",
        "private final AudioEngineSupport.BoundedCommandQueue commands = "
        "new AudioEngineSupport.BoundedCommandQueue(2048);",
        "Bounded audio command queue",
    )
    source = once(
        source,
        "    private final Object recordLock = new Object();\n"
        "    private final ArrayList<short[]> recordBlocks = new ArrayList<>();",
        "    private volatile AudioEngineSupport.RecordingBuffer recordingBuffer;",
        "Lock-free chunked recording state",
    )

    # All producers use offer(), never an unbounded add() or a blocking put().
    source = source.replace("commands.add(() ->", "enqueueCommand(() ->")
    if "commands.add(() ->" in source:
        raise SystemExit("An unbounded audio command producer remains.")

    # Note Off is safety-critical: queue overflow must request a short release
    # on every active voice rather than leaving a held note sounding forever.
    note_off_start = source.index("    void noteOff(")
    note_off_end = source.index("\n    void playVoice(", note_off_start)
    note_off = source[note_off_start:note_off_end]
    note_off = once(note_off, "enqueueCommand(() -> {", "enqueueSafetyCommand(() -> {",
                    "Note Off safety enqueue")
    note_off = once(note_off, "        });", "        }, true);",
                    "Note Off safety enqueue terminator")
    source = source[:note_off_start] + note_off + source[note_off_end:]

    source = once(
        source,
        "    void stopAll() { enqueueCommand(() -> { for (Voice v : voices) { v.releaseAt = v.age; v.releaseSeconds = .035f; } }); }",
        "    void stopAll() { enqueueSafetyCommand(() -> { "
        "for (Voice v : voices) { v.releaseAt = v.age; v.releaseSeconds = .035f; } "
        "}, true); }",
        "Stop All safety enqueue",
    )

    # Put the queue API next to the constructor. The producer-side path is
    # bounded, lock-free and deliberately does no work on the caller's thread.
    constructor = "    PadAudioEngine(Listener listener) { this.listener = listener; }\n"
    queue_api = constructor + """
    private void enqueueCommand(Runnable command) {
        if (!commands.offer(command, false)) {
            // Drop non-safety controls rather than growing memory under pressure.
        }
    }

    private void enqueueSafetyCommand(Runnable command, boolean releaseOnOverflow) {
        if (!commands.offer(command, releaseOnOverflow)) {
            // The queue has already latched emergency release when requested.
        }
    }

"""
    if "private void enqueueCommand(Runnable command)" not in source:
        source = once(source, constructor, queue_api, "Audio command producer helpers")

    # Swap recording to an SPSC chunk buffer. No audio-thread monitor, per-block
    # clone, or list growth. The WAV snapshot reads only fully published frames.
    record_start = source.index("    boolean startRecording() {")
    record_end = source.index("\n    float meterPeak()", record_start)
    record_methods = """    boolean startRecording() {
        if (!running) return false;
        try {
            recordingBuffer = new AudioEngineSupport.RecordingBuffer(
                    MAX_RECORD_SECONDS * RATE, RECORD_CHUNK_FRAMES, RATE);
            recording = true;
            return true;
        } catch (OutOfMemoryError error) {
            recordingBuffer = null;
            recording = false;
            report("Memória insuficiente para iniciar a gravação.");
            return false;
        }
    }

    byte[] stopRecordingWav() {
        recording = false;
        AudioEngineSupport.RecordingBuffer completed = recordingBuffer;
        recordingBuffer = null;
        if (completed == null) return null;
        try {
            return completed.toWav();
        } catch (OutOfMemoryError error) {
            report("Memória insuficiente para finalizar o WAV.");
            return null;
        }
    }
"""
    source = source[:record_start] + record_methods + source[record_end:]

    # Bound command work per 4 ms audio block and apply a deterministic panic
    # release if a Note Off/Stop All command was lost at queue capacity.
    old_drain = """            Runnable command;
            while ((command = commands.poll()) != null) {
                try { command.run(); } catch (Throwable e) { Log.e(TAG, "Audio command failed", e); }
            }"""
    new_drain = """            if (commands.consumeEmergencyRelease()) {
                commandOverflowPanics++;
                commands.clear();
                for (Voice voice : voices) {
                    voice.releaseAt = voice.age;
                    voice.releaseSeconds = .035f;
                }
            }
            Runnable command;
            int processedCommands = 0;
            while (processedCommands < MAX_COMMANDS_PER_BLOCK
                    && (command = commands.poll()) != null) {
                processedCommands++;
                try { command.run(); }
                catch (Throwable e) { Log.e(TAG, "Audio command failed", e); }
            }"""
    source = once(source, old_drain, new_drain, "Bounded audio command drain")

    # Recording block append is lock-free and allocates only one chunk every
    # two seconds, rather than cloning 768 bytes every 4 ms.
    old_record = """            if (recording) {
                synchronized (recordLock) {
                    int maxBlocks = MAX_RECORD_SECONDS * RATE / BLOCK;
                    if (recordBlocks.size() < maxBlocks) recordBlocks.add(pcm.clone());
                    else recording = false;
                }
            }"""
    new_record = """            AudioEngineSupport.RecordingBuffer recorder = recordingBuffer;
            if (recording && recorder != null && !recorder.append(pcm)) {
                recording = false;
                recordingBuffer = null;
                report("Gravação concluída: limite de 180 segundos atingido.");
            }"""
    source = once(source, old_record, new_record, "Lock-free audio recording append")

    # Precompute values that are constant for the complete block. This removes
    # divisions, clamps and repeated effect-size calculations from the sample loop.
    source = once(
        source,
        """            float blockMixInputPeak = 0f;
            final float lowGL = dbGain(lowDb), midG = dbGain(midDb), highG = dbGain(highDb);
            for (int frame = 0; frame < BLOCK; frame++) {""",
        """            float blockMixInputPeak = 0f;
            final float lowGL = dbGain(lowDb), midG = dbGain(midDb), highG = dbGain(highDb);
            final float dVol = drums * (muteDrums || ("pad".equals(solo)) ? 0f : 1f);
            final float kVol = pad * (mutePad || ("drums".equals(solo)) ? 0f : 1f);
            final int delaySamples = Math.max(1, Math.min(delayL.length - 1, (int) (delaySeconds * RATE)));
            final int size1 = Math.max(1, Math.min(revL1.length - 1, (int) (RATE * (.045f + .035f * reverbSize))));
            final int size2 = Math.max(1, Math.min(revL2.length - 1, (int) (RATE * (.07f + .04f * reverbSize))));
            for (int frame = 0; frame < BLOCK; frame++) {""",
        "Block-constant DSP parameters",
    )
    source = once(
        source,
        """                float dVol = drums * (muteDrums || ("pad".equals(solo)) ? 0f : 1f);
                float kVol = pad * (mutePad || ("drums".equals(solo)) ? 0f : 1f);
                float inL = drumL * dVol + keyL * kVol;""",
        """                float inL = drumL * dVol + keyL * kVol;""",
        "Remove repeated bus gain calculation",
    )
    source = once(
        source,
        """                float dL = delayL[delayIndex], dR = delayR[delayIndex];
                int delaySamples = Math.max(1, Math.min(delayL.length - 1, (int) (delaySeconds * RATE)));
                int read = delayIndex - delaySamples; if (read < 0) read += delayL.length;
                dL = delayL[read]; dR = delayR[read];
                delayL[delayIndex] = bandL + dL * feedback;
                delayR[delayIndex] = bandR + dR * feedback;
                int size1 = Math.max(1, Math.min(revL1.length - 1, (int) (RATE * (.045f + .035f * reverbSize))));
                int size2 = Math.max(1, Math.min(revL2.length - 1, (int) (RATE * (.07f + .04f * reverbSize))));""",
        """                int read = delayIndex - delaySamples; if (read < 0) read += delayL.length;
                float dL = delayL[read], dR = delayR[read];
                delayL[delayIndex] = bandL + dL * feedback;
                delayR[delayIndex] = bandR + dR * feedback;""",
        "Precomputed delay and reverb tap positions",
    )

    # Pan is constant per voice, so calculate equal-power gains when the voice
    # is constructed, not 48,000 times per second for every active voice.
    source = once(
        source,
        "        float frequency, endFrequency, amplitude, pan, pitch, bright;",
        "        float frequency, endFrequency, amplitude, pan, panLeft = .70710678f, panRight = .70710678f, pitch, bright;",
        "Cached voice pan gains",
    )
    source = once(
        source,
        "        static Voice instrument(int id, float freq, int timbre, float amp, float bright) {",
        """        private void setPan(float value) {
            pan = clamp(value, -1f, 1f);
            panLeft = (float) Math.sqrt((1f - pan) * .5f);
            panRight = (float) Math.sqrt((1f + pan) * .5f);
        }

        static Voice instrument(int id, float freq, int timbre, float amp, float bright) {""",
        "Cached pan setter",
    )
    source = source.replace("v.pan = pan;", "v.setPan(pan);")
    if "v.pan = pan;" in source:
        raise SystemExit("A voice factory still calculates pan dynamically.")
    source = once(
        source,
        """                    float pan = v.pan;
                    float leftGain = (float) Math.sqrt((1f - pan) * .5f);
                    float rightGain = (float) Math.sqrt((1f + pan) * .5f);""",
        """                    float leftGain = v.panLeft;
                    float rightGain = v.panRight;""",
        "Use cached per-voice pan gains",
    )

    # Every sample in these arrays is overwritten below; zero-filling them is
    # redundant work in the 4 ms deadline window.
    source = once(source, "            Arrays.fill(l, 0f); Arrays.fill(r, 0f);\n", "",
                  "Remove redundant block clear")
    source = source.replace("import java.util.Arrays;\n", "")

    # Replace modulo increments in the delay/reverb ring buffers with bounded
    # branches. Tap offsets remain identical; only index advancement changes.
    source = once(
        source,
        """                delayIndex = (delayIndex + 1) % delayL.length;
                reverbIndex1 = (reverbIndex1 + 1) % revL1.length;
                reverbIndex2 = (reverbIndex2 + 1) % revL2.length;""",
        """                if (++delayIndex >= delayL.length) delayIndex = 0;
                if (++reverbIndex1 >= revL1.length) reverbIndex1 = 0;
                if (++reverbIndex2 >= revL2.length) reverbIndex2 = 0;""",
        "Branch-based delay and reverb ring advancement",
    )

    # Wrap the render thread. Unexpected DSP/AudioTrack exceptions now set a
    # visible stopped state and notify the host instead of silently killing it.
    source = once(
        source,
        """    private void renderLoop(AudioTrack outputTrack) {
        Process.setThreadPriority(Process.THREAD_PRIORITY_AUDIO);
        float[] l = new float[BLOCK], r = new float[BLOCK];
        while (running && track == outputTrack) {""",
        """    private void renderLoop(AudioTrack outputTrack) {
        try {
            Process.setThreadPriority(Process.THREAD_PRIORITY_AUDIO);
            float[] l = new float[BLOCK], r = new float[BLOCK];
            while (running && track == outputTrack) {""",
        "Audio renderer exception boundary start",
    )
    source = once(
        source,
        """            long now = System.nanoTime();
            if (now - lastMeterAt > 100_000_000L) lastMeterAt = now;
        }
    }

    private void addVoice(Voice v) {""",
        """            long now = System.nanoTime();
            if (now - lastMeterAt > 100_000_000L) lastMeterAt = now;
            }
        } catch (Throwable fatal) {
            Log.e(TAG, "Fatal audio render failure", fatal);
            if (track == outputTrack && running) {
                running = false;
                report("O motor de áudio foi interrompido e precisa ser reiniciado: "
                        + fatal.getClass().getSimpleName());
            }
        } finally {
            if (track == outputTrack) running = false;
        }
    }

    private void addVoice(Voice v) {""",
        "Audio renderer exception boundary end",
    )

    # Extend diagnostics with bounded-queue pressure and overflow recovery.
    json_anchor = r'''                + ",\"renderDeadlineMisses\":" + renderDeadlineMisses
                + ",\"routedDeviceId\":" + routedId + "}";'''
    json_replacement = r'''                + ",\"renderDeadlineMisses\":" + renderDeadlineMisses
                + ",\"pendingAudioCommands\":" + commands.size()
                + ",\"droppedAudioCommands\":" + commands.droppedCount()
                + ",\"commandOverflowPanics\":" + commandOverflowPanics
                + ",\"recordingFrames\":" + (recordingBuffer == null ? 0 : recordingBuffer.framesWritten())
                + ",\"routedDeviceId\":" + routedId + "}";'''
    source = once(source, json_anchor, json_replacement,
                  "Audio diagnostics queue and recording metrics")

    source = once(
        source,
        "    private volatile long renderDeadlineMisses;",
        "    private volatile long renderDeadlineMisses;\n    private volatile long commandOverflowPanics;",
        "Audio overflow panic metric",
    )

    # A listener/UI problem must never be allowed to terminate the render loop.
    source = once(
        source,
        "    @Override public void close() { stopTrack(); samples.clear(); }",
        "    @Override public void close() {\n"
        "        recording = false;\n"
        "        recordingBuffer = null;\n"
        "        stopTrack();\n"
        "        samples.clear();\n"
        "    }",
        "Release recording memory on engine close",
    )

    source = once(
        source,
        "    private void report(String text) { if (listener != null) listener.onAudioError(text); }",
        """    private void report(String text) {
        if (listener == null) return;
        try { listener.onAudioError(text); }
        catch (Throwable callbackFailure) { Log.e(TAG, "Audio error callback failed", callbackFailure); }
    }""",
        "Safe audio error callback",
    )

    # The recorder is no longer represented by short[] block objects.
    source = source.replace("import java.io.ByteArrayOutputStream;\n", "")
    source = source.replace("import java.io.IOException;\n", "")
    helper_start = source.find("    private static void writeAscii(ByteArrayOutputStream out, String value)")
    if helper_start >= 0:
        helper_end = source.find("\n\n    private static final class Sample", helper_start)
        if helper_end < 0:
            raise SystemExit("WAV helper removal anchor not found.")
        source = source[:helper_start] + source[helper_end + 2:]
    elif "writeAscii(ByteArrayOutputStream" in source:
        raise SystemExit("Unexpected partial legacy WAV helper block.")

    path.write_text(source, encoding="utf-8")


def patch_limiter() -> None:
    path = ROOT / "StereoBlockLimiter.java"
    source = path.read_text(encoding="utf-8")
    source = once(
        source,
        "    private static final float RELEASE_COEFFICIENT = 0.08f;",
        "    private static final float RELEASE_COEFFICIENT = (float) Math.exp(-1.0 / (0.060 * 48000.0));",
        "Per-sample limiter release constant",
    )
    old = """        float targetGain = blockPeak > PEAK_TARGET ? PEAK_TARGET / blockPeak : 1f;
        if (targetGain < gain) gain = targetGain;
        else gain += (1f - gain) * RELEASE_COEFFICIENT;
        gainReductionDb = gain < .999999f ? (float) (20.0 * Math.log10(gain)) : 0f;
        if (gain < .999999f) limitedBlocks++;

        float outputPeak = 0f;
        int attenuated = 0;
        int clipped = 0;
        for (int i = 0; i < frames; i++) {
            float scaledL = left[i] * gain;
            float scaledR = right[i] * gain;"""
    new = """        float targetGain = blockPeak > PEAK_TARGET ? PEAK_TARGET / blockPeak : 1f;
        if (targetGain < gain) gain = targetGain;

        float outputPeak = 0f;
        int attenuated = 0;
        int clipped = 0;
        for (int i = 0; i < frames; i++) {
            // Attack is immediate for the whole known block peak. Release is
            // smoothed sample-by-sample to avoid 4 ms gain steps and pumping.
            if (gain < targetGain) {
                gain += (targetGain - gain) * RELEASE_COEFFICIENT;
                if (gain > targetGain) gain = targetGain;
            }
            float scaledL = left[i] * gain;
            float scaledR = right[i] * gain;"""
    source = once(source, old, new, "Limiter per-sample release algorithm")
    source = once(
        source,
        """        attenuatedSamples = attenuated;
        clippedSamples = clipped;
        return outputPeak;""",
        """        attenuatedSamples = attenuated;
        clippedSamples = clipped;
        gainReductionDb = gain < .999999f ? (float) (20.0 * Math.log10(gain)) : 0f;
        if (gain < .999999f) limitedBlocks++;
        return outputPeak;""",
        "Limiter post-block release metrics",
    )
    path.write_text(source, encoding="utf-8")


def patch_activity() -> None:
    path = ROOT / "MainActivity.java"
    source = path.read_text(encoding="utf-8")

    if "private boolean audioRecoveryScheduled;" not in source:
        source = once(
            source,
            "    private PadAudioEngine audioEngine;",
            "    private PadAudioEngine audioEngine;\n"
            "    private boolean audioRecoveryScheduled;\n"
            "    private int audioRecoveryAttempts;",
            "Audio recovery state",
        )

    source = once(
        source,
        """        boolean started = audioEngine != null && audioEngine.start(target);
        return started;""",
        """        boolean started = audioEngine != null && audioEngine.start(target);
        if (started) audioRecoveryAttempts = 0;
        return started;""",
        "Reset audio recovery after successful start",
    )

    old_route = """        } else if (selected >= 0 && selectedDevice != null) {
            if (audioEngine != null && audioEngine.isRunning() && isUsbAudio(selectedDevice))
                audioEngine.restart(selectedDevice);
            else if (audioEngine != null && audioEngine.isRunning()) audioEngine.setPreferredDevice(selectedDevice);
        }"""
    new_route = """        } else if (selected >= 0 && selectedDevice != null) {
            int routedId = audioEngine == null ? -1 : audioEngine.routedDeviceId();
            if (audioEngine != null && audioEngine.isRunning() && routedId != selectedDevice.getId()) {
                if (isUsbAudio(selectedDevice)) audioEngine.restart(selectedDevice);
                else audioEngine.setPreferredDevice(selectedDevice);
            }
        }"""
    source = once(source, old_route, new_route, "Avoid needless audio route restarts")

    source = once(
        source,
        """    @Override public void onAudioError(String message) {
        js("window.__audioError&&__audioError(" + JSONObject.quote(message) + ")");
    }""",
        """    private void scheduleAudioRecovery() {
        if (audioEngine == null || audioEngine.isRunning() || audioRecoveryScheduled
                || audioRecoveryAttempts >= 1 || isFinishing()) return;
        audioRecoveryScheduled = true;
        audioRecoveryAttempts++;
        ui.postDelayed(() -> {
            audioRecoveryScheduled = false;
            if (audioEngine == null || audioEngine.isRunning() || isFinishing()) return;
            boolean recovered = startAudio();
            if (recovered) {
                audioRecoveryAttempts = 0;
                js("window.__audioRecovered&&__audioRecovered()");
            }
        }, 350L);
    }

    @Override public void onAudioError(String message) {
        js("window.__audioError&&__audioError(" + JSONObject.quote(message) + ")");
        ui.post(this::scheduleAudioRecovery);
    }""",
        "Bounded automatic audio recovery",
    )

    path.write_text(source, encoding="utf-8")


    # Include engine queue pressure in the existing hidden diagnostics panel.
    final_path = Path("final.js")
    final_source = final_path.read_text(encoding="utf-8")
    metric_anchor = " · pads '+x.activePadVoices+'/32 · cortes '+x.voiceSteals"
    metric_replacement = " · pads '+x.activePadVoices+'/32 · fila '+x.pendingAudioCommands"
    metric_replacement += " · descartados '+x.droppedAudioCommands+' · pânicos '+x.commandOverflowPanics"
    metric_replacement += " · cortes '+x.voiceSteals"
    final_source = once(final_source, metric_anchor, metric_replacement, "Audio queue diagnostics UI")
    final_path.write_text(final_source, encoding="utf-8")


def main() -> None:
    patch_engine()
    patch_limiter()
    patch_activity()
    print("Audio engine stability patch applied: bounded commands, lock-free recorder, DSP hot-loop reductions, guarded renderer and one-shot recovery.")


if __name__ == "__main__":
    main()

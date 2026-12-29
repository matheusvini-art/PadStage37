package com.padstage.app;

import android.media.AudioAttributes;
import android.media.AudioDeviceInfo;
import android.media.AudioFormat;
import android.media.AudioTrack;
import android.os.Process;
import android.util.Log;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Android adapter for the native PadStage C++ synthesis, sampler and DSP engine.
 * Java handles MIDI/device lifecycle and configuration only; it never synthesizes samples.
 */
final class PadAudioEngine implements AutoCloseable {
    private static final String TAG = "PadStageAudio";
    private static final int RATE = 48000;
    private static final int BLOCK = 192;
    private static final int MAX_PADS = 16;

    interface Listener { void onAudioError(String message); }

    private final Listener listener;
    private final short[] fallbackPcm = new short[BLOCK * 2];
    private volatile boolean running;
    private volatile boolean oboeActive;
    private volatile boolean watchdogRunning;
    private volatile AudioDeviceInfo preferredDevice;
    private volatile AudioTrack track;
    private volatile Thread renderThread;
    private volatile Thread watchdogThread;
    private volatile MidiPerformanceConfig midiPerformanceConfig;

    PadAudioEngine(Listener listener) { this.listener = listener; }

    synchronized boolean start(AudioDeviceInfo device) {
        if (running) {
            int current = routedDeviceId();
            if ((device == null && current < 0) || (device != null && current == device.getId())) return true;
            return restart(device);
        }
        stopTrack();
        preferredDevice = device;
        if (NativeAudioOutput.start(device == null ? -1 : device.getId())) {
            oboeActive = true;
            running = true;
            startWatchdog();
            return true;
        }
        oboeActive = false;
        return startAudioTrack(device);
    }

    private boolean startAudioTrack(AudioDeviceInfo device) {
        try {
            int minimum = AudioTrack.getMinBufferSize(RATE, AudioFormat.CHANNEL_OUT_STEREO,
                    AudioFormat.ENCODING_PCM_16BIT);
            int bytes = Math.max(BLOCK * 16, minimum > 0 ? minimum * 2 : 8192);
            AudioAttributes attributes = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_GAME)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build();
            AudioFormat format = new AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(RATE)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_STEREO)
                    .build();
            AudioTrack.Builder builder = new AudioTrack.Builder()
                    .setAudioAttributes(attributes)
                    .setAudioFormat(format)
                    .setBufferSizeInBytes(bytes)
                    .setTransferMode(AudioTrack.MODE_STREAM)
                    .setPerformanceMode(AudioTrack.PERFORMANCE_MODE_LOW_LATENCY);
            AudioTrack created = builder.build();
            if (created.getState() != AudioTrack.STATE_INITIALIZED) {
                created.release();
                report("O Android não conseguiu inicializar a saída de áudio.");
                return false;
            }
            int minimumFrames = minimum > 0 ? Math.max(1, minimum / 4) : BLOCK * 2;
            created.setBufferSizeInFrames(Math.max(BLOCK * 2, Math.min(minimumFrames, RATE / 8)));
            if (device != null && !created.setPreferredDevice(device)) {
                Log.w(TAG, "AudioTrack did not accept preferred route " + device.getProductName());
            }
            created.play();
            track = created;
            running = true;
            Thread writer = new Thread(() -> renderFallback(created), "PadStage-AudioTrack");
            renderThread = writer;
            writer.start();
            return true;
        } catch (Throwable error) {
            Log.e(TAG, "AudioTrack fallback failed", error);
            report("Falha ao iniciar a saída AudioTrack: " + error.getMessage());
            stopTrack();
            return false;
        }
    }

    /** AudioTrack fallback asks the same C++ engine for PCM; synthesis stays native. */
    private void renderFallback(AudioTrack output) {
        Process.setThreadPriority(Process.THREAD_PRIORITY_AUDIO);
        int zeroWrites = 0;
        while (running && track == output) {
            if (!NativeAudioOutput.renderShort(fallbackPcm)) {
                java.util.Arrays.fill(fallbackPcm, (short) 0);
            }
            int offset = 0;
            while (running && track == output && offset < fallbackPcm.length) {
                int written;
                try {
                    written = output.write(fallbackPcm, offset, fallbackPcm.length - offset,
                            AudioTrack.WRITE_BLOCKING);
                } catch (Throwable error) { written = -1; }
                if (written < 0) {
                    report("A saída AudioTrack foi interrompida (" + written + ").");
                    running = false;
                    return;
                }
                if (written == 0) {
                    if (++zeroWrites >= 3) {
                        report("AudioTrack não está aceitando áudio. Reinicie a rota.");
                        running = false;
                        return;
                    }
                    Thread.yield();
                } else {
                    zeroWrites = 0;
                    offset += written;
                }
            }
        }
    }

    private void startWatchdog() {
        watchdogRunning = true;
        Thread watchdog = new Thread(() -> {
            while (watchdogRunning && running && oboeActive) {
                if (!NativeAudioOutput.isRunning()) {
                    AudioDeviceInfo fallback = preferredDevice;
                    report("A stream Oboe foi encerrada; tentando a saída AudioTrack.");
                    synchronized (PadAudioEngine.this) {
                        if (watchdogRunning && running && oboeActive) {
                            stopTrack();
                            startAudioTrack(fallback);
                        }
                    }
                    return;
                }
                try { Thread.sleep(120L); }
                catch (InterruptedException ignored) { Thread.currentThread().interrupt(); return; }
            }
        }, "PadStage-Audio-Watchdog");
        watchdog.setDaemon(true);
        watchdogThread = watchdog;
        watchdog.start();
    }

    synchronized boolean restart(AudioDeviceInfo device) {
        stopTrack();
        preferredDevice = device;
        if (NativeAudioOutput.start(device == null ? -1 : device.getId())) {
            oboeActive = true;
            running = true;
            startWatchdog();
            return true;
        }
        oboeActive = false;
        return startAudioTrack(device);
    }

    synchronized boolean setPreferredDevice(AudioDeviceInfo device) {
        preferredDevice = device;
        if (oboeActive) return restart(device);
        AudioTrack current = track;
        return current != null && current.getState() == AudioTrack.STATE_INITIALIZED
                && current.setPreferredDevice(device);
    }

    synchronized void setMirrorDevice(AudioDeviceInfo device) {
        if (!running || device == null || !device.isSink() || device.getId() == routedDeviceId()) {
            NativeAudioOutput.stopMirror();
            return;
        }
        if (!NativeAudioOutput.startMirror(device.getId())) {
            Log.w(TAG, "Saída secundária não foi iniciada; mantendo a rota principal.");
        }
    }

    synchronized int routedDeviceId() {
        if (oboeActive) return NativeAudioOutput.routedDeviceId();
        AudioTrack current = track;
        if (current == null) return -1;
        AudioDeviceInfo routed = current.getRoutedDevice();
        return routed == null ? -1 : routed.getId();
    }

    boolean isRunning() { return running; }
    void setFocusGain(float gain) { NativeAudioOutput.setFocusGain(clamp(gain, 0f, 1f)); }

    boolean loadSfz(String path) {
        return path != null && !path.trim().isEmpty() && NativeAudioOutput.loadSfz(path);
    }
    boolean loadSf2(String path, int bank, int preset) {
        return path != null && !path.trim().isEmpty() && NativeAudioOutput.loadSf2(path, bank, preset);
    }

    boolean loadInstrumentSample(String timbre, int root, int low, int high, int minVelocity,
                                 int maxVelocity, float gain, int loopStart, int loopEnd,
                                 float[] mono, int sampleRate) {
        if (timbre == null || mono == null || sampleRate < 8000 || sampleRate > 192000
                || mono.length < 256 || mono.length > sampleRate * 10 || root < 0 || root > 127
                || low < 0 || high > 127 || low > root || root > high
                || minVelocity < 1 || maxVelocity > 127 || minVelocity > maxVelocity
                || !Float.isFinite(gain) || gain < 0f || gain > 2f) return false;
        boolean loop = loopStart >= 0 || loopEnd >= 0;
        if (loop && (loopStart < 0 || loopEnd <= loopStart || loopEnd >= mono.length)) return false;
        return NativeAudioOutput.loadInstrumentSample(timbre, root, low, high, minVelocity,
                maxVelocity, gain, loopStart, loopEnd, mono, sampleRate);
    }

    boolean loadSample(String key, float[] mono, int sampleRate) {
        if (key == null || mono == null || mono.length == 0 || sampleRate < 8000
                || sampleRate > 192000 || mono.length > sampleRate * 5) return false;
        return NativeAudioOutput.loadSample(key.hashCode(), mono, sampleRate);
    }

    boolean playSample(String key, float volume, float rate, float pan) {
        return key != null && NativeAudioOutput.playSample(key.hashCode(), clamp(volume, 0f, 1.5f),
                clamp(rate, .25f, 4f), clamp(pan, -1f, 1f));
    }

    void noteOn(int voiceId, int note, float velocity, String layersJson, float brightness) {
        int[] timbres = new int[4];
        float[] volumes = new float[4];
        try {
            JSONArray layers = new JSONArray(layersJson == null ? "[]" : layersJson);
            for (int i = 0; i < Math.min(4, layers.length()); i++) {
                JSONObject layer = layers.optJSONObject(i);
                if (layer == null) continue;
                timbres[i] = timbreId(layer.optString("t", "Piano"));
                volumes[i] = clamp((float) layer.optDouble("v", i == 0 ? 1f : 0f), 0f, 1.5f);
            }
        } catch (Exception error) { Log.w(TAG, "Invalid layer description", error); }
        float vel = clamp(velocity, 0f, 1f);
        float bright = clamp(brightness * (.58f + .42f * (float) Math.sqrt(vel)), 0f, 1f);
        for (int layer = 0; layer < 4; layer++) {
            if (volumes[layer] <= .001f) continue;
            float attack = timbres[layer] == 3
                    ? Math.max(.08f, .32f - .20f * (float) Math.sqrt(vel))
                    : .0025f + (1f - vel) * .0085f;
            NativeAudioOutput.voice(voiceId, note, vel, timbres[layer], layer, bright,
                    attack, volumes[layer], 0f);
        }
    }

    void noteOff(int voiceId, float releaseSeconds) {
        NativeAudioOutput.voiceOff(voiceId, clamp(releaseSeconds, .025f, 3f));
    }

    void setMidiPerformanceConfig(String json) {
        try {
            JSONObject root = new JSONObject(json == null ? "{}" : json);
            int[] timbres = new int[4];
            float[] volumes = new float[4];
            JSONArray layers = root.optJSONArray("layers");
            for (int i = 0; i < 4; i++) {
                JSONObject layer = layers == null ? null : layers.optJSONObject(i);
                timbres[i] = timbreId(layer == null ? "Piano" : layer.optString("t", "Piano"));
                volumes[i] = clamp((float) (layer == null ? (i == 0 ? 1f : 0f)
                        : layer.optDouble("v", i == 0 ? 1f : 0f)), 0f, 1.5f);
            }
            int[] padNotes = new int[MAX_PADS], padSounds = new int[MAX_PADS];
            float[] padVolumes = new float[MAX_PADS], padPitches = new float[MAX_PADS];
            float[] padPans = new float[MAX_PADS], padLow = new float[MAX_PADS], padHigh = new float[MAX_PADS];
            java.util.Arrays.fill(padNotes, -1);
            int padCount = 0;
            JSONArray pads = root.optJSONArray("pads");
            if (pads != null) for (int i = 0; i < Math.min(MAX_PADS, pads.length()); i++) {
                JSONObject pad = pads.optJSONObject(i);
                if (pad == null) continue;
                int note = pad.optInt("note", -1);
                if (note < 0 || note > 127) continue;
                padNotes[padCount] = note;
                padSounds[padCount] = Math.max(0, Math.min(7, pad.optInt("sound", 0)));
                padVolumes[padCount] = clamp((float) pad.optDouble("volume", 1f), 0f, 1.5f);
                padPitches[padCount] = clamp((float) pad.optDouble("pitch", 1f), .25f, 4f);
                padPans[padCount] = clamp((float) pad.optDouble("pan", 0f), -1f, 1f);
                padLow[padCount] = clamp((float) pad.optDouble("low", 0f), -12f, 12f);
                padHigh[padCount] = clamp((float) pad.optDouble("high", 0f), -12f, 12f);
                padCount++;
            }
            float brightness = clamp((float) root.optDouble("brightness", 1f), 0f, 1f);
            float curve = clamp((float) root.optDouble("curve", 1f), .4f, 2.5f);
            int transpose = Math.max(-24, Math.min(24, root.optInt("transpose", 0)));
            int octave = Math.max(-3, Math.min(3, root.optInt("octave", 0)));
            int split = Math.max(24, Math.min(96, root.optInt("splitNote", 48)));
            boolean channel10 = root.optBoolean("channel10", false);
            NativeAudioOutput.setPerformanceConfig(timbres, volumes, brightness, curve, transpose,
                    octave, split, root.optBoolean("split", true), channel10,
                    root.optBoolean("fixedPads", false), padNotes, padSounds, padVolumes,
                    padPitches, padPans, padLow, padHigh, padCount);
            midiPerformanceConfig = new MidiPerformanceConfig(padNotes, padCount, channel10);
        } catch (Exception error) {
            midiPerformanceConfig = null;
            report("Configuração MIDI inválida: " + error.getMessage());
        }
    }

    boolean hasMidiPerformanceConfig() { return midiPerformanceConfig != null; }

    int midiNoteOn(int deviceId, int channel, int note, int velocity) {
        MidiPerformanceConfig config = midiPerformanceConfig;
        if (!running || config == null) return -2;
        int safeNote = Math.max(0, Math.min(127, note));
        int padIndex = -1;
        for (int i = 0; i < config.padCount; i++) {
            if (config.padNotes[i] == safeNote && (!config.channel10 || channel == 9)) { padIndex = i; break; }
        }
        return NativeAudioOutput.midiNoteOn(deviceId, channel, safeNote,
                Math.max(0, Math.min(127, velocity)), padIndex) ? padIndex : -2;
    }
    void midiNoteOff(int device, int channel, int note) { NativeAudioOutput.midiNoteOff(device, channel, note, 0); }
    void midiSustain(int device, int channel, boolean enabled) { midiControlChange(device, channel, 64, enabled ? 127 : 0); }
    void midiPitchBend(int device, int channel, float normalized) { NativeAudioOutput.midiPitch(device, channel, clamp(normalized, -1f, 1f)); }
    void midiChannelAftertouch(int device, int channel, float pressure) { NativeAudioOutput.midiPressure(device, channel, clamp(pressure, 0f, 1f)); }
    void midiPolyAftertouch(int device, int channel, int note, float pressure) { NativeAudioOutput.midiPolyPressure(device, channel, note, clamp(pressure, 0f, 1f)); }
    void midiControlChange(int device, int channel, int controller, int value) { NativeAudioOutput.midiCc(device, channel, controller, value); }
    void releaseMidiDevice(int device) { NativeAudioOutput.releaseDevice(device); }

    void playVoice(int id, float hz, int timbre, float peak, float attack, float pan) {
        int note = Math.max(0, Math.min(127,
                Math.round(69f + 12f * (float) (Math.log(Math.max(20f, hz) / 440f) / Math.log(2.0)))));
        NativeAudioOutput.voice(id, note, clamp(peak / .24f, 0f, 1f), timbre, -1,
                .65f, clamp(attack, .001f, 2f), 1f, clamp(pan, -1f, 1f));
    }
    void playPad(int sound, float pitch, float velocity, float volume, float pan, float low, float high, int delayMs) {
        NativeAudioOutput.pad(sound, pitch, velocity, volume, pan, low, high, delayMs);
    }
    void playTone(float fromHz, float toHz, float duration, float amplitude, int waveform, int delayMs) {
        NativeAudioOutput.tone(fromHz, toHz, duration, amplitude, waveform, delayMs);
    }
    void playNoise(float hz, float duration, float amplitude, int filter, int delayMs) {
        NativeAudioOutput.noise(hz, duration, amplitude, filter, delayMs);
    }
    void pitchBend(float semitones) { NativeAudioOutput.midiPitch(-1, 0, clamp(semitones / 2f, -1f, 1f)); }
    void aftertouch(float pressure) { NativeAudioOutput.midiPressure(-1, 0, clamp(pressure, 0f, 1f)); }
    void polyAftertouch(int note, float pressure) { NativeAudioOutput.midiPolyPressure(-1, 0, note, clamp(pressure, 0f, 1f)); }
    void modulation(float value) { NativeAudioOutput.midiCc(-1, 0, 1, Math.round(clamp(value, 0f, 1f) * 127f)); }

    void setMix(String json) {
        try {
            JSONObject j = new JSONObject(json == null ? "{}" : json);
            float master = value(j, "master", .8f, 0f, 1.5f);
            float drums = value(j, "drums", .9f, 0f, 1.5f);
            float keys = value(j, "pad", (float) j.optDouble("keys", .5), 0f, 1.5f);
            float delay = value(j, "delay", .15f, 0f, 1f);
            float reverb = value(j, "reverb", .25f, 0f, 1f);
            float ambience = value(j, "ambiencia", .2f, 0f, 1f);
            float chorus = value(j, "chorus", 0f, 0f, .5f);
            float feedback = value(j, "feedback", .35f, 0f, .85f);
            float delaySeconds = value(j, "delaySeconds", .45f, .05f, 1.8f);
            float reverbSize = value(j, "reverbSize", 2f, 1f, 4f);
            float low = value(j, "low", 0f, -12f, 12f);
            float mid = value(j, "mid", 0f, -12f, 12f);
            float high = value(j, "high", 0f, -12f, 12f);
            float[] faders = jsonFloats(j.optJSONArray("faders"), 4, 1f);
            float[] sends = jsonFloats(j.optJSONArray("layerReverb"), 4, .2f);
            String solo = j.optString("solo", "");
            int soloBus = "drums".equals(solo) ? 1 : ("pad".equals(solo) ? 2 : 0);
            NativeAudioOutput.setMix(master, drums, keys, delay, reverb, ambience, chorus, feedback,
                    delaySeconds, reverbSize, low, mid, high, j.optBoolean("muteDrums", false),
                    j.optBoolean("mutePad", false), j.optBoolean("mono", false), soloBus, faders, sends);
        } catch (Exception error) { Log.w(TAG, "Invalid mixer settings", error); }
    }
    void setLayerVolume(int layer, float value) { NativeAudioOutput.setLayerVolume(layer, clamp(value, 0f, 1.5f)); }
    void stopAll() { NativeAudioOutput.stopAll(); }
    void beep() { playTone(880f, 660f, .18f, .28f, 0, 0); }
    boolean startRecording() { return running && NativeAudioOutput.startRecording(); }
    byte[] stopRecordingWav() { return NativeAudioOutput.stopRecordingWav(); }
    float meterPeak() { return NativeAudioOutput.meterPeak(); }
    String diagnostics() { return NativeAudioOutput.stats(); }

    private static float value(JSONObject obj, String key, float fallback, float min, float max) {
        return clamp((float) obj.optDouble(key, fallback), min, max);
    }
    private static float[] jsonFloats(JSONArray array, int size, float fallback) {
        float[] values = new float[size];
        for (int i = 0; i < size; i++) values[i] = array == null ? fallback : clamp((float) array.optDouble(i, fallback), 0f, 1.5f);
        return values;
    }
    private static int timbreId(String name) {
        switch (name == null ? "" : name) {
            case "Piano elétrico": return 1;
            case "Órgão": return 2;
            case "Strings": return 3;
            case "Synth lead": return 4;
            case "Baixo": return 5;
            case "Sinos": return 6;
            default: return 0;
        }
    }
    private static float clamp(float value, float min, float max) { return Math.max(min, Math.min(max, value)); }
    private void report(String message) { if (listener != null) listener.onAudioError(message); }

    private void stopTrack() {
        running = false;
        watchdogRunning = false;
        NativeAudioOutput.stopMirror();
        NativeAudioOutput.stopAll();
        NativeAudioOutput.stop();
        oboeActive = false;
        Thread watchdog = watchdogThread;
        watchdogThread = null;
        if (watchdog != null && watchdog != Thread.currentThread()) {
            watchdog.interrupt();
            try { watchdog.join(300L); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
        }
        Thread renderer = renderThread;
        renderThread = null;
        AudioTrack old = track;
        track = null;
        if (old != null) {
            try { if (old.getPlayState() == AudioTrack.PLAYSTATE_PLAYING) old.pause(); } catch (Throwable ignored) {}
            try { old.flush(); old.stop(); } catch (Throwable ignored) {}
        }
        if (renderer != null && renderer != Thread.currentThread()) {
            try { renderer.join(800L); } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
        }
        if (old != null) try { old.release(); } catch (Throwable ignored) {}
    }

    @Override public void close() { synchronized (this) { stopTrack(); } }

    private static final class MidiPerformanceConfig {
        final int[] padNotes;
        final int padCount;
        final boolean channel10;
        MidiPerformanceConfig(int[] notes, int count, boolean channel10) {
            padNotes = notes.clone();
            padCount = count;
            this.channel10 = channel10;
        }
    }
}

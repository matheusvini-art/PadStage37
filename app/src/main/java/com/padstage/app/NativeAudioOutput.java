package com.padstage.app;

import android.util.Log;

/** Thin Android bridge. All synthesis, DSP, recording and sample playback live in C++. */
final class NativeAudioOutput {
    private static final String TAG = "PadStageNativeAudio";
    private static final boolean LOADED;
    static {
        boolean ok;
        try { System.loadLibrary("padstage_audio"); ok = true; }
        catch (UnsatisfiedLinkError error) { ok = false; Log.e(TAG, "Could not load native audio engine.", error); }
        LOADED = ok;
    }
    private NativeAudioOutput() {}
    static boolean available() { return LOADED; }
    static boolean start(int deviceId) { return LOADED && safe(() -> nativeStart(deviceId)); }
    static void stop() { if (LOADED) nativeStop(); }
    static boolean isRunning() { return LOADED && safe(NativeAudioOutput::nativeIsRunning); }
    static boolean startMirror(int deviceId) { return LOADED && deviceId >= 0 && safe(() -> nativeStartMirror(deviceId)); }
    static void stopMirror() { if (LOADED) nativeStopMirror(); }
    static boolean mirrorIsRunning() { return LOADED && safe(NativeAudioOutput::nativeMirrorIsRunning); }
    static boolean renderShort(short[] pcm) { return LOADED && pcm != null && safe(() -> nativeRenderShort(pcm)); }

    static boolean loadSfz(String absolutePath) {
        return LOADED && absolutePath != null && safe(() -> nativeLoadSfz(absolutePath));
    }
    static boolean loadSf2(String absolutePath, int bank, int preset) {
        return LOADED && absolutePath != null && safe(() -> nativeLoadSf2(absolutePath, bank, preset));
    }

    static boolean midiNoteOn(int device, int channel, int note, int velocity, int padIndex) {
        return LOADED && safe(() -> nativeMidiNoteOn(device, channel, note, velocity, padIndex));
    }
    static boolean midiNoteOff(int device, int channel, int note, int velocity) {
        return LOADED && safe(() -> nativeMidiNoteOff(device, channel, note, velocity));
    }
    static boolean midiCc(int device, int channel, int controller, int value) {
        return LOADED && safe(() -> nativeMidiCc(device, channel, controller, value));
    }
    static boolean midiPitch(int device, int channel, float value) {
        return LOADED && safe(() -> nativeMidiPitch(device, channel, value));
    }
    static boolean midiPressure(int device, int channel, float value) {
        return LOADED && safe(() -> nativeMidiPressure(device, channel, value));
    }
    static boolean midiPolyPressure(int device, int channel, int note, float value) {
        return LOADED && safe(() -> nativeMidiPolyPressure(device, channel, note, value));
    }
    static void releaseDevice(int device) { if (LOADED) nativeReleaseDevice(device); }

    static boolean voice(int id, int note, float velocity, int timbre, int layer,
                         float brightness, float attack, float gain, float pan) {
        return LOADED && safe(() -> nativeVoice(id, note, velocity, timbre, layer, brightness, attack, gain, pan));
    }
    static void voiceOff(int id, float release) { if (LOADED) nativeVoiceOff(id, release); }
    static void pad(int sound, float pitch, float velocity, float volume, float pan,
                    float low, float high, int delayMs) {
        if (LOADED) nativePad(sound, pitch, velocity, volume, pan, low, high, delayMs);
    }
    static void tone(float fromHz, float toHz, float duration, float amplitude, int waveform, int delayMs) {
        if (LOADED) nativeTone(fromHz, toHz, duration, amplitude, waveform, delayMs);
    }
    static void noise(float centerHz, float duration, float amplitude, int filter, int delayMs) {
        if (LOADED) nativeNoise(centerHz, duration, amplitude, filter, delayMs);
    }

    static void setPerformanceConfig(int[] timbres, float[] volumes, float brightness, float curve,
                                     int transpose, int octave, int splitNote, boolean split,
                                     boolean channel10, boolean fixedPads, int[] padNotes,
                                     int[] padSounds, float[] padVolumes, float[] padPitches,
                                     float[] padPans, float[] padLow, float[] padHigh, int padCount) {
        if (LOADED) nativeSetPerformanceConfig(timbres, volumes, brightness, curve, transpose, octave,
                splitNote, split, channel10, fixedPads, padNotes, padSounds, padVolumes, padPitches,
                padPans, padLow, padHigh, padCount);
    }
    static void setMix(float master, float drums, float keys, float delay, float reverb,
                       float ambience, float chorus, float feedback, float delaySeconds, float reverbSize,
                       float low, float mid, float high, boolean muteDrums, boolean muteKeys,
                       boolean mono, int solo, float[] faders, float[] layerReverb) {
        if (LOADED) nativeSetMix(master, drums, keys, delay, reverb, ambience, chorus, feedback,
                delaySeconds, reverbSize, low, mid, high, muteDrums, muteKeys, mono, solo, faders, layerReverb);
    }
    static void setLayerVolume(int layer, float value) { if (LOADED) nativeSetLayerVolume(layer, value); }
    static void setFocusGain(float gain) { if (LOADED) nativeSetFocusGain(gain); }
    static void stopAll() { if (LOADED) nativeStopAll(); }

    static boolean loadInstrumentSample(String timbre, int root, int low, int high, int minVelocity,
                                        int maxVelocity, float gain, int loopStart, int loopEnd,
                                        float[] mono, int sampleRate) {
        return LOADED && mono != null && safe(() -> nativeLoadInstrumentSample(timbre, root, low, high,
                minVelocity, maxVelocity, gain, loopStart, loopEnd, mono, sampleRate));
    }
    static boolean loadSample(int keyHash, float[] mono, int sampleRate) {
        return LOADED && mono != null && safe(() -> nativeLoadSample(keyHash, mono, sampleRate));
    }
    static boolean playSample(int keyHash, float volume, float rate, float pan) {
        return LOADED && safe(() -> nativePlaySample(keyHash, volume, rate, pan));
    }
    static boolean startRecording() { return LOADED && safe(NativeAudioOutput::nativeStartRecording); }
    static byte[] stopRecordingWav() { return LOADED ? nativeStopRecordingWav() : null; }
    static float meterPeak() { return LOADED ? nativeMeterPeak() : 0f; }
    static String stats() { if (!LOADED) return "{}"; String s=nativeStats(); return s == null ? "{}" : s; }
    static int routedDeviceId() { return LOADED ? nativeRoutedDeviceId() : -1; }
    static int mirrorDeviceId() { return LOADED ? nativeMirrorDeviceId() : -1; }
    static int xRunCount() { return LOADED ? nativeXRunCount(false) : -1; }
    static int mirrorXRunCount() { return LOADED ? nativeXRunCount(true) : -1; }
    static int bufferFrames() { return LOADED ? nativeBufferFrames(false) : 0; }
    static int mirrorBufferFrames() { return LOADED ? nativeBufferFrames(true) : 0; }
    static int bufferCapacityFrames() { return LOADED ? nativeBufferCapacityFrames(false) : 0; }
    static int burstFrames() { return LOADED ? nativeBurstFrames(false) : 0; }

    private interface BoolCall { boolean invoke(); }
    private static boolean safe(BoolCall call) {
        try { return call.invoke(); }
        catch (LinkageError | RuntimeException error) { Log.e(TAG, "Native audio call failed.", error); return false; }
    }

    private static native boolean nativeStart(int deviceId);
    private static native void nativeStop();
    private static native boolean nativeIsRunning();
    private static native boolean nativeStartMirror(int deviceId);
    private static native void nativeStopMirror();
    private static native boolean nativeMirrorIsRunning();
    private static native boolean nativeRenderShort(short[] pcm);
    private static native boolean nativeLoadSfz(String path);
    private static native boolean nativeLoadSf2(String path, int bank, int preset);
    private static native boolean nativeMidiNoteOn(int device, int channel, int note, int velocity, int pad);
    private static native boolean nativeMidiNoteOff(int device, int channel, int note, int velocity);
    private static native boolean nativeMidiCc(int device, int channel, int cc, int value);
    private static native boolean nativeMidiPitch(int device, int channel, float value);
    private static native boolean nativeMidiPressure(int device, int channel, float value);
    private static native boolean nativeMidiPolyPressure(int device, int channel, int note, float value);
    private static native void nativeReleaseDevice(int device);
    private static native boolean nativeVoice(int id, int note, float velocity, int timbre, int layer, float brightness, float attack, float gain, float pan);
    private static native void nativeVoiceOff(int id, float release);
    private static native void nativePad(int sound, float pitch, float velocity, float volume, float pan, float low, float high, int delayMs);
    private static native void nativeTone(float fromHz, float toHz, float duration, float amplitude, int wave, int delayMs);
    private static native void nativeNoise(float centerHz, float duration, float amplitude, int filter, int delayMs);
    private static native void nativeSetPerformanceConfig(int[] timbres, float[] volumes, float brightness, float curve,
            int transpose, int octave, int splitNote, boolean split, boolean channel10, boolean fixedPads,
            int[] padNotes, int[] padSounds, float[] padVolumes, float[] padPitches, float[] padPans,
            float[] padLow, float[] padHigh, int padCount);
    private static native void nativeSetMix(float master, float drums, float keys, float delay, float reverb,
            float ambience, float chorus, float feedback, float delaySeconds, float reverbSize,
            float low, float mid, float high, boolean muteDrums, boolean muteKeys, boolean mono,
            int solo, float[] faders, float[] layerReverb);
    private static native void nativeSetLayerVolume(int layer, float value);
    private static native void nativeSetFocusGain(float gain);
    private static native void nativeStopAll();
    private static native boolean nativeLoadInstrumentSample(String timbre, int root, int low, int high,
            int minVelocity, int maxVelocity, float gain, int loopStart, int loopEnd, float[] samples, int sampleRate);
    private static native boolean nativeLoadSample(int keyHash, float[] samples, int sampleRate);
    private static native boolean nativePlaySample(int keyHash, float volume, float rate, float pan);
    private static native boolean nativeStartRecording();
    private static native byte[] nativeStopRecordingWav();
    private static native float nativeMeterPeak();
    private static native String nativeStats();
    private static native int nativeRoutedDeviceId();
    private static native int nativeMirrorDeviceId();
    private static native int nativeXRunCount(boolean mirror);
    private static native int nativeBufferFrames(boolean mirror);
    private static native int nativeBufferCapacityFrames(boolean mirror);
    private static native int nativeBurstFrames(boolean mirror);
}

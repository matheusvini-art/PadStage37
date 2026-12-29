package com.padstage.app;

import android.util.Log;

/** JNI bridge to the Oboe float-output callback. AudioTrack remains the fallback. */
final class NativeAudioOutput {
    private static final String TAG = "PadStageOboe";
    private static final boolean LOADED;
    static {
        boolean loaded;
        try { System.loadLibrary("padstage_audio"); loaded = true; }
        catch (UnsatisfiedLinkError error) {
            loaded = false;
            Log.w(TAG, "Biblioteca Oboe indisponível; AudioTrack será usado.", error);
        }
        LOADED = loaded;
    }
    private NativeAudioOutput() {}
    static boolean start(int deviceId) {
        if (!LOADED) return false;
        try { return nativeStart(deviceId); }
        catch (LinkageError | RuntimeException error) {
            Log.w(TAG, "Não foi possível abrir a saída Oboe.", error); return false;
        }
    }
    static void stop() {
        if (!LOADED) return;
        try { nativeStop(); }
        catch (LinkageError | RuntimeException error) { Log.w(TAG, "Falha ao fechar Oboe.", error); }
    }
    static boolean isRunning() { return LOADED && safeBoolean(NativeAudioOutput::nativeIsRunning); }
    static boolean write(float[] samples) {
        if (!LOADED || samples == null) return false;
        try { return nativeWrite(samples); }
        catch (LinkageError | RuntimeException error) { return false; }
    }
    static int queuedFrames() { return safeInt(NativeAudioOutput::nativeQueuedFrames, 0); }
    static int targetQueueFrames() { return safeInt(NativeAudioOutput::nativeTargetQueueFrames, 384); }
    static int xRunCount() { return safeInt(NativeAudioOutput::nativeXRunCount, -1); }
    static int callbackUnderruns() { return safeInt(NativeAudioOutput::nativeCallbackUnderruns, -1); }
    static int bufferFrames() { return safeInt(NativeAudioOutput::nativeBufferFrames, 0); }
    static int bufferCapacityFrames() { return safeInt(NativeAudioOutput::nativeBufferCapacityFrames, 0); }
    static int burstFrames() { return safeInt(NativeAudioOutput::nativeBurstFrames, 0); }
    static int routedDeviceId() { return safeInt(NativeAudioOutput::nativeRoutedDeviceId, -1); }
    private interface BooleanCall { boolean call(); }
    private interface IntCall { int call(); }
    private static boolean safeBoolean(BooleanCall call) {
        try { return call.call(); } catch (LinkageError | RuntimeException error) { return false; }
    }
    private static int safeInt(IntCall call, int fallback) {
        try { return call.call(); } catch (LinkageError | RuntimeException error) { return fallback; }
    }
    private static native boolean nativeStart(int deviceId);
    private static native void nativeStop();
    private static native boolean nativeIsRunning();
    private static native boolean nativeWrite(float[] samples);
    private static native int nativeQueuedFrames();
    private static native int nativeTargetQueueFrames();
    private static native int nativeXRunCount();
    private static native int nativeCallbackUnderruns();
    private static native int nativeBufferFrames();
    private static native int nativeBufferCapacityFrames();
    private static native int nativeBurstFrames();
    private static native int nativeRoutedDeviceId();
}

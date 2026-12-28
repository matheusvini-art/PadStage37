package com.padstage.app;

public final class StereoBlockLimiterContractTest {
    private static void near(float actual, float expected, float tolerance, String label) {
        if (Math.abs(actual - expected) > tolerance) {
            throw new AssertionError(label + ": expected " + expected + ", got " + actual);
        }
    }

    public static void main(String[] args) {
        StereoBlockLimiter limiter = new StereoBlockLimiter();
        float[] left = new float[192];
        float[] right = new float[192];
        short[] pcm = new short[384];

        // Below the threshold, the first block must preserve its samples.
        for (int i = 0; i < left.length; i++) {
            left[i] = .25f;
            right[i] = -.125f;
        }
        float peak = limiter.process(left, right, pcm, left.length);
        near(peak, .25f, .0001f, "unity block peak");
        near(limiter.inputPeak(), .25f, .0001f, "pre-limiter input peak");
        near(limiter.gainReductionDb(), 0f, .0001f, "no gain reduction");
        if (limiter.attenuatedSamples() != 0) throw new AssertionError("Quiet block must not be attenuated.");
        if (limiter.clippedSamples() != 0) throw new AssertionError("Quiet block must not clip.");
        if (limiter.sanitizedSamples() != 0) throw new AssertionError("Finite samples must not be sanitized.");
        if (limiter.limitedBlocks() != 0) throw new AssertionError("Quiet block must not activate the limiter.");
        near(pcm[0] / 32767f, .25f, .0001f, "left PCM sample");
        near(pcm[1] / 32767f, -.125f, .0001f, "right PCM sample");

        // A hot block must be attenuated with one linked gain, preserving the
        // inter-channel ratio and never exceeding the configured peak target.
        for (int i = 0; i < left.length; i++) {
            left[i] = 2f;
            right[i] = 1f;
        }
        peak = limiter.process(left, right, pcm, left.length);
        near(peak, .88f, .001f, "limited stereo peak");
        near(limiter.currentGain(), .44f, .0001f, "linked limiter gain");
        near(limiter.inputPeak(), 2f, .0001f, "hot pre-limiter peak");
        if (limiter.gainReductionDb() > -7f || limiter.gainReductionDb() < -8f) {
            throw new AssertionError("Limiter reduction must report approximately -7.13 dB.");
        }
        if (limiter.attenuatedSamples() != 384) throw new AssertionError("All non-zero stereo samples should be reported as attenuated.");
        if (limiter.clippedSamples() != 0) throw new AssertionError("A properly limited block must not hit the PCM ceiling.");
        if (limiter.sanitizedSamples() != 0) throw new AssertionError("Hot finite samples must not be sanitized.");
        if (limiter.limitedBlocks() != 1) throw new AssertionError("The hot block must increment the limiter activity counter.");
        near(pcm[0] / (float) pcm[1], 2f, .001f, "stereo gain linking");

        // Invalid DSP values are sanitized and counted instead of corrupting PCM.
        for (int i = 0; i < left.length; i++) {
            left[i] = Float.NaN;
            right[i] = Float.POSITIVE_INFINITY;
        }
        peak = limiter.process(left, right, pcm, left.length);
        near(peak, 0f, .0001f, "non-finite sample sanitization");
        near(limiter.inputPeak(), 0f, .0001f, "sanitized input peak");
        if (limiter.sanitizedSamples() != 384) throw new AssertionError("Both invalid channels must be counted.");
        if (limiter.clippedSamples() != 0) throw new AssertionError("Sanitized samples must not clip.");
        if (pcm[0] != 0 || pcm[1] != 0) throw new AssertionError("Invalid DSP values must produce silence.");

        // The release recovers smoothly and monotonically after a hot block.
        float previous = limiter.currentGain();
        for (int block = 0; block < 8; block++) {
            for (int i = 0; i < left.length; i++) { left[i] = .1f; right[i] = -.1f; }
            limiter.process(left, right, pcm, left.length);
            float current = limiter.currentGain();
            if (current < previous) throw new AssertionError("Limiter release must not reduce gain after a quiet block.");
            previous = current;
        }
        if (limiter.currentGain() <= .44f) throw new AssertionError("Limiter release did not recover.");

        // Invalid buffer contracts fail explicitly rather than corrupting memory.
        boolean rejected = false;
        try { limiter.process(left, right, new short[1], left.length); }
        catch (IllegalArgumentException expected) { rejected = true; }
        if (!rejected) throw new AssertionError("Invalid PCM output capacity must be rejected.");

        System.out.println("Stereo block limiter tests passed: linked peak, gain reduction, attenuation/clipping counters, non-finite sanitization and release.");
    }
}

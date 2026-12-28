package com.padstage.app;

import java.nio.charset.StandardCharsets;

public final class AudioEngineSupportContractTest {
    private static void check(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }

    private static int readInt(byte[] bytes, int offset) {
        return (bytes[offset] & 255)
                | ((bytes[offset + 1] & 255) << 8)
                | ((bytes[offset + 2] & 255) << 16)
                | ((bytes[offset + 3] & 255) << 24);
    }

    private static int readUnsignedShort(byte[] bytes, int offset) {
        return (bytes[offset] & 255) | ((bytes[offset + 1] & 255) << 8);
    }

    public static void main(String[] args) {
        AudioEngineSupport.BoundedCommandQueue queue =
                new AudioEngineSupport.BoundedCommandQueue(2);
        StringBuilder order = new StringBuilder();
        check(queue.offer(() -> order.append('A'), false), "first command should enqueue");
        check(queue.offer(() -> order.append('B'), false), "second command should enqueue");
        check(!queue.offer(() -> order.append('C'), true), "queue must reject beyond capacity");
        check(queue.size() == 2, "queue size must stay bounded");
        check(queue.capacity() == 2, "capacity must be stable");
        check(queue.droppedCount() == 1, "overflow must be counted");
        check(queue.consumeEmergencyRelease(), "lost safety command must request panic release");
        check(!queue.consumeEmergencyRelease(), "panic signal must be consumed once");
        Runnable first = queue.poll();
        Runnable second = queue.poll();
        check(first != null && second != null, "queued commands must remain available");
        first.run();
        second.run();
        check("AB".contentEquals(order), "commands must retain FIFO order");
        check(queue.size() == 0, "poll must release queue capacity");

        check(queue.offer(() -> order.append('D'), false), "queue should recover after drain");
        queue.clear();
        check(queue.size() == 0, "clear must reclaim all reservations");

        AudioEngineSupport.RecordingBuffer recording =
                new AudioEngineSupport.RecordingBuffer(5, 2, 48000);
        check(recording.append(new short[]{100, -100, 200, -200}), "first chunk should remain active");
        check(recording.append(new short[]{300, -300, 400, -400}), "second chunk should remain active");
        check(!recording.append(new short[]{500, -500, 600, -600}), "recording must stop at its duration cap");
        check(recording.framesWritten() == 5, "only the configured frame count may be published");

        byte[] wav = recording.toWav();
        check(wav != null && wav.length == 44 + 5 * 4, "WAV size must match stereo PCM16 payload");
        check("RIFF".equals(new String(wav, 0, 4, StandardCharsets.US_ASCII)), "RIFF header missing");
        check("WAVE".equals(new String(wav, 8, 4, StandardCharsets.US_ASCII)), "WAVE header missing");
        check("data".equals(new String(wav, 36, 4, StandardCharsets.US_ASCII)), "data header missing");
        check(readInt(wav, 24) == 48000, "sample rate must be 48 kHz");
        check(readInt(wav, 40) == 20, "data chunk size must be exact");
        check(readUnsignedShort(wav, 44) == 100, "first left sample changed");
        check(readUnsignedShort(wav, 46) == (((short) -100) & 65535), "first right sample changed");
        check(readUnsignedShort(wav, 60) == 500, "trailing partial chunk sample missing");

        System.out.println("Audio engine support tests passed: bounded FIFO queue, overflow release, chunked lock-free recording and WAV encoding.");
    }
}

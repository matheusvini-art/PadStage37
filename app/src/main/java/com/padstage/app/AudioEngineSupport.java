package com.padstage.app;

import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Bounded, non-waiting primitives used by the realtime audio renderer.
 * Producers never wait for the render thread and storage growth is capped.
 */
final class AudioEngineSupport {
    private AudioEngineSupport() {}

    static final class BoundedCommandQueue {
        private final int capacity;
        private final ConcurrentLinkedQueue<Runnable> queue = new ConcurrentLinkedQueue<>();
        private final AtomicInteger reserved = new AtomicInteger();
        private final AtomicLong dropped = new AtomicLong();
        private final AtomicBoolean emergencyRelease = new AtomicBoolean();

        BoundedCommandQueue(int capacity) {
            if (capacity < 1) throw new IllegalArgumentException("capacity must be positive");
            this.capacity = capacity;
        }

        boolean offer(Runnable command, boolean releaseVoicesOnOverflow) {
            if (command == null) return false;
            for (;;) {
                int current = reserved.get();
                if (current >= capacity) {
                    dropped.incrementAndGet();
                    if (releaseVoicesOnOverflow) emergencyRelease.set(true);
                    return false;
                }
                if (reserved.compareAndSet(current, current + 1)) break;
            }
            // ConcurrentLinkedQueue.offer is non-blocking. The reserved counter
            // is acquired first so concurrent producers cannot exceed capacity.
            queue.offer(command);
            return true;
        }

        Runnable poll() {
            Runnable command = queue.poll();
            if (command != null) reserved.decrementAndGet();
            return command;
        }

        boolean consumeEmergencyRelease() {
            return emergencyRelease.getAndSet(false);
        }

        void clear() {
            Runnable command;
            while ((command = poll()) != null) {
                // Drain without executing commands that were made stale by panic.
            }
        }

        int size() { return Math.max(0, reserved.get()); }
        int capacity() { return capacity; }
        long droppedCount() { return dropped.get(); }
    }

    /**
     * Lock-free single-writer stereo recorder. The render thread publishes
     * completed frames only after copying a whole block; the UI snapshots only
     * that published prefix and never takes a lock needed by the audio thread.
     */
    static final class RecordingBuffer {
        private static final int CHANNELS = 2;
        private final int maxFrames;
        private final int chunkFrames;
        private final int sampleRate;
        private final short[][] chunks;
        private volatile int publishedFrames;
        private int writeFrame;

        RecordingBuffer(int maxFrames, int chunkFrames, int sampleRate) {
            if (maxFrames < 1 || chunkFrames < 1 || sampleRate < 8000 || sampleRate > 192000) {
                throw new IllegalArgumentException("Invalid recording dimensions");
            }
            this.maxFrames = maxFrames;
            this.chunkFrames = chunkFrames;
            this.sampleRate = sampleRate;
            this.chunks = new short[(maxFrames + chunkFrames - 1) / chunkFrames][];
        }

        /**
         * Copies one interleaved PCM16 stereo block. Returns false once the
         * configured duration has been reached. Allocates at most one chunk
         * every chunkFrames, never one object per audio block.
         */
        boolean append(short[] interleaved) {
            if (interleaved == null || (interleaved.length & 1) != 0) {
                throw new IllegalArgumentException("Recording input must be stereo PCM16");
            }
            int requestedFrames = interleaved.length / CHANNELS;
            int frames = Math.min(requestedFrames, maxFrames - writeFrame);
            int copied = 0;
            while (copied < frames) {
                int chunkIndex = writeFrame / chunkFrames;
                int chunkOffsetFrames = writeFrame % chunkFrames;
                short[] chunk = chunks[chunkIndex];
                if (chunk == null) {
                    int remaining = maxFrames - chunkIndex * chunkFrames;
                    chunk = new short[Math.min(chunkFrames, remaining) * CHANNELS];
                    chunks[chunkIndex] = chunk;
                }
                int partFrames = Math.min(frames - copied, chunk.length / CHANNELS - chunkOffsetFrames);
                System.arraycopy(interleaved, copied * CHANNELS,
                        chunk, chunkOffsetFrames * CHANNELS, partFrames * CHANNELS);
                copied += partFrames;
                writeFrame += partFrames;
            }
            // Volatile publication occurs after all sample writes in the block.
            publishedFrames = writeFrame;
            return writeFrame < maxFrames;
        }

        int framesWritten() { return publishedFrames; }

        byte[] toWav() {
            int frames = publishedFrames;
            if (frames <= 0) return null;
            long dataSizeLong = (long) frames * CHANNELS * 2L;
            if (dataSizeLong > Integer.MAX_VALUE - 44L) {
                throw new IllegalStateException("Recording exceeds the WAV container limit");
            }
            int dataBytes = (int) dataSizeLong;
            byte[] wav = new byte[44 + dataBytes];
            ascii(wav, 0, "RIFF");
            putInt(wav, 4, 36 + dataBytes);
            ascii(wav, 8, "WAVE");
            ascii(wav, 12, "fmt ");
            putInt(wav, 16, 16);
            putShort(wav, 20, 1);
            putShort(wav, 22, CHANNELS);
            putInt(wav, 24, sampleRate);
            putInt(wav, 28, sampleRate * CHANNELS * 2);
            putShort(wav, 32, CHANNELS * 2);
            putShort(wav, 34, 16);
            ascii(wav, 36, "data");
            putInt(wav, 40, dataBytes);

            for (int frame = 0; frame < frames; frame++) {
                int chunkIndex = frame / chunkFrames;
                int inChunk = (frame % chunkFrames) * CHANNELS;
                short[] chunk = chunks[chunkIndex];
                if (chunk == null) throw new IllegalStateException("Published recording chunk is missing");
                int out = 44 + frame * CHANNELS * 2;
                putShort(wav, out, chunk[inChunk]);
                putShort(wav, out + 2, chunk[inChunk + 1]);
                if ((frame + 1) % chunkFrames == 0 || frame + 1 == frames) {
                    // Allow completed chunks to be reclaimed while the WAV is assembled.
                    chunks[chunkIndex] = null;
                }
            }
            return wav;
        }

        private static void ascii(byte[] target, int offset, String value) {
            for (int i = 0; i < value.length(); i++) target[offset + i] = (byte) value.charAt(i);
        }
        private static void putInt(byte[] target, int offset, int value) {
            target[offset] = (byte) value;
            target[offset + 1] = (byte) (value >>> 8);
            target[offset + 2] = (byte) (value >>> 16);
            target[offset + 3] = (byte) (value >>> 24);
        }
        private static void putShort(byte[] target, int offset, int value) {
            target[offset] = (byte) value;
            target[offset + 1] = (byte) (value >>> 8);
        }
    }
}

package com.padstage.app;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/** Contract tests for fragmented USB-MIDI streams and running status. */
public final class MidiStreamDecoderContractTest {
    private static void expect(List<int[]> actual, int[][] expected, String label) {
        if (actual.size() != expected.length) {
            throw new AssertionError(label + ": expected " + expected.length + " events, got " + actual.size());
        }
        for (int i = 0; i < expected.length; i++) {
            if (!Arrays.equals(actual.get(i), expected[i])) {
                throw new AssertionError(label + " event " + i + ": expected "
                        + Arrays.toString(expected[i]) + ", got " + Arrays.toString(actual.get(i)));
            }
        }
    }

    public static void main(String[] args) {
        List<int[]> events = new ArrayList<>();
        MidiStreamDecoder decoder = new MidiStreamDecoder();

        // A single Note On split across callbacks, followed by running-status
        // Note On and an explicit Note Off in the same callback.
        decoder.accept(new byte[]{(byte) 0x90, 60}, 0, 2, events::add);
        decoder.accept(new byte[]{100, 61, 110, (byte) 0x80, 60, 0}, 0, 6, events::add);
        expect(events, new int[][]{
                {0x90, 60, 100},
                {0x90, 61, 110},
                {0x80, 60, 0}
        }, "fragmented and running-status notes");

        // Realtime clock must not interrupt an in-progress channel message.
        events.clear();
        decoder = new MidiStreamDecoder();
        decoder.accept(new byte[]{(byte) 0x90, 64, (byte) 0xf8, 90}, 0, 4, events::add);
        expect(events, new int[][]{{0x90, 64, 90}}, "interleaved realtime byte");

        // Program Change and Channel Pressure contain only one data byte.
        events.clear();
        decoder = new MidiStreamDecoder();
        decoder.accept(new byte[]{(byte) 0xc2, 12, 13, (byte) 0xd1, 77}, 0, 5, events::add);
        expect(events, new int[][]{
                {0xc2, 12},
                {0xc2, 13},
                {0xd1, 77}
        }, "one-data-byte channel messages");

        // SysEx payload is discarded without consuming the next channel event.
        events.clear();
        decoder = new MidiStreamDecoder();
        decoder.accept(new byte[]{(byte) 0xf0, 1, 2, (byte) 0xf8, 3, (byte) 0xf7,
                (byte) 0x90, 67, 100}, 0, 9, events::add);
        expect(events, new int[][]{{0x90, 67, 100}}, "SysEx boundary");

        // System Common messages cancel channel running status.
        events.clear();
        decoder = new MidiStreamDecoder();
        decoder.accept(new byte[]{(byte) 0x90, 65, 100, (byte) 0xf1, 1, 66, 100}, 0, 7, events::add);
        expect(events, new int[][]{{0x90, 65, 100}}, "System Common running-status reset");

        // A channel status arriving before an incomplete System Common message
        // finishes must cancel that message, not be consumed as its data.
        events.clear();
        decoder = new MidiStreamDecoder();
        decoder.accept(new byte[]{(byte) 0xf2, 1, (byte) 0x91, 68, 96}, 0, 5, events::add);
        expect(events, new int[][]{{0x91, 68, 96}}, "channel status interrupts System Common");

        // A new status byte abandons an incomplete previous message.
        events.clear();
        decoder = new MidiStreamDecoder();
        decoder.accept(new byte[]{(byte) 0x90, 60}, 0, 2, events::add);
        decoder.accept(new byte[]{(byte) 0x80, 61, 0}, 0, 3, events::add);
        expect(events, new int[][]{{0x80, 61, 0}}, "status replacement");

        // Invalid input ranges must be ignored without throwing.
        decoder.accept(new byte[]{(byte) 0x90, 60, 100}, -1, 3, events::add);
        decoder.accept(new byte[]{(byte) 0x90, 60, 100}, 0, 4, events::add);

        System.out.println("MIDI stream decoder tests passed: fragmented messages, running status, realtime, SysEx and System Common.");
    }
}

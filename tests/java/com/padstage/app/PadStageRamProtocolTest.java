package com.padstage.app;

import java.util.Arrays;

/** Standalone host tests; compiled by CI with javac (no Android runtime required). */
public final class PadStageRamProtocolTest {
    private static void check(boolean value, String message) {
        if (!value) throw new AssertionError(message);
    }

    private static String hex(byte[] bytes) {
        StringBuilder out = new StringBuilder();
        for (byte value : bytes) out.append(String.format("%02x", value & 0xFF));
        return out.toString();
    }

    public static void main(String[] args) {
        byte[] vector = "123456789".getBytes(java.nio.charset.StandardCharsets.US_ASCII);
        check(PadStageRamProtocol.crc16(vector, 0) == 0x31C3, "CRC16-CCITT check vector");

        byte[] zeroBlock = new byte[PadStageRamProtocol.BLOCK_SIZE];
        PadStageRamProtocol.encryptBlock(zeroBlock);
        check(hex(Arrays.copyOf(zeroBlock, 16)).equals("2fa481cc4ec15deaeea2b6a6298ad4f7"),
                "MaskROM CrcDecode keystream for zero block");
        check(PadStageRamProtocol.crc16(zeroBlock, 0) == 0x8B01,
                "encrypted block CRC");

        byte[] image = new byte[513];
        image[0] = 0x55;
        byte[] padded = PadStageRamProtocol.padImage(image);
        check(padded.length == 1024 && padded[0] == 0x55 && padded[513] == 0,
                "image is zero-padded to 512-byte boundaries");
        PadStageRamProtocol.validateImage(new byte[512]);

        boolean rejectedShort = false;
        try { PadStageRamProtocol.validateImage(new byte[511]); }
        catch (IllegalArgumentException expected) { rejectedShort = true; }
        check(rejectedShort, "reject images shorter than one block");

        boolean rejectedLarge = false;
        try { PadStageRamProtocol.validateImage(new byte[
                (PadStageRamProtocol.RAM_END_EXCLUSIVE - PadStageRamProtocol.RAM_START) + 1]); }
        catch (IllegalArgumentException expected) { rejectedLarge = true; }
        check(rejectedLarge, "reject images exceeding safe SRAM");

        byte[] write = PadStageRamProtocol.writeMemoryCdb(
                PadStageRamProtocol.RAM_START, 512, 0x8B01);
        check(hex(write).equals("fb0601c02000020000018bffffffffff"),
                "WRITE_MEMORY CDB byte order and CRC placement");

        byte[] jump = PadStageRamProtocol.jumpToMemoryCdb(PadStageRamProtocol.RAM_START, 1);
        check(hex(jump).equals("fb0801c020000001ffffffffffffffff"),
                "JUMP_TO_MEMORY CDB");

        byte[] cbw = PadStageRamProtocol.commandBlockWrapper(0x12345678, 512, false, write);
        check(cbw.length == 31 && hex(Arrays.copyOf(cbw, 4)).equals("55534243"),
                "CBW signature and length");
        check(PadStageRamProtocol.getLe32(cbw, 4) == 0x12345678 &&
                PadStageRamProtocol.getLe32(cbw, 8) == 512 && cbw[12] == 0 && cbw[14] == 16,
                "CBW tag, data length, direction and CDB length");

        byte[] csw = new byte[] {'U','S','B','S',0x78,0x56,0x34,0x12,0,0,0,0,0};
        check(PadStageRamProtocol.validCommandStatusWrapper(csw, 0x12345678), "valid CSW");
        csw[12] = 1;
        check(!PadStageRamProtocol.validCommandStatusWrapper(csw, 0x12345678), "reject failed CSW");

        check(hex(PadStageRamProtocol.enterDfuSysex()).equals("f02224357df7"),
                "DFU entry SysEx");
        System.out.println("PadStageRamProtocol: all tests passed");
    }
}

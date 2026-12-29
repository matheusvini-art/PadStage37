package com.padstage.app;

import java.util.Arrays;

/** Pure implementation of the JieLi AC791N MaskROM UBOOT SCSI RAM protocol. */
final class PadStageRamProtocol {
    static final int RAM_START = 0x01C02000;
    static final int RAM_END_EXCLUSIVE = 0x01C7FD80;
    static final int BLOCK_SIZE = 512;
    static final int WRITE_MEMORY = 0xFB06;
    static final int JUMP_TO_MEMORY = 0xFB08;
    static final int RAM_ARGUMENT = 1;

    private static final byte[] CIPHER_MAGIC = new byte[] {
        (byte)0xC3, (byte)0xCF, (byte)0xC0, (byte)0xE8,
        (byte)0xCE, (byte)0xD2, (byte)0xB0, (byte)0xAE,
        (byte)0xC4, (byte)0xE3, (byte)0xA3, (byte)0xAC,
        (byte)0xD3, (byte)0xF1, (byte)0xC1, (byte)0xD6
    };

    private PadStageRamProtocol() {}

    static void validateImage(byte[] image) {
        if (image == null || image.length < BLOCK_SIZE) {
            throw new IllegalArgumentException("A imagem RAM precisa ter pelo menos 512 bytes.");
        }
        long padded = ((long) image.length + BLOCK_SIZE - 1L) / BLOCK_SIZE * BLOCK_SIZE;
        if (padded > (long) RAM_END_EXCLUSIVE - RAM_START) {
            throw new IllegalArgumentException("A imagem ultrapassa a área SRAM segura do SMK-37 Pro.");
        }
    }

    static byte[] padImage(byte[] image) {
        validateImage(image);
        int paddedLength = ((image.length + BLOCK_SIZE - 1) / BLOCK_SIZE) * BLOCK_SIZE;
        return Arrays.copyOf(image, paddedLength);
    }

    /** JieLi CRC16-CCITT, polynomial 0x1021, caller-supplied initial value. */
    static int crc16(byte[] data, int initial) {
        int crc = initial & 0xFFFF;
        for (byte value : data) {
            int index = ((crc >>> 8) ^ (value & 0xFF)) & 0xFF;
            crc = ((crc << 8) & 0xFFFF) ^ crcTable()[index];
        }
        return crc & 0xFFFF;
    }

    private static int[] crcTable() {
        return CrcHolder.TABLE;
    }

    private static final class CrcHolder {
        static final int[] TABLE = makeTable();
        private static int[] makeTable() {
            int[] table = new int[256];
            for (int i = 0; i < 256; i++) {
                int value = i << 8;
                for (int bit = 0; bit < 8; bit++) {
                    value = (value & 0x8000) != 0
                            ? ((value << 1) ^ 0x1021) & 0xFFFF
                            : (value << 1) & 0xFFFF;
                }
                table[i] = value;
            }
            return table;
        }
    }

    /** Applies the MaskROM CrcDecode stream cipher to one 512-byte block. */
    static void encryptBlock(byte[] block) {
        if (block == null || block.length != BLOCK_SIZE) {
            throw new IllegalArgumentException("A cifra MaskROM exige um bloco exato de 512 bytes.");
        }
        int crc = crc16(new byte[] {(byte)0xFF, (byte)0xFF}, 0xFFFF);
        for (int i = 0; i < block.length; i++) {
            crc = crc16(new byte[] {CIPHER_MAGIC[i % CIPHER_MAGIC.length]}, crc);
            block[i] = (byte) (block[i] ^ (crc & 0xFF));
        }
    }

    static byte[] writeMemoryCdb(int address, int length, int blockCrc) {
        if (address < RAM_START || length != BLOCK_SIZE ||
                (long) address + length > RAM_END_EXCLUSIVE) {
            throw new IllegalArgumentException("WRITE_MEMORY fora dos limites SRAM seguros.");
        }
        byte[] cdb = filled(16, (byte)0xFF);
        cdb[0] = (byte)0xFB;
        cdb[1] = 0x06;
        putBe32(cdb, 2, address);
        putBe16(cdb, 6, length);
        cdb[8] = 0;
        cdb[9] = (byte) (blockCrc & 0xFF);       // MaskROM expects CRC little-endian here.
        cdb[10] = (byte) ((blockCrc >>> 8) & 0xFF);
        return cdb;
    }

    static byte[] jumpToMemoryCdb(int address, int argument) {
        if (address < RAM_START || address >= RAM_END_EXCLUSIVE || argument < 0 || argument > 0xFFFF) {
            throw new IllegalArgumentException("JUMP_TO_MEMORY com endereço ou argumento inválido.");
        }
        byte[] cdb = filled(16, (byte)0xFF);
        cdb[0] = (byte)0xFB;
        cdb[1] = 0x08;
        putBe32(cdb, 2, address);
        putBe16(cdb, 6, argument);
        return cdb;
    }

    static byte[] inquiryCdb() {
        byte[] cdb = filled(16, (byte)0xFF);
        cdb[0] = 0x12;
        cdb[1] = 0;
        cdb[2] = 0;
        cdb[3] = 0;
        cdb[4] = 0x24;
        cdb[5] = 0;
        return cdb;
    }

    /** USB Mass Storage Bulk-Only Command Block Wrapper (31 bytes). */
    static byte[] commandBlockWrapper(int tag, int transferLength, boolean dataIn, byte[] cdb) {
        if (cdb == null || cdb.length == 0 || cdb.length > 16 || transferLength < 0) {
            throw new IllegalArgumentException("CBW inválido.");
        }
        byte[] cbw = new byte[31];
        cbw[0] = 'U'; cbw[1] = 'S'; cbw[2] = 'B'; cbw[3] = 'C';
        putLe32(cbw, 4, tag);
        putLe32(cbw, 8, transferLength);
        cbw[12] = (byte) (dataIn ? 0x80 : 0x00);
        cbw[13] = 0;
        cbw[14] = (byte) cdb.length;
        System.arraycopy(cdb, 0, cbw, 15, cdb.length);
        return cbw;
    }

    static boolean validCommandStatusWrapper(byte[] csw, int expectedTag) {
        return csw != null && csw.length == 13 &&
                csw[0] == 'U' && csw[1] == 'S' && csw[2] == 'B' && csw[3] == 'S' &&
                getLe32(csw, 4) == expectedTag &&
                getLe32(csw, 8) == 0 &&
                csw[12] == 0;
    }

    static int getLe32(byte[] bytes, int offset) {
        return (bytes[offset] & 0xFF) |
                ((bytes[offset + 1] & 0xFF) << 8) |
                ((bytes[offset + 2] & 0xFF) << 16) |
                ((bytes[offset + 3] & 0xFF) << 24);
    }

    private static byte[] filled(int size, byte value) {
        byte[] result = new byte[size];
        Arrays.fill(result, value);
        return result;
    }

    private static void putBe16(byte[] out, int offset, int value) {
        out[offset] = (byte) ((value >>> 8) & 0xFF);
        out[offset + 1] = (byte) (value & 0xFF);
    }

    private static void putBe32(byte[] out, int offset, int value) {
        out[offset] = (byte) ((value >>> 24) & 0xFF);
        out[offset + 1] = (byte) ((value >>> 16) & 0xFF);
        out[offset + 2] = (byte) ((value >>> 8) & 0xFF);
        out[offset + 3] = (byte) (value & 0xFF);
    }

    private static void putLe32(byte[] out, int offset, int value) {
        out[offset] = (byte) (value & 0xFF);
        out[offset + 1] = (byte) ((value >>> 8) & 0xFF);
        out[offset + 2] = (byte) ((value >>> 16) & 0xFF);
        out[offset + 3] = (byte) ((value >>> 24) & 0xFF);
    }

    static byte[] enterDfuSysex() {
        return new byte[] {(byte)0xF0, 0x22, 0x24, 0x35, 0x7D, (byte)0xF7};
    }
}

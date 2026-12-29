package com.padstage.app;

/**
 * Wire protocol used only by the temporary PadStage37 RAM application on SMK-37.
 *
 * SysEx uses the non-commercial 0x7D manufacturer ID and a boot-specific
 * 14-bit nonce, so ordinary factory MIDI traffic cannot activate the link.
 */
final class PadStageLinkProtocol {
  private static final int SYSEX_START = 0xF0;
  private static final int NON_COMMERCIAL_ID = 0x7D;
  private static final byte[] MAGIC = new byte[] { 'P', 'S', '3', '7' };
  private static final int VERSION = 1;
  private static final int COMMAND_READY = 1;
  private static final int COMMAND_HEARTBEAT = 2;
  private static final int SYSEX_END = 0xF7;
  private static final int MASK_14 = 0x3FFF;

  private PadStageLinkProtocol() {}

  static boolean isReady(byte[] frame) {
    if (frame == null || frame.length != 11) return false;
    if ((frame[0] & 0xFF) != SYSEX_START ||
        (frame[1] & 0xFF) != NON_COMMERCIAL_ID ||
        (frame[6] & 0xFF) != VERSION ||
        (frame[7] & 0xFF) != COMMAND_READY ||
        (frame[10] & 0xFF) != SYSEX_END) return false;

    for (int i = 2; i <= 5; i++) {
      if (frame[i] != MAGIC[i - 2]) return false;
    }
    for (int i = 1; i < frame.length - 1; i++) {
      if ((frame[i] & 0x80) != 0) return false;
    }
    return true;
  }

  static int readyNonce(byte[] frame) {
    if (!isReady(frame)) throw new IllegalArgumentException("Invalid PadStage RAM_READY frame");
    return (((frame[8] & 0x7F) << 7) | (frame[9] & 0x7F)) & MASK_14;
  }

  static byte[] heartbeat(int nonce, int sequence) {
    nonce &= MASK_14;
    sequence &= MASK_14;
    return new byte[] {
        (byte) SYSEX_START,
        (byte) NON_COMMERCIAL_ID,
        MAGIC[0], MAGIC[1], MAGIC[2], MAGIC[3],
        (byte) VERSION,
        (byte) COMMAND_HEARTBEAT,
        (byte) ((nonce >> 7) & 0x7F),
        (byte) (nonce & 0x7F),
        (byte) ((sequence >> 7) & 0x7F),
        (byte) (sequence & 0x7F),
        (byte) SYSEX_END
    };
  }
}

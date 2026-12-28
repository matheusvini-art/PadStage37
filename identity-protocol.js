/* Read-only M-VAVE identity SysEx decoder shared by PadStage UI and tests. */
(function (root) {
  "use strict";

  function unpack7Bit(bytes) {
    const output = [];
    let accumulator = 0;
    let bitCount = 0;

    for (const value of bytes) {
      const byte = Number(value);
      if (!Number.isInteger(byte) || byte < 0 || byte > 0x7F) {
        throw new Error("SysEx payload contains a non-7-bit byte");
      }
      accumulator |= byte << bitCount;
      bitCount += 7;
      while (bitCount >= 8) {
        output.push(accumulator & 0xFF);
        accumulator >>= 8;
        bitCount -= 8;
      }
    }
    return output;
  }

  function parseIdentitySysEx(message) {
    if (!Array.isArray(message) || message.length < 3 ||
        message[0] !== 0xF0 || message[message.length - 1] !== 0xF7) {
      return { valid: false, reason: "invalid-sysex-frame" };
    }

    let decoded;
    try {
      decoded = unpack7Bit(message.slice(1, -1));
    } catch (error) {
      return { valid: false, reason: "invalid-7bit-payload" };
    }

    // Stock V016 identity reply: 00 59 11, 27-byte zero-padded identity text.
    if (decoded.length !== 34 ||
        decoded[0] !== 0x00 || decoded[1] !== 0x59 || decoded[2] !== 0x11 ||
        decoded[3] !== 27) {
      return { valid: false, reason: "unexpected-identity-reply" };
    }

    const textBytes = decoded.slice(6, 33);
    const zeroAt = textBytes.indexOf(0);
    const visible = zeroAt >= 0 ? textBytes.slice(0, zeroAt) : textBytes;
    const identity = String.fromCharCode(...visible);
    const match = /^(.+)_([0-9]{3})$/.exec(identity);

    if (!match) {
      return { valid: false, reason: "unrecognized-device-identity", identity };
    }

    return {
      valid: true,
      identity,
      model: match[1],
      firmware: match[2]
    };
  }

  const api = Object.freeze({ unpack7Bit, parseIdentitySysEx });
  root.PadStageIdentityProtocol = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);

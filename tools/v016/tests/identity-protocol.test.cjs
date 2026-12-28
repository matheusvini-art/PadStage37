const test = require("node:test");
const assert = require("node:assert/strict");
const { parseIdentitySysEx, unpack7Bit } = require("../../../identity-protocol.js");

const V016_REPLY = [
  0xF0, 0x00, 0x32, 0x45, 0x58, 0x01, 0x00, 0x40,
  0x29, 0x4D, 0x16, 0x35, 0x19, 0x73, 0x06, 0x08,
  0x28, 0x72, 0x5E, 0x7D, 0x02, 0x13, 0x46, 0x0D,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x40, 0x0D,
  0xF7
];

test("unpacks the exact stock V016 identity response", () => {
  const result = parseIdentitySysEx(V016_REPLY);
  assert.deepEqual(result, {
    valid: true,
    identity: "SMK-37 Pro_016",
    model: "SMK-37 Pro",
    firmware: "016"
  });
});

test("rejects a response with the wrong identity header", () => {
  const bad = V016_REPLY.slice();
  bad[1] = 0x01;
  assert.equal(parseIdentitySysEx(bad).valid, false);
});

test("rejects a malformed SysEx frame", () => {
  assert.equal(parseIdentitySysEx(V016_REPLY.slice(1)).valid, false);
});

test("rejects non-seven-bit MIDI data", () => {
  assert.throws(() => unpack7Bit([0x80]), /non-7-bit/);
});

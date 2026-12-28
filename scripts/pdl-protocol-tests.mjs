import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../pdl-protocol.js', import.meta.url), 'utf8');
const sandbox = {
  window: {},
  Uint8Array, Uint32Array, ArrayBuffer, DataView, Math, Number, Object, String,
  TypeError, RangeError, Error, Array,
  performance: { now: () => 0 }
};
vm.runInNewContext(source, sandbox, { filename: 'pdl-protocol.js' });
const pdl = sandbox.window.PadStageDisplayProtocol;
assert.ok(pdl, 'API PDL não foi publicada.');
assert.equal(pdl.crc32(new TextEncoder().encode('123456789')), 0xcbf43926, 'CRC32 não segue o padrão IEEE.');
const packet = pdl.animationFrame('aurora', 7, 0x50444731);
const decoded = pdl.decodeFrame(packet);
assert.equal(decoded.version, 1);
assert.equal(decoded.type, pdl.TYPES.ANIMATION_SELECT);
assert.equal(decoded.sequence, 7);
assert.equal(decoded.sessionId, 0x50444731);
assert.deepEqual(Array.from(decoded.payload), [4, 0]);
assert.equal(pdl.toHex(packet).startsWith('50 44 4C 31'), true);

assert.throws(() => pdl.animationFrame('unknown', 1, 1), /desconhecida/);
assert.throws(() => pdl.encodeFrame(pdl.TYPES.HELLO, 1, 1, new Uint8Array(4097)), /4096/);
assert.throws(() => pdl.decodeFrame(packet.subarray(0, packet.length - 1)), /incompleto|Comprimento/);

const corrupt = packet.slice();
corrupt[corrupt.length - 5] ^= 0x01;
assert.throws(() => pdl.decodeFrame(corrupt), /CRC32/);

const pixels = new Uint8Array(240 * 240 * 2);
for (let i = 0; i < pixels.length; i++) pixels[i] = i & 0xff;
const frames = pdl.chunkPixels(pixels, 100, 0x12345678, 1024);
assert.equal(frames.length, 115, '240×240 RGB565 deve usar FRAME_BEGIN + 113 blocos + FRAME_COMMIT.');
const first = pdl.decodeFrame(frames[0]);
assert.equal(first.type, pdl.TYPES.FRAME_BEGIN);
assert.deepEqual(Array.from(first.payload), [240, 0, 240, 0, 1]);
const rebuilt = new Uint8Array(pixels.length);
let nextOffset = 0;
for (const raw of frames.slice(1, -1)) {
  const frame = pdl.decodeFrame(raw);
  assert.equal(frame.type, pdl.TYPES.FRAME_CHUNK);
  const view = new DataView(frame.payload.buffer, frame.payload.byteOffset, frame.payload.byteLength);
  const offset = view.getUint32(0, true);
  assert.equal(offset, nextOffset, 'Blocos precisam ser contíguos e ordenados.');
  const chunk = frame.payload.subarray(4);
  rebuilt.set(chunk, offset);
  nextOffset += chunk.length;
}
assert.equal(nextOffset, pixels.length);
assert.deepEqual(Array.from(rebuilt), Array.from(pixels));
const commit = pdl.decodeFrame(frames[frames.length - 1]);
assert.equal(commit.type, pdl.TYPES.FRAME_COMMIT);
assert.equal(new DataView(commit.payload.buffer).getUint32(0, true), pdl.crc32(pixels));
assert.throws(() => pdl.chunkPixels(new Uint8Array(100), 1, 1), /115200/);
assert.throws(() => pdl.chunkPixels(pixels, 1, 1, 1023), /inválido/);

console.log('PDL tests passed: frame layout, CRC32, animation mapping, chunk ordering and full-frame integrity.');
console.log('PDL tests are protocol-only; no USB/MIDI/SPI hardware was contacted.');

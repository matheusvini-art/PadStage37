import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import '../lcd-graphics.js';

const G = globalThis.PadStageLCDGraphics;
assert.ok(G, 'graphics engine must be loaded');
const { WIDTH: W, HEIGHT: H, PIXELS } = G;
const rgba = new Uint8ClampedArray(PIXELS * 4);

function putPixel(x, y, color) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 4;
  rgba[i] = color[0]; rgba[i + 1] = color[1]; rgba[i + 2] = color[2]; rgba[i + 3] = 255;
}
function rect(x, y, width, height, color) {
  for (let py = Math.max(0, y); py < Math.min(H, y + height); py++)
    for (let px = Math.max(0, x); px < Math.min(W, x + width); px++) putPixel(px, py, color);
}
const FONT = {
  A:['01110','10001','10001','11111','10001','10001','10001'],
  C:['01111','10000','10000','10000','10000','10000','01111'],
  D:['11110','10001','10001','10001','10001','10001','11110'],
  E:['11111','10000','10000','11110','10000','10000','11111'],
  G:['01111','10000','10000','10111','10001','10001','01110'],
  L:['10000','10000','10000','10000','10000','10000','11111'],
  P:['11110','10001','10001','11110','10000','10000','10000'],
  S:['01111','10000','10000','01110','00001','00001','11110'],
  T:['11111','00100','00100','00100','00100','00100','00100'],
  '3':['11110','00001','00001','01110','00001','00001','11110'],
  '7':['11111','00001','00010','00100','01000','01000','01000']
};
function text(value, x, y, scale, color, spacing = 1) {
  let cursor = x;
  for (const char of value) {
    const glyph = FONT[char];
    if (glyph) {
      for (let gy = 0; gy < 7; gy++) for (let gx = 0; gx < 5; gx++)
        if (glyph[gy][gx] === '1') rect(cursor + gx * scale, y + gy * scale, scale, scale, color);
    }
    cursor += (5 + spacing) * scale;
  }
  return cursor;
}

// Full deterministic custom test card: gradient, radial glow, wordmark, numeral, border and meter bars.
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const r = 7 + Math.round(9 * x / (W - 1));
  const g = 12 + Math.round(17 * y / (H - 1));
  const b = 25 + Math.round(24 * (1 - y / (H - 1)));
  putPixel(x, y, [r, g, b]);
}
const cx = 181, cy = 73, radius = 48;
for (let y = cy - radius; y <= cy + radius; y++) for (let x = cx - radius; x <= cx + radius; x++) {
  const dist = Math.hypot(x - cx, y - cy);
  if (dist <= radius) {
    const t = 1 - dist / radius;
    putPixel(x, y, [Math.round(12 + 20*t), Math.round(70 + 145*t), Math.round(96 + 135*t)]);
  }
}
rect(7, 7, 226, 2, [48, 218, 224]);
rect(7, 231, 226, 2, [48, 218, 224]);
rect(7, 7, 2, 226, [48, 218, 224]);
rect(231, 7, 2, 226, [48, 218, 224]);
rect(16, 19, 5, 5, [255, 145, 64]);
rect(219, 19, 5, 5, [255, 145, 64]);
text('LCD TEST', 27, 26, 2, [188, 221, 230], 1);
text('PADSTAGE', 22, 91, 3, [247, 250, 255], 1);
text('37', 77, 124, 8, [255, 151, 76], 1);
rect(25, 190, 190, 1, [70, 95, 115]);
const meterHeights = [10,18,25,14,32,40,23,16,36,28,42,19,31,12,24,38,17,29,39,21];
for (let i = 0; i < meterHeights.length; i++) {
  const color = i < 7 ? [50, 213, 190] : i < 14 ? [80, 160, 255] : [255, 151, 76];
  rect(26 + i * 9, 224 - meterHeights[i], 5, meterHeights[i], color);
}

const frame = G.rgbaToRgb565(rgba);
assert.equal(frame.length, 115200, 'RGB565 frame must be exactly 115,200 bytes');
assert.equal(G.rgb888To565(255, 0, 0), 0xf800, 'red conversion');
assert.equal(G.rgb888To565(0, 255, 0), 0x07e0, 'green conversion');
assert.equal(G.rgb888To565(0, 0, 255), 0x001f, 'blue conversion');

const chunkSizes = [1, 127, 128, 255, 256, 257, 512, 1024, 4096, PIXELS];
for (const chunkSize of chunkSizes) {
  const chunks = G.splitFrame(frame, chunkSize);
  assert.equal(chunks.length, Math.ceil(PIXELS / chunkSize), 'chunk count for ' + chunkSize);
  let expectedOffset = 0;
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    assert.equal(chunk.index, i, 'index ' + i + ' at chunk size ' + chunkSize);
    assert.equal(chunk.pixelOffset, expectedOffset, 'contiguous offset ' + i + ' at chunk size ' + chunkSize);
    assert.equal(chunk.bytes.length, chunk.pixelCount * 2, 'byte count ' + i + ' at chunk size ' + chunkSize);
    expectedOffset += chunk.pixelCount;
  }
  assert.equal(expectedOffset, PIXELS, 'all pixels covered for ' + chunkSize);
  const rebuilt = G.reassembleChunks(chunks);
  assert.deepEqual(rebuilt, frame, 'round-trip must be byte-identical for ' + chunkSize);
}

const normalChunks = G.splitFrame(frame, 256);
const outOfOrder = normalChunks.slice();
[outOfOrder[0], outOfOrder[1]] = [outOfOrder[1], outOfOrder[0]];
assert.throws(() => G.reassembleChunks(outOfOrder), /Índice de bloco fora de sequência/);
const incomplete = normalChunks.slice(0, -1);
assert.throws(() => G.reassembleChunks(incomplete), /Sequência incompleta/);
const overlapping = normalChunks.map(c => ({ ...c }));
overlapping[1].pixelOffset -= 1;
assert.throws(() => G.reassembleChunks(overlapping), /Lacuna ou sobreposição/);

const ppmPixels = Buffer.alloc(PIXELS * 3);
for (let p = 0, q = 0; p < PIXELS; p++, q += 4) {
  ppmPixels[p * 3] = rgba[q];
  ppmPixels[p * 3 + 1] = rgba[q + 1];
  ppmPixels[p * 3 + 2] = rgba[q + 2];
}
const ppm = Buffer.concat([Buffer.from('P6\\n' + W + ' ' + H + '\\n255\\n'), ppmPixels]);
const outputDir = resolve('artifacts');
await mkdir(outputDir, { recursive: true });
await writeFile(resolve(outputDir, 'padstage37-lcd-test-card.ppm'), ppm);
await writeFile(resolve(outputDir, 'padstage37-lcd-test-card.rgb565'), frame);
const sha256 = data => createHash('sha256').update(data).digest('hex');
const metadata = {
  name: 'PadStage 37 LCD test card', width: W, height: H, pixels: PIXELS,
  pixelFormat: 'RGB565', byteOrder: 'big-endian', frameBytes: frame.length,
  ppmBytes: ppm.length, chunkSizesTested: chunkSizes,
  defaultChunkCount: G.stats(frame).chunkCount,
  rgb565Sha256: sha256(frame), ppmSha256: sha256(ppm),
  byteForByteRoundTrip: true,
  transport: 'not attempted; no USB/MIDI transmission path in this test'
};
await writeFile(resolve(outputDir, 'padstage37-lcd-test-card.json'), JSON.stringify(metadata, null, 2) + '\\n');
console.log(JSON.stringify(metadata, null, 2));
console.log('PASS: full custom frame generated; chunk sequence validated; all round-trips byte-identical.');

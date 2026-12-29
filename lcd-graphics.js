/* PadStage 37 — local LCD graphics engine.
 * Stock-V016 safe: renders and packages frames locally; deliberately has NO MIDI/USB sender.
 */
(function (root) {
  'use strict';
  const WIDTH = 240, HEIGHT = 240, PIXELS = WIDTH * HEIGHT;
  const DEFAULT_CHUNK_PIXELS = 256;

  function rgb888To565(r, g, b) {
    return (((r & 0xf8) << 8) | ((g & 0xfc) << 3) | (b >> 3)) & 0xffff;
  }

  function rgbaToRgb565(rgba) {
    if (!rgba || rgba.length !== PIXELS * 4) throw new RangeError('Esperados 240×240 pixels RGBA.');
    const out = new Uint8Array(PIXELS * 2);
    for (let p = 0, q = 0; p < PIXELS; p++, q += 4) {
      const value = rgb888To565(rgba[q], rgba[q + 1], rgba[q + 2]);
      // Byte order explicit: high byte first, matching the usual RGB565 SPI stream.
      out[p * 2] = value >>> 8;
      out[p * 2 + 1] = value & 0xff;
    }
    return out;
  }

  function splitFrame(frame, chunkPixels = DEFAULT_CHUNK_PIXELS) {
    if (!(frame instanceof Uint8Array) || frame.length !== PIXELS * 2) {
      throw new RangeError('Quadro RGB565 inválido: esperado 115200 bytes.');
    }
    if (!Number.isInteger(chunkPixels) || chunkPixels < 1 || chunkPixels > PIXELS) {
      throw new RangeError('Tamanho de bloco inválido.');
    }
    const chunks = [];
    for (let offset = 0; offset < PIXELS; offset += chunkPixels) {
      const count = Math.min(chunkPixels, PIXELS - offset);
      chunks.push({ index: chunks.length, pixelOffset: offset, pixelCount: count,
        bytes: frame.slice(offset * 2, (offset + count) * 2) });
    }
    return chunks;
  }

  function renderImage(image, canvas) {
    if (!image || !canvas) throw new TypeError('Imagem e canvas são obrigatórios.');
    canvas.width = WIDTH; canvas.height = HEIGHT;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas 2D indisponível.');
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, WIDTH, HEIGHT);
    const scale = Math.max(WIDTH / image.width, HEIGHT / image.height);
    const sw = image.width * scale, sh = image.height * scale;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image, (WIDTH - sw) / 2, (HEIGHT - sh) / 2, sw, sh);
    const rgba = ctx.getImageData(0, 0, WIDTH, HEIGHT).data;
    return rgbaToRgb565(rgba);
  }

  function stats(frame, chunkPixels = DEFAULT_CHUNK_PIXELS) {
    const chunks = splitFrame(frame, chunkPixels);
    return { width: WIDTH, height: HEIGHT, pixels: PIXELS, bytes: frame.length,
      format: 'RGB565', byteOrder: 'big-endian', chunkPixels, chunkCount: chunks.length };
  }

  root.PadStageLCDGraphics = Object.freeze({
    WIDTH, HEIGHT, PIXELS, DEFAULT_CHUNK_PIXELS,
    rgb888To565, rgbaToRgb565, splitFrame, renderImage, stats
  });
})(typeof window !== 'undefined' ? window : globalThis);

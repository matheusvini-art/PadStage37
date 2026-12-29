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

  function reassembleChunks(chunks) {
    if (!Array.isArray(chunks) || chunks.length === 0) throw new TypeError('Lista de blocos vazia ou inválida.');
    const out = new Uint8Array(PIXELS * 2);
    let expectedOffset = 0;
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      if (!chunk || chunk.index !== i) throw new Error('Índice de bloco fora de sequência em ' + i + '.');
      if (!Number.isInteger(chunk.pixelOffset) || chunk.pixelOffset !== expectedOffset) {
        throw new Error('Lacuna ou sobreposição na sequência de pixels em ' + i + '.');
      }
      if (!Number.isInteger(chunk.pixelCount) || chunk.pixelCount < 1 ||
          !(chunk.bytes instanceof Uint8Array) || chunk.bytes.length !== chunk.pixelCount * 2) {
        throw new Error('Tamanho de bloco inválido em ' + i + '.');
      }
      if (expectedOffset + chunk.pixelCount > PIXELS) throw new RangeError('Blocos excedem o quadro de 240×240.');
      out.set(chunk.bytes, expectedOffset * 2);
      expectedOffset += chunk.pixelCount;
    }
    if (expectedOffset !== PIXELS) throw new Error('Sequência incompleta: ' + expectedOffset + ' de ' + PIXELS + ' pixels.');
    return out;
  }

  function drawRgb565(frame, canvas) {
    if (!(frame instanceof Uint8Array) || frame.length !== PIXELS * 2) {
      throw new RangeError('Quadro RGB565 inválido: esperado 115200 bytes.');
    }
    if (!canvas) throw new TypeError('Canvas obrigatório.');
    canvas.width = WIDTH; canvas.height = HEIGHT;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas 2D indisponível.');
    const pixels = ctx.createImageData(WIDTH, HEIGHT);
    for (let p = 0, q = 0; p < PIXELS; p++, q += 4) {
      const value = (frame[p * 2] << 8) | frame[p * 2 + 1];
      const r5 = (value >>> 11) & 31, g6 = (value >>> 5) & 63, b5 = value & 31;
      pixels.data[q] = (r5 << 3) | (r5 >>> 2);
      pixels.data[q + 1] = (g6 << 2) | (g6 >>> 4);
      pixels.data[q + 2] = (b5 << 3) | (b5 >>> 2);
      pixels.data[q + 3] = 255;
    }
    ctx.putImageData(pixels, 0, 0);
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
    const frame = rgbaToRgb565(rgba);
    drawRgb565(frame, canvas); // Preview the actual quantized RGB565 output, not the source image.
    return frame;
  }

  function stats(frame, chunkPixels = DEFAULT_CHUNK_PIXELS) {
    const chunks = splitFrame(frame, chunkPixels);
    return { width: WIDTH, height: HEIGHT, pixels: PIXELS, bytes: frame.length,
      format: 'RGB565', byteOrder: 'big-endian', chunkPixels, chunkCount: chunks.length };
  }

  root.PadStageLCDGraphics = Object.freeze({
    WIDTH, HEIGHT, PIXELS, DEFAULT_CHUNK_PIXELS,
    rgb888To565, rgbaToRgb565, splitFrame, reassembleChunks, drawRgb565, renderImage, stats
  });
})(typeof window !== 'undefined' ? window : globalThis);

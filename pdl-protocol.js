(function (root) {
  'use strict';

  const MAGIC = [0x50, 0x44, 0x4c, 0x31]; // "PDL1"
  const VERSION = 1;
  const HEADER_BYTES = 16;
  const CRC_BYTES = 4;
  const MAX_PAYLOAD = 4096;
  const TYPES = Object.freeze({
    HELLO: 0x01,
    HELLO_ACK: 0x02,
    SESSION_BEGIN: 0x10,
    SESSION_END: 0x11,
    HEARTBEAT: 0x12,
    FRAME_BEGIN: 0x20,
    FRAME_CHUNK: 0x21,
    FRAME_COMMIT: 0x22,
    ANIMATION_SELECT: 0x30,
    STATUS: 0x40,
    ERROR: 0x7f
  });
  const ANIMATIONS = Object.freeze({
    pulse: 0,
    wave: 1,
    particles: 2,
    spectrum: 3,
    aurora: 4
  });

  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    crcTable[n] = c >>> 0;
  }

  function asBytes(value) {
    if (value instanceof Uint8Array) return value;
    if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
    if (value instanceof ArrayBuffer) return new Uint8Array(value);
    if (Array.isArray(value)) return Uint8Array.from(value);
    throw new TypeError('PDL payload precisa ser bytes.');
  }

  function crc32(value) {
    const bytes = asBytes(value);
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  function writeU32(view, offset, value) {
    const number = Number(value);
    if (!Number.isInteger(number) || number < 0 || number > 0xffffffff) {
      throw new RangeError('Campo PDL uint32 fora do intervalo.');
    }
    view.setUint32(offset, number >>> 0, true);
  }

  function encodeFrame(type, sequence, sessionId, payload) {
    const body = asBytes(payload || new Uint8Array(0));
    if (!Number.isInteger(type) || type < 0 || type > 255) throw new RangeError('Tipo PDL inválido.');
    if (body.length > MAX_PAYLOAD) throw new RangeError('Payload PDL excede o limite de 4096 bytes.');
    const frame = new Uint8Array(HEADER_BYTES + body.length + CRC_BYTES);
    frame.set(MAGIC, 0);
    frame[4] = VERSION;
    frame[5] = type;
    const view = new DataView(frame.buffer);
    writeU32(view, 6, sequence);
    writeU32(view, 10, sessionId);
    view.setUint16(14, body.length, true);
    frame.set(body, HEADER_BYTES);
    view.setUint32(HEADER_BYTES + body.length, crc32(frame.subarray(0, HEADER_BYTES + body.length)), true);
    return frame;
  }

  function decodeFrame(value) {
    const frame = asBytes(value);
    if (frame.length < HEADER_BYTES + CRC_BYTES) throw new Error('Quadro PDL incompleto.');
    for (let i = 0; i < MAGIC.length; i++) if (frame[i] !== MAGIC[i]) throw new Error('Assinatura PDL inválida.');
    if (frame[4] !== VERSION) throw new Error('Versão PDL não suportada.');
    const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength);
    const payloadLength = view.getUint16(14, true);
    if (payloadLength > MAX_PAYLOAD || frame.length !== HEADER_BYTES + payloadLength + CRC_BYTES) {
      throw new Error('Comprimento do quadro PDL inválido.');
    }
    const expected = view.getUint32(HEADER_BYTES + payloadLength, true);
    const actual = crc32(frame.subarray(0, HEADER_BYTES + payloadLength));
    if (expected !== actual) throw new Error('CRC32 do quadro PDL não confere.');
    return Object.freeze({
      version: frame[4],
      type: frame[5],
      sequence: view.getUint32(6, true),
      sessionId: view.getUint32(10, true),
      payload: frame.slice(HEADER_BYTES, HEADER_BYTES + payloadLength)
    });
  }

  function animationFrame(name, sequence, sessionId) {
    const key = String(name || '').toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(ANIMATIONS, key)) throw new RangeError('Animação PDL desconhecida.');
    return encodeFrame(TYPES.ANIMATION_SELECT, sequence, sessionId, Uint8Array.of(ANIMATIONS[key], 0));
  }

  function chunkPixels(rgb565Bytes, sequence, sessionId, chunkBytes) {
    const pixels = asBytes(rgb565Bytes);
    const width = 240;
    const height = 240;
    const expectedBytes = width * height * 2;
    const size = Number(chunkBytes == null ? 1024 : chunkBytes);
    if (pixels.length !== expectedBytes) throw new RangeError('Framebuffer deve conter 240×240 RGB565 (115200 bytes).');
    if (!Number.isInteger(size) || size < 2 || size > MAX_PAYLOAD - 4 || size % 2 !== 0) {
      throw new RangeError('Tamanho de bloco RGB565 inválido.');
    }
    const packets = [];
    let nextSequence = Number(sequence) >>> 0;
    packets.push(encodeFrame(TYPES.FRAME_BEGIN, nextSequence++, sessionId, Uint8Array.of(
      width & 255, width >>> 8, height & 255, height >>> 8, 1
    )));
    for (let offset = 0; offset < pixels.length; offset += size) {
      const chunk = pixels.subarray(offset, Math.min(offset + size, pixels.length));
      const payload = new Uint8Array(4 + chunk.length);
      new DataView(payload.buffer).setUint32(0, offset, true);
      payload.set(chunk, 4);
      packets.push(encodeFrame(TYPES.FRAME_CHUNK, nextSequence++, sessionId, payload));
    }
    const checksum = new Uint8Array(4);
    new DataView(checksum.buffer).setUint32(0, crc32(pixels), true);
    packets.push(encodeFrame(TYPES.FRAME_COMMIT, nextSequence, sessionId, checksum));
    return packets;
  }

  function toHex(value, limit) {
    const bytes = asBytes(value);
    const count = Math.min(bytes.length, Number.isInteger(limit) ? Math.max(0, limit) : bytes.length);
    const result = [];
    for (let i = 0; i < count; i++) result.push(bytes[i].toString(16).padStart(2, '0').toUpperCase());
    return result.join(' ');
  }

  root.PadStageDisplayProtocol = Object.freeze({
    VERSION, HEADER_BYTES, MAX_PAYLOAD, TYPES, ANIMATIONS,
    crc32, encodeFrame, decodeFrame, animationFrame, chunkPixels, toHex
  });

  if (typeof document !== 'undefined') {
    const installLab = function () {
      const host = document.querySelector('#performance-console .lcd-animation-panel');
      if (!host || host.querySelector('.pdl-bridge-lab')) return;

      const panel = document.createElement('div');
      panel.className = 'pdl-bridge-lab';
      panel.innerHTML =
        '<div class="pdl-lab-heading">' +
          '<div><span class="eyebrow">PADSTAGE DISPLAY LINK · PDL V1</span>' +
          '<strong>Laboratório da ponte gráfica</strong>' +
          '<small>Prévia e pacotes de teste locais para a futura placa externa.</small></div>' +
          '<span class="pdl-lab-state">SIMULAÇÃO</span>' +
        '</div>' +
        '<div class="pdl-lab-grid">' +
          '<canvas class="pdl-preview" width="240" height="240" role="img" aria-label="Prévia local de uma tela LCD quadrada de 240 por 240 pixels"></canvas>' +
          '<div class="pdl-lab-controls">' +
            '<label class="pdl-lab-field">Animação de teste' +
              '<select class="pdl-animation-select" aria-label="Animação da prévia PDL">' +
                '<option value="pulse">Pulse</option><option value="wave">Wave</option>' +
                '<option value="particles">Particles</option><option value="spectrum">Spectrum</option>' +
                '<option value="aurora">Aurora</option>' +
              '</select></label>' +
            '<button type="button" class="pdl-preview-button">Iniciar prévia</button>' +
            '<button type="button" class="pdl-packet-button">Gerar pacote PDL de teste</button>' +
            '<p class="pdl-no-hardware">Placa externa não conectada. Este protótipo não transmite dados pela USB, MIDI ou SysEx e não envia comandos ao SMK‑37.</p>' +
          '</div>' +
        '</div>' +
        '<output class="pdl-packet-output" aria-live="polite">Nenhum pacote gerado.</output>';
      host.appendChild(panel);

      const canvas = panel.querySelector('.pdl-preview');
      const context = canvas.getContext('2d');
      const select = panel.querySelector('.pdl-animation-select');
      const previewButton = panel.querySelector('.pdl-preview-button');
      const packetButton = panel.querySelector('.pdl-packet-button');
      const output = panel.querySelector('.pdl-packet-output');
      const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const animationNames = ['pulse', 'wave', 'particles', 'spectrum', 'aurora'];
      let running = false;
      let animationId = 0;
      let sequence = 1;
      const sessionId = 0x50444731;
      let startTime = 0;

      const saved = Number((function () {
        try { return localStorage.getItem('padstage37.lcdAnimation'); } catch (_) { return 4; }
      })());
      if (Number.isInteger(saved) && saved >= 0 && saved <= 4) select.value = animationNames[saved];
      select.addEventListener('change', function () {
        const index = animationNames.indexOf(select.value);
        if (typeof window.setLcdAnimationPreference === 'function') window.setLcdAnimationPreference(index);
        drawPreview(performance.now());
      });

      function drawPreview(time) {
        if (!context) return;
        const t = (time - startTime) / 1000;
        const mode = select.value;
        context.fillStyle = '#07111d';
        context.fillRect(0, 0, 240, 240);
        if (mode === 'pulse') {
          const radius = 36 + (Math.sin(t * 3) + 1) * 28;
          const gradient = context.createRadialGradient(120, 120, 2, 120, 120, radius + 48);
          gradient.addColorStop(0, 'rgba(80,220,255,.95)');
          gradient.addColorStop(1, 'rgba(80,110,255,0)');
          context.fillStyle = gradient;
          context.fillRect(0, 0, 240, 240);
          context.strokeStyle = '#63d9ee';
          context.lineWidth = 3;
          context.beginPath(); context.arc(120, 120, radius, 0, Math.PI * 2); context.stroke();
        } else if (mode === 'wave') {
          context.lineWidth = 3;
          for (let line = 0; line < 5; line++) {
            context.beginPath();
            context.strokeStyle = 'hsla(' + (180 + line * 22) + ',90%,65%,' + (0.9 - line * 0.12) + ')';
            for (let x = 0; x <= 240; x += 3) {
              const y = 120 + Math.sin(x * .035 + t * 2 + line * .8) * (18 + line * 5);
              if (x === 0) context.moveTo(x, y); else context.lineTo(x, y);
            }
            context.stroke();
          }
        } else if (mode === 'particles') {
          for (let i = 0; i < 34; i++) {
            const x = (i * 73 + Math.sin(t + i) * 30 + 240) % 240;
            const y = (i * 47 + Math.cos(t * .8 + i * .7) * 40 + 240) % 240;
            const r = 2 + (i % 4);
            context.fillStyle = 'hsla(' + (175 + (i * 13) % 130) + ',90%,68%,.8)';
            context.beginPath(); context.arc(x, y, r, 0, Math.PI * 2); context.fill();
          }
        } else if (mode === 'spectrum') {
          for (let i = 0; i < 18; i++) {
            const h = 12 + Math.abs(Math.sin(t * 2.4 + i * .55)) * (80 + (i % 5) * 12);
            context.fillStyle = 'hsl(' + (178 + i * 7) + ',85%,60%)';
            context.fillRect(10 + i * 12, 220 - h, 8, h);
          }
        } else {
          for (let band = 0; band < 6; band++) {
            const y = 25 + band * 34 + Math.sin(t * 1.2 + band) * 13;
            const gradient = context.createLinearGradient(0, y - 15, 240, y + 15);
            gradient.addColorStop(0, 'hsla(' + (185 + band * 16) + ',85%,55%,0)');
            gradient.addColorStop(.5, 'hsla(' + (185 + band * 16) + ',85%,55%,.65)');
            gradient.addColorStop(1, 'hsla(' + (185 + band * 16) + ',85%,55%,0)');
            context.fillStyle = gradient;
            context.fillRect(0, y - 17, 240, 34);
          }
        }
      }

      function animate(timestamp) {
        if (!running) return;
        if (!startTime) startTime = timestamp;
        drawPreview(timestamp);
        animationId = window.requestAnimationFrame(animate);
      }

      previewButton.addEventListener('click', function () {
        running = !running;
        previewButton.textContent = running ? 'Parar prévia' : 'Iniciar prévia';
        if (running) {
          if (reducedMotion) {
            drawPreview(performance.now());
            running = false;
            previewButton.textContent = 'Reproduzir quadro estático';
            output.textContent = 'Movimento reduzido pelo sistema. A prévia mostra um quadro estático.';
          } else {
            startTime = performance.now();
            animationId = window.requestAnimationFrame(animate);
          }
        } else {
          window.cancelAnimationFrame(animationId);
          drawPreview(performance.now());
        }
      });

      packetButton.addEventListener('click', function () {
        const name = select.value;
        const frame = root.PadStageDisplayProtocol.animationFrame(name, sequence++, sessionId);
        const decoded = root.PadStageDisplayProtocol.decodeFrame(frame);
        output.textContent =
          'PDL V' + decoded.version + ' · ANIMATION_SELECT · seq ' + decoded.sequence +
          ' · sessão 0x' + decoded.sessionId.toString(16).toUpperCase() +
          ' · ' + frame.length + ' bytes\n' +
          root.PadStageDisplayProtocol.toHex(frame) +
          '\n\nCRC32 validado localmente. Pacote apenas exibido no app; não foi transmitido.';
      });

      drawPreview(performance.now());
      window.addEventListener('pagehide', function () {
        running = false;
        window.cancelAnimationFrame(animationId);
      }, { once: true });
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installLab, { once: true });
    else installLab();
  }
})(typeof window !== 'undefined' ? window : globalThis);

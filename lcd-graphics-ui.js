/* UI adapter for the local-only LCD graphics workbench. No device transport is exposed. */
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const fileInput = byId('lcdImage');
  const convertButton = byId('lcdConvert');
  const exportButton = byId('lcdExport');
  const chunkSelect = byId('lcdChunk');
  const state = byId('lcdState');
  const canvas = byId('lcdPreview');
  if (!fileInput || !convertButton || !exportButton || !chunkSelect || !state || !canvas) return;

  let selectedImage = null;
  let frameBytes = null;
  let objectUrl = null;

  const report = message => { state.textContent = message; };
  fileInput.addEventListener('change', async () => {
    frameBytes = null;
    exportButton.disabled = true;
    convertButton.disabled = true;
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    const file = fileInput.files && fileInput.files[0];
    if (!file) { selectedImage = null; report('Nenhuma imagem selecionada.'); return; }
    if (!/^image\\/(png|jpeg|webp)$/.test(file.type)) {
      selectedImage = null;
      report('Formato não suportado. Use PNG, JPEG ou WebP.');
      return;
    }
    try {
      selectedImage = await createImageBitmap(file);
      convertButton.disabled = false;
      report('Imagem carregada (' + selectedImage.width + ' × ' + selectedImage.height + '). Clique em Converter para preparar o quadro.');
    } catch (error) {
      selectedImage = null;
      report('Não foi possível abrir a imagem: ' + (error.message || error));
    }
  });

  convertButton.addEventListener('click', () => {
    try {
      if (!selectedImage) throw new Error('Selecione uma imagem primeiro.');
      frameBytes = window.PadStageLCDGraphics.renderImage(selectedImage, canvas);
      const chunkPixels = Number(chunkSelect.value);
      const stats = window.PadStageLCDGraphics.stats(frameBytes, chunkPixels);
      report('Quadro pronto: ' + stats.width + ' × ' + stats.height + ' · RGB565 · ' +
        stats.bytes.toLocaleString('pt-BR') + ' bytes · ' + stats.chunkCount +
        ' blocos de até ' + stats.chunkPixels + ' pixels. Ainda sem transmissão.');
      exportButton.disabled = false;
    } catch (error) {
      frameBytes = null;
      exportButton.disabled = true;
      report('Falha na conversão: ' + (error.message || error));
    }
  });

  chunkSelect.addEventListener('change', () => {
    if (!frameBytes) return;
    const stats = window.PadStageLCDGraphics.stats(frameBytes, Number(chunkSelect.value));
    report('Quadro pronto: RGB565 · ' + stats.bytes.toLocaleString('pt-BR') +
      ' bytes · ' + stats.chunkCount + ' blocos de ' + stats.chunkPixels +
      ' pixels (último bloco pode ser menor). Nenhum dado foi enviado ao teclado.');
  });

  exportButton.addEventListener('click', () => {
    if (!frameBytes) return;
    const blob = new Blob([frameBytes], { type: 'application/octet-stream' });
    objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = 'padstage37-frame-240x240-rgb565-be.rgb565';
    document.body.appendChild(link);
    link.click();
    link.remove();
    report('Arquivo RGB565 exportado localmente. Nenhuma comunicação com o SMK-37 foi realizada.');
  });
})();

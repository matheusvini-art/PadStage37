# PadStage 37
Drum pads e pads contínuos para o M-Vave SMK37.

## Publicar no GitHub
1. Crie um repositório e envie **todos os arquivos** (descompactados) para a raiz.
2. Settings > Pages > Deploy from a branch > main / root.
3. Abra o link gerado no Chrome e use "Instalar app" / "Adicionar à tela inicial".

## Uso
- Ligue o SMK37 por USB, toque em "Ligar áudio e MIDI" e permita o acesso.
- MIDI Learn: toque no botão, depois num pad da tela (ou fader da tela) e acione o pad/fader do teclado.
- Editar: nome, cor, som, volume, afinação e áudio próprio.

## Limites
- Versão web: Web MIDI funciona no Chrome/Edge (Android e computador); não no Safari do iPhone/iPad.
- A escolha de saída de áudio só aparece em navegadores compatíveis; nos demais vale a saída do sistema.
- LEDs RGB do teclado não são controlados.
- Testar no aparelho real antes de vender. Use somente áudios com licença comercial.

## Versão 2
Loop de 2 compassos com quantização, sets por música (tom, BPM, kit, volumes, áudios), EQ e panorama por pad, kits, modo palco, backup e reconexão. Áudios importados na versão 1 precisam ser importados de novo.
Pendentes: samples licenciados, mapa de fábrica do SMK37, LEDs e APK.

## Gerar o APK
1. Envie o conteúdo descompactado para a raiz do repositório (branch main), incluindo a pasta oculta `.github`.
2. Aba Actions > Gerar APK > abra a execução concluída > baixe PadStage37-APK em Artifacts.
3. Descompacte e instale o app-debug.apk (permita fontes desconhecidas).
APK de teste: cada compilação pode ter assinatura diferente; desinstale o anterior (faça backup antes).

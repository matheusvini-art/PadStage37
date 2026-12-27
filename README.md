# PadStage 37
Drum pads e pads contínuos para o M-Vave SMK37.

## Publicar no GitHub Pages
1. Settings > Pages > Deploy from a branch > main / root.
2. Abra o link gerado no Chrome e use "Instalar app" / "Adicionar à tela inicial".

## Uso
- Ligue o SMK37 por USB, toque em "Ligar áudio e MIDI" e permita o acesso.
- MIDI Learn: toque no botão, depois num pad da tela (ou fader da tela) e acione o pad/fader do teclado.
- Editar: nome, cor, som, volume, afinação e áudio próprio.

## Limites
- Versão web: Web MIDI funciona no Chrome/Edge (Android e computador); não no Safari do iPhone/iPad.
- A escolha de saída de áudio só aparece em navegadores compatíveis; nos demais vale a saída do sistema.
- LEDs RGB do teclado não são controlados.
- Testar no aparelho real antes de vender. Use somente áudios com licença comercial.

## Gerar o APK Android
O GitHub Actions compila automaticamente o APK a cada push na branch `main`.
1. Abra a aba **Actions**.
2. Selecione a execução **Gerar APK PadStage37**.
3. Quando a execução terminar com sucesso, baixe o artefato **PadStage37-APK**.
4. Extraia o ZIP do artefato e instale `app-debug.apk` no Android.

APK de teste: cada compilação pode ter assinatura diferente; para instalar uma versão nova, pode ser necessário desinstalar a anterior (faça backup antes).

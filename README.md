# PadStage 37 — Android / M-Vave SMK37

Aplicativo Android para controlar o SMK37 por MIDI USB e gerar áudio no celular/tablet.

## Arquitetura

- Interface HTML/CSS/JavaScript em WebView local, servida por AndroidX WebViewAssetLoader.
- MIDI USB nativo pelo MidiManager, com encaminhamento de notas, CC, pitch bend e aftertouch para o motor de áudio.
- Motor sintetizador PCM nativo em Java com AudioTrack estéreo e solicitação de PERFORMANCE_MODE_LOW_LATENCY.
- Áudio encaminhado para uma saída selecionada pelo usuário: alto-falante do aparelho, fone com fio detectado ou saída USB Audio enumerada pelo Android.
- Seleção de rota feita com AudioTrack.setPreferredDevice e verificação da rota efetiva com getRoutedDevice.
- Importação de samples e exportação de backups/gravações pelo seletor nativo de arquivos.

## Atenção: saída P2 do SMK37

A entrada MIDI USB e a saída USB Audio são funções distintas. A P2 do SMK37 só pode receber o áudio do app se o Android listar o SMK37 como saída USB Audio. Se o teclado aparecer apenas no MidiManager, mas não na lista de saídas de áudio, o app não consegue mandar o som à P2 usando AudioTrack; nesse caso, selecione o alto-falante ou outro dispositivo de áudio listado. A versão informa quando a saída USB de áudio não é encontrada.

O modo low latency e a preferência de rota dependem do driver, da taxa de amostragem e do aparelho. A solicitação de AudioTrack não garante uma latência idêntica em todos os modelos.

## Compilar

O GitHub Actions usa JDK 17, Gradle 8.7 e Android Gradle Plugin 8.5.2. Cada push na branch main:

1. Reconstrói o pacote-fonte v10 a partir dos fragmentos versionados.
2. Confere os hashes SHA-256 do Base64 e do arquivo-fonte compactado.
3. Valida a sintaxe JavaScript.
4. Compila e publica o APK debug como artefato `PadStage37-Android-v10-debug`.

Para gerar também APK de distribuição assinado, configure estes quatro segredos do repositório em Settings → Secrets and variables → Actions:

- `KEYSTORE_BASE64`
- `KEYSTORE_PASSWORD`
- `KEY_ALIAS`
- `KEY_PASSWORD`

A keystore é privada; não a coloque no repositório.

## Limites de validação

A aprovação do GitHub Actions valida o build e a sintaxe dos scripts, mas não substitui o teste físico. Validar com o SMK37 e o dispositivo Android finais: MIDI USB, mapa dos controles físicos, pedal, seleção/rota USB Audio e P2, latência, interrupções de áudio, gravação e reconexão. Os timbres demonstrativos são sintetizados por código próprio; sons/sample packs fornecidos pela empresa precisam ter licença de uso comercial e ser testados nos aparelhos-alvo.

## Privacidade e comercialização

A execução local de MIDI e áudio não exige conta nem servidor. As preferências, sets e arquivos importados ficam no dispositivo; o usuário exporta backup e gravações sob demanda. A política de privacidade é um modelo técnico e precisa ser revisada e preenchida com os dados da empresa antes da venda. Marca, logo e samples da empresa devem ser fornecidos e autorizados pelo titular.

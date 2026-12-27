# PadStage 37

Aplicativo Android para uso do M-Vave SMK37 como controlador MIDI USB, com instrumentos e pads gerados no celular/tablet. O foco do produto é execução local, uso em palco e operação sem depender de internet.

## Estado do projeto

- Linha de desenvolvimento: v12.
- Artefato gerado pelo CI: APK debug para validação interna.
- A compilação não substitui a homologação com SMK37, cabo/hub, aparelho e saída de áudio reais.
- O projeto ainda não deve ser anunciado como pronto para venda até a aprovação dos portões P0/P1 documentados em [Requisitos profissionais](docs/REQUISITOS_PROFISSIONAIS.md).

## Arquitetura de build

O workflow reconstitui o pacote-fonte versionado em source/v10/package-parts, verifica os hashes SHA-256, reaplica a camada de UI customizada versionada na raiz, valida sintaxe dos scripts e compila o app Android. Para evitar divergência, o CI também publica um artefato contendo a fonte reconstruída que efetivamente foi compilada.

Stack identificada no projeto:
- Android nativo em Java para integração MIDI USB e ponte com a interface.
- Interface local HTML/CSS/JavaScript em WebView.
- Motor de áudio local e recursos de instrumentos/pads; a implementação efetiva deve ser auditada no pacote reconstruído do build.
- Preferências, repertório e samples importados armazenados localmente, com backup/exportação.

## Build

O workflow usa JDK 17, Gradle 8.7 e Android Gradle Plugin 8.5.2 na configuração atual. O artefato debug é publicado no GitHub Actions com o nome PadStage37-Android-v12-debug.

A assinatura de distribuição exige uma keystore privada guardada em GitHub Actions Secrets:
- KEYSTORE_BASE64
- KEYSTORE_PASSWORD
- KEY_ALIAS
- KEY_PASSWORD

Nunca inclua a keystore no repositório. O APK debug não é o pacote indicado para distribuição comercial.

## Compatibilidade e publicação

A configuração-base atual ainda usa compileSdk/targetSdk 34. Isso precisa ser migrado e homologado antes de uma publicação na Google Play: desde 31 de agosto de 2026, novos apps e atualizações em geral precisam direcionar ao Android 16 / API 36 ou superior. A migração requer atualizar Android Gradle Plugin/Gradle e testar especialmente o comportamento de janela/insets e as mudanças da plataforma.

A documentação oficial está em:
- https://support.google.com/googleplay/android-developer/answer/11926878
- https://developer.android.com/build/releases/about-agp

## Integração de áudio e SMK37

MIDI USB e USB Audio são recursos diferentes. O SMK37 só pode receber o áudio do app pela própria P2 se o Android enumerar o teclado como dispositivo USB Audio de saída e o motor confirmar que a rota foi aberta. Se o Android expuser apenas MIDI, o som precisa sair pelo alto-falante/fone do dispositivo ou por outra interface de áudio compatível. Não anunciar rota P2 sem validar a rota efetiva.

Latência baixa depende de aparelho, driver, taxa de amostragem, tamanho dos buffers e rota física. A meta de até 20 ms P95 definida nos requisitos só pode ser afirmada após medição de loopback nos aparelhos homologados.

## Requisitos e qualidade

Consulte [docs/REQUISITOS_PROFISSIONAIS.md](docs/REQUISITOS_PROFISSIONAIS.md) para requisitos funcionais, não funcionais, testes de homologação e critérios de lançamento.

Antes de comercializar, completar:
1. Teste físico de MIDI, sustain, pitch bend, CC e reconexão com o SMK37.
2. Medição de latência e estabilidade de áudio em celular/tablet homologados.
3. Teste de saída P2/USB Audio, gravação, looper e restauração de backup.
4. Revisão de privacidade, licenças de sons/identidade visual e geração de APK release assinado.

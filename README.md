# PadStage 37

**PadStage 37** é um aplicativo Android independente de performance musical, desenvolvido para trabalhar com controladores MIDI USB compatíveis, incluindo o M-Vave SMK37. O app gera o áudio localmente no celular ou tablet e reúne teclado virtual, instrumentos, camadas, controles MIDI, drum pads, mixer e repertório.

> **Estado desta linha:** v18.0 — candidata de homologação. Não é uma declaração de produto comercial aprovado. A compilação e os testes automatizados não substituem os testes com o controlador físico e os aparelhos de destino.

## Princípios do produto

- Tocar sem falhas é prioridade sobre efeitos visuais ou funções secundárias.
- O SMK37 continua sendo o controlador físico; o app complementa o equipamento.
- Áudio local/offline, sem conta ou conexão de internet para o fluxo musical básico.
- MIDI USB e USB Audio são recursos distintos e nunca devem ser tratados como equivalentes.
- A interface deve adaptar-se a celular e tablet sem esconder controles essenciais.
- Código, marca, samples e assets devem ter autoria e direitos comerciais documentados.

## Recursos da linha v18

- Teclado virtual de 37 teclas e entrada de notas MIDI.
- Instrumentos sintetizados, camadas e mixer.
- Oito controles K1–K8 com MIDI Learn e quatro faders.
- Dois bancos de pads, edição de som/cor/volume/afinação/panorama e associação MIDI por nota/canal.
- Animações visuais configuráveis dos pads, separadas do caminho de áudio/MIDI.
- BPM, metrônomo, sets/repertório, loop e backup local.
- Diagnóstico de áudio/MIDI e recuperação de conexão.
- Layout responsivo para celulares e tablets.

## Arquitetura

- Android nativo em Java para USB MIDI, AudioTrack e integração com o sistema.
- Interface HTML/CSS/JavaScript local em WebView com WebViewAssetLoader.
- Motor PCM nativo com renderização em thread dedicada.
- Preferências, sets e dados musicais armazenados localmente.
- Navegação externa, cleartext e permissões de internet devem permanecer bloqueados no fluxo offline.

## Build e desenvolvimento

- JDK 17.
- Gradle 8.11.1.
- Android Gradle Plugin 8.10.1.
- compileSdk/targetSdk 36.
- minSdk 26.
- Workflow: [Android APK v18](.github/workflows/apk.yml).

O workflow reconstrói a base Android versionada, aplica patches auditáveis, executa quality gates e testes de protocolo MIDI, teclado virtual, backup e integração, e publica APK debug e fonte compilada. Quando os quatro GitHub Actions Secrets de assinatura estiverem configurados, também tenta compilar e publicar APK release assinado.

Secrets necessários para release:
- `KEYSTORE_BASE64`
- `KEYSTORE_PASSWORD`
- `KEY_ALIAS`
- `KEY_PASSWORD`

A keystore de produção deve permanecer sob controle exclusivo do responsável pelo produto e nunca deve ser commitada no repositório.

## Áudio: limites que não podem ser mascarados

USB MIDI não é USB Audio. A saída P2 do SMK37 só pode ser anunciada como disponível quando o Android enumerar um dispositivo USB Audio de saída compatível e o AudioTrack confirmar a rota efetiva. A presença do controlador na lista MIDI não comprova essa capacidade.

A meta de latência P95 até 20 ms é critério de homologação, não promessa universal do Android. Deve ser medida externamente em cada aparelho homologado. O mesmo vale para polifonia, underruns, clipping, estabilidade e retomada de áudio após troca de rota.

## Qualidade e homologação

Consulte:
- [Requisitos profissionais e critérios de aceitação](docs/REQUISITOS_PROFISSIONAIS.md)
- [Plano de preparação comercial e gates de release](docs/COMMERCIAL_RELEASE_PLAN.md)
- [Checklist de lançamento](docs/CHECKLIST_LANCAMENTO.md)
- [Privacidade e dados — rascunho para revisão](docs/PRIVACIDADE_E_DADOS.md)
- [Licenças, samples e marcas](docs/LICENCAS_E_MARCAS.md)

Nenhum item de homologação física pode ser marcado como concluído apenas porque o CI passou. É obrigatório testar o SMK37 real, celular e tablet de destino, saída de áudio, reconexão, sessão longa e backup/restauração.

## Compatibilidade e marca

PadStage 37 é um produto independente. M-Vave e SMK37 são citados apenas para descrever compatibilidade técnica; não se deve sugerir patrocínio, certificação ou afiliação oficial. O nome do produto, a titularidade do código, os assets e os direitos de distribuição comercial precisam ser confirmados antes da venda.

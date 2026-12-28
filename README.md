# PadStage 37

**PadStage 37** é um software de performance musical dedicado ao **M‑VAVE SMK‑37 Pro**. O teclado permanece com seu firmware e controles originais; o aplicativo interpreta sua comunicação MIDI e amplia o instrumento com sons próprios, camadas, drum pads, efeitos, mixer e interface visual de palco para celular e tablet.

> **Estado desta linha:** desenvolvimento técnico baseado na v20. Ainda não é uma versão comercial homologada. O problema de distorção em acordes relatado durante testes de uso permanece como bloqueio de áudio. CI e testes automatizados não substituem a homologação com o SMK‑37 Pro físico.

## Princípios do produto

- Tocar sem falhas é prioridade sobre efeitos visuais ou funções secundárias.
- O SMK‑37 Pro continua sendo o instrumento/controlador físico; o PadStage é um ambiente musical complementar dedicado a ele.
- Não assumir números CC, canais, modos relativos ou mensagens dos botões sem documentação ou captura do hardware.
- Áudio local/offline, sem conta ou conexão de internet para o fluxo musical básico.
- MIDI USB e USB Audio são recursos distintos e nunca devem ser tratados como equivalentes.
- A interface deve adaptar-se a celular e tablet sem esconder controles essenciais.
- Código, marca, samples e assets devem ter autoria e direitos comerciais documentados.

## Recursos existentes e arquitetura alvo

- Teclado virtual de 37 teclas e entrada de notas MIDI.
- Motor de instrumentos sintetizados, camadas, pads sonoros e mixer (qualidade sonora ainda em validação).
- Oito controles K1–K8 e quatro faders modelados na implementação atual.
- 16 pads configuráveis e dois grupos de oito na interface atual.
- Animações visuais de pads independentes do caminho de áudio/MIDI.
- BPM, metrônomo, sets/repertório, loop e backup local.
- Arquitetura alvo documentada para 32 slots lógicos de pads, K1–K16 e F1–F8. Esses bancos ainda não estão completos na implementação atual.
- Monitor MIDI bruto opt-in em desenvolvimento para capturar os eventos do equipamento antes de fixar os mapeamentos.

## Perfil dedicado do SMK‑37 Pro

A especificação técnica de integração e a matriz de comportamentos estão em [SMK37_PRO_PROFILE_SPEC.md](docs/SMK37_PRO_PROFILE_SPEC.md). Ela separa comportamentos documentados no manual, referências do firmware público Open V01, itens configuráveis pelo MIDI Suite e itens que ainda dependem de captura na unidade física/firmware instalada.

O monitor MIDI bruto registra mensagens somente quando o usuário inicia uma captura, mantém um buffer limitado e permite exportar JSON. O rótulo escolhido identifica qual controle está sendo testado; não é uma interpretação automática do firmware.

## Sessão USB e LCD física do SMK-37 Pro

Ao conectar um SMK-37 Pro por USB, o Android detecta o dispositivo MIDI e o PadStage inicia sua sessão externa automaticamente; ao remover o cabo, a sessão é encerrada sem alterar o firmware do instrumento. O firmware confirmado para a unidade de referência é V016.

**Limite atual da LCD:** ainda não foi encontrada uma interface gráfica comprovada no firmware original Pro V016. O visor continua sob o controle do teclado. As opções de animação no aplicativo são preferências locais e não são enviadas à LCD física. O CI bloqueia os antigos caminhos experimentais CC119/CC118. Consulte [a análise de compatibilidade da LCD stock V016](docs/LCD_STOCK_V016_COMPATIBILITY.md).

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


## Laboratório PDL — ponte gráfica externa (v21 experimental)

A linha de desenvolvimento inclui agora o codec **PadStage Display Link (PDL) v1**, testes de enquadramento/CRC32 e uma prévia local do LCD 240 × 240 dentro do aplicativo. O codec monta mensagens e blocos RGB565 para uma futura placa gráfica externa.

**Atenção:** esta entrega não conecta nem controla a LCD física. O app não envia MIDI, SysEx ou comandos gráficos ao SMK-37. A placa, o firmware embarcado, o seletor elétrico, o monitor SPI e a homologação em bancada ainda precisam ser desenvolvidos. A arquitetura fail-safe está documentada em [PDL_DISPLAY_BRIDGE_ARCHITECTURE.md](docs/PDL_DISPLAY_BRIDGE_ARCHITECTURE.md).

O APK v21 é um build experimental de laboratório, não um release comercial nem uma versão com animação física homologada.

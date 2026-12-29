# PadStage 37

Aplicativo Android para usar o M-Vave SMK37 como controlador MIDI USB, com instrumentos e pads gerados localmente no celular/tablet. O foco é execução ao vivo, funcionamento offline e recuperação confiável após mudanças de rota ou reconexão USB.

## Estado do produto

- Linha de desenvolvimento: **v20**.
- Artefato do CI: APK debug para avaliação interna.
- Requisitos e critérios de homologação: [docs/REQUISITOS_PROFISSIONAIS.md](docs/REQUISITOS_PROFISSIONAIS.md).
- A compilação confirma a construção do pacote, não comprova latência, resposta física do SMK37 nem estabilidade no aparelho final.
- Não anunciar como pronto para venda até todos os itens P0/P1 terem evidências de teste.

## Arquitetura

- Android nativo em Java para MIDI USB, áudio PCM e integração com o sistema de arquivos.
- Interface local HTML/CSS/JavaScript em WebView com WebViewAssetLoader.
- Motor PCM em thread dedicada: saída Oboe/AAudio de baixa latência com callback C++ e fallback automático para AudioTrack.
- Configurações, sets e samples ficam locais; backup/exportação é acionado pelo usuário.
- WebView carrega conteúdo empacotado no domínio local HTTPS do WebViewAssetLoader; navegação para outras origens é bloqueada.

## Build

O workflow usa JDK 17, Gradle 8.11.1 e Android Gradle Plugin 8.10.1. O app compila e direciona para Android 16 / API 36. Cada push na branch main executa a reconstrução do pacote-fonte versionado, valida hashes, aplica correções, valida scripts e compila APK debug. A fonte que efetivamente foi reconstruída/compilada também é publicada como artefato separado para auditoria.

Artefato de teste: `PadStage37-Android-v20-debug`.

A distribuição comercial deve utilizar APK release assinado com uma keystore privada configurada nos GitHub Actions Secrets:
- `KEYSTORE_BASE64`
- `KEYSTORE_PASSWORD`
- `KEY_ALIAS`
- `KEY_PASSWORD`

Não adicionar a keystore ao repositório. O APK debug não é o pacote recomendado para distribuição.

## Motor de áudio nativo v20

- Oboe/AAudio chama diretamente o renderizador C++; AudioTrack permanece como fallback e solicita PCM do mesmo motor nativo.
- Síntese e DSP em C++ com fila MIDI limitada, pool de 96 vozes, mixer estéreo, ADSR, velocity, DC blocker, EQ, compressor, limiter, delay, reverb e chorus.
- sfizz para SFZ com streaming sob demanda e FluidSynth para SF2/SF3. Ambos têm versões upstream fixadas no CMake. FluidSynth é construído dinamicamente por sua licença LGPL-2.1.
- Uma segunda stream Oboe consome o mesmo áudio por ring buffer separado e controle de deriva, quando Android identifica um sink USB Audio M-VAVE/SMK-37.
- O carregador de SFZ/SF2 só acessa arquivos no diretório privado `files/PadStageInstruments`. O gestor/importador de pacotes ainda precisa ser entregue.
- Salamander Grand Piano V3 é apenas um candidato externo CC-BY-3.0; o banco estéreo de 16 camadas não está incluído no APK. Não anunciar instrumento acústico premium até integrar o pacote completo e suas atribuições.
- Ferramenta de loopback para latência física: `tools/analyze_audio_loopback.py`. O sensor de tecla e a saída de áudio devem ser capturados com o mesmo clock.
- CI não comprova P50/P95/P99 tecla física→som. A homologação no Samsung M34 e SMK-37, offset entre os dois sinks, estabilidade de 64 vozes e teste prolongado ainda são obrigatórios.
- Detalhes e limitações: [Motor nativo v20](docs/ENGINE_AUDIO_MIDI_V20.md) e [avisos de terceiros](docs/THIRD_PARTY_NOTICES_V20.md).

Esta revisão é uma etapa de engenharia nativa. Não declarar latência zero nem nota 10 sem medições físicas e QA auditivo nos aparelhos-alvo.
## Evolução do motor de áudio v20

- Estado MIDI separado por dispositivo e canal, com pitch bend por RPN, aftertouch polifônico, mod wheel, volume, expressão, pan, brilho e envios de efeitos.
- CC120 All Sound Off, CC121 Reset All Controllers e CC123 All Notes Off foram ligados ao mecanismo de liberação de voz.
- Gravador estéreo passou para buffer PCM pré-alocado e handshake atômico, sem lock/clone de bloco na thread de renderização.
- Lista de vozes reserva sua capacidade máxima; o DSP recebeu bloqueador DC, compressor configurável, limiter de pico e medidor RMS.
- Audio focus trata ganho, duck e perda transitória/permanente.
- A interpolação cúbica e o crossfade de loop ajudam o playback multisample; ADSR continua disponível para vozes e samples.

**Limites mantidos explícitos:** o sintetizador/DSP ainda é processado na thread Java; não foi incluído um banco de piano acústico estéreo licenciado; saída simultânea celular + SMK37 ainda não existe; e a meta de latência ponta a ponta só pode ser confirmada por loopback físico. Detalhes: [Motor v19](docs/ENGINE_AUDIO_MIDI_V19.md).


- Oboe abre primeiro em modo exclusivo de baixa latência e tenta modo compartilhado quando necessário; o callback C++ entrega PCM estéreo pré-calculado por uma fila SPSC limitada. Se a biblioteca/stream nativo não iniciar ou cair, o AudioTrack permanece como fallback.
- O callback Oboe não faz JNI, alocações, bloqueios, I/O nem logging. O sintetizador/DSP ainda é calculado na thread Java de áudio; esta etapa troca a saída e a disciplina de buffer, não migra todo o sintetizador para C++.
- Note On/Off, sustain, pitch bend, mod wheel CC1 e aftertouch passam por uma fila MIDI pré-alocada de 256 eventos. A velocity controla amplitude/brilho/ataque; o mod wheel aplica vibrato suavizado.
- A alocação de voz prioriza preservar notas pressionadas e descartar primeiro caudas/vozes de menor prioridade quando o limite de 64 vozes é atingido.
- O bus master ganhou compressor, limitador de pico e chorus estéreo opcional (desligado por padrão); EQ, delay, reverb e ambiência existentes foram preservados.
- O motor oferece uma API para zonas de multisamples por nota/velocity, com root note e loop de sustentação. Nenhum banco de piano licenciado foi incluído: sem assets e licenças verificadas, o timbre atual continua sendo o fallback.
- O diagnóstico identifica backend, burst/buffer, XRun/underruns e P95 interno da fila MIDI/renderização. Essas métricas não são latência física tecla→fone.
- Uma rota de saída por vez continua selecionável. Espelhamento simultâneo e sincronizado entre alto-falante do celular e saída do SMK37 ainda exige implementação e ensaio de sincronismo separados.
- Detalhes de arquitetura e homologação: [Motor de áudio/MIDI v18](docs/ENGINE_AUDIO_MIDI_V18.md).

O v18 é uma etapa de engenharia. Compilação e testes estáticos não comprovam latência ponta a ponta nem compatibilidade com cada unidade física do SMK37. Não declarar “latência zero” sem medições externas P50/P95/P99 e testes de rota no hardware.

## Limites de áudio e MIDI

MIDI USB e USB Audio são recursos diferentes. A P2 do SMK37 só pode ser usada como saída do app se o Android enumerar o teclado como dispositivo USB Audio de saída e a stream Oboe/AudioTrack confirmar a rota efetiva. A mera presença do teclado no MidiManager não confirma saída de áudio USB.

O perfil LowLatency do Oboe/AAudio é uma solicitação ao sistema. A latência real depende de aparelho, taxa de amostragem, driver, tamanho do buffer e rota; o AudioTrack continua como fallback. A meta P95 de até 20 ms definida no PRD só pode ser afirmada após medição externa em cada aparelho homologado.

## Compatibilidade de publicação

A configuração v17 usa compileSdk/targetSdk 36, AGP 8.10.1 e Gradle 8.11.1. A partir de 31 de agosto de 2026, novos apps e atualizações na Google Play precisam direcionar para Android 16 / API 36 ou superior. A migração também habilita edge-to-edge e aplica insets ao WebView; a validação visual em aparelhos Android 16 ainda é obrigatória.

Referências oficiais:
- https://support.google.com/googleplay/android-developer/answer/11926878
- https://developer.android.com/build/releases/about-agp
- https://developer.android.com/reference/android/media/AudioTrack


## Entregas técnicas v17

- Diagnóstico nativo do AudioTrack: underruns, buffer, tempo de renderização, carga relativa ao bloco, vozes ativas e cortes por limite de polifonia.
- Decoder MIDI com Note On/Off, velocity zero, CC, Program Change, Channel Pressure, Polyphonic Aftertouch e Pitch Bend.
- Teclado virtual de 37 teclas (C3–C6), com geometria correta, toque contínuo e feedback de notas MIDI.
- Backup com schemaVersion, compatibilidade com backups legados e validação de estrutura/tamanho.
- Migração para API 36, AGP 8.10.1, Gradle 8.11.1, edge-to-edge e Activity redimensionável.

O v17 é uma versão de avaliação técnica/debug. O build aprovado não substitui a homologação física, a assinatura de release, a revisão jurídica de licenças e a validação visual em Android 16.


## Entregas técnicas v17

- Diagnóstico nativo do AudioTrack: underruns, buffer, tempo de renderização, carga relativa ao bloco, vozes ativas e cortes por limite de polifonia.
- Decoder MIDI com Note On/Off, velocity zero, CC, Program Change, Channel Pressure, Polyphonic Aftertouch e Pitch Bend.
- Teclado virtual de 37 teclas (C3–C6), com geometria correta, toque contínuo e feedback de notas MIDI.
- Backup com schemaVersion, compatibilidade com backups legados e validação de estrutura/tamanho.
- Migração para API 36, AGP 8.10.1, Gradle 8.11.1, edge-to-edge e Activity redimensionável.

O v17 é uma versão de avaliação técnica/debug. O build aprovado não substitui a homologação física, a assinatura de release, a revisão jurídica de licenças e a validação visual em Android 16.


## Privacidade, licenças e lançamento

- [Política de privacidade e dados (rascunho para revisão jurídica)](docs/PRIVACIDADE_E_DADOS.md)
- [Inventário de licenças, samples e marcas](docs/LICENCAS_E_MARCAS.md)
- [Checklist de lançamento comercial](docs/CHECKLIST_LANCAMENTO.md)

A versão 17.0 em avaliação não declara permissão INTERNET e não contém SDK de analytics/publicidade identificado no pacote examinado. As configurações, repertórios e samples importados ficam locais. Essa conclusão precisa ser revalidada em cada versão e não substitui revisão jurídica. O APK disponível é debug; a assinatura release depende da keystore da empresa.

## Próximas etapas obrigatórias

1. Homologar conexão, notas, velocity, sustain, pitch bend, aftertouch, CCs, faders e K1–K8 com o SMK37 real.
2. Medir latência ponta a ponta por loopback externo e testar a rota P2/USB Audio.
3. Testar 32 vozes, pads e camadas simultâneas e sessão contínua de 30 minutos.
4. Testar gravação, loop, sets, importação/restauração de backup e modo avião.
5. Migrar targetSdk para API 36, assinar release, revisar política de privacidade e comprovar licenças comerciais de samples e marca antes da distribuição.

## Interface v17

A tela principal foi refinada como console de performance e área de trabalho de palco:
- faixa de sessão com música atual, navegação anterior/próxima e BPM;
- oito controles K1–K8 com indicação de função, valor, ajuste virtual e MIDI Learn;
- quatro faders com seleção de camada, valor numérico e MIDI Learn no mesmo painel;
- pads de disparo com área de toque maior e painel de camadas separado;
- navegação por Tocar, Pads, Mixer, Músicas e Ajustes;
- layout adaptável para celular, tablet e paisagem, com respeito à área segura e preferência por movimento reduzido;
- rótulos padrão dos pads e mixer em português e identidade de app/ícone unificada.

O sistema visual vive em `ui.css`; a lógica de montagem da tela está em `ui.js`. O workflow preserva esses arquivos e o HTML/ícones ao reconstruir a base histórica, e empacota os assets no APK. O redesign não substitui os testes de áudio/MIDI e não constitui certificação comercial.

## Interface e fluxo v16

A v15 refina a hierarquia geral: cabeçalho com estados MIDI e áudio separados, contexto de tela dinâmico, navegação com ícones e layouts dedicados para Pads, Mixer, Músicas e Ajustes. O console de performance ganhou atalhos diretos para Modo palco, edição de pads e MIDI Learn.

Também foram corrigidos dois defeitos que impediam a experiência avançada de funcionar por completo:
- o script adicional do repertório chamava `btn()` sem definir o helper, o que interrompia a montagem de repertório, configurações de som e diagnóstico;
- o mixer avançado ajustava nós de saída/feedback que não eram guardados no grafo de áudio principal, causando falha na inicialização das opções de EQ/delay.

O pipeline v15 verifica esses pontos antes de compilar e publica a fonte realmente empacotada junto com o APK. Isso é uma validação de estrutura/compilação; uso físico e resposta sonora ainda requerem homologação.

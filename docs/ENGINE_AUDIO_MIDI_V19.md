# PadStage 37 — Motor de áudio/MIDI v19

## Escopo

Esta revisão altera somente o motor de áudio, o roteamento MIDI, o foco de áudio Android, os diagnósticos e as verificações diretamente ligadas a essas áreas. A interface WebView e o firmware visual/RAM da tela do SMK-37 permanecem fora do escopo.

## Capacidades presentes na v19

- Saída Oboe/AAudio em C++ no perfil LowLatency, com tentativa de modo exclusivo e depois compartilhado; AudioTrack segue como fallback.
- Callback Oboe isolado: cópia PCM limitada, preenchimento de silêncio em underrun e atomics; sem JNI, mutex, alocação, logging ou espera dentro do callback.
- Renderizador de vozes ainda executado em thread Java de prioridade de áudio, alimentando a fila PCM nativa. A v19 **não** afirma que o sintetizador/DSP completo já foi migrado para C++.
- Polifonia limitada a 64 vozes, lista de vozes com capacidade reservada, gerenciamento de caudas/voice stealing e notas MIDI rastreadas por dispositivo/canal/nota.
- Velocity com curva configurável; pitch bend, channel aftertouch, poly aftertouch e mod wheel separados por dispositivo/canal.
- CC de volume (7), pan (10), expressão (11), brilho (74), sustain (64), envio de reverb (91) e chorus (93).
- RPN 0/0 para faixa de pitch bend (semitons + cents); CC120 All Sound Off, CC121 Reset All Controllers e CC123 All Notes Off.
- Sample zones por instrumento, nota e faixa de velocity; root note, loop de sustentação, crossfade no loop e interpolação cúbica.
- Envelopes ADSR para vozes e samples; camadas, split e pads continuam compatíveis com o roteamento existente.
- Cadeia master com EQ existente, delay, reverb, chorus opcional, compressor de ataque/release configurável, limiter de pico e bloqueador DC.
- Medidores de pico/RMS, backend/rota, burst/buffer, XRun/underruns, saturação da fila MIDI, P95 interno da fila/render e falhas de comandos.
- Audio focus Android: ganho, duck e perda transitória/permanente; o foco é abandonado no encerramento da Activity.
- Gravação estéreo PCM 48 kHz/16-bit por até 180 s, buffer pré-alocado, cópia de bloco sem lock/clone no renderizador e handoff atômico de encerramento antes do WAV ser exportado.

## Limites que impedem declarar nota 10

1. **Renderizador Java:** apesar do callback Oboe ser enxuto e livre de bloqueios, o sintetizador e os efeitos continuam calculados em Java. O caminho de MIDI cria objetos/estruturas de voz e usa coleções gerenciadas; para uma arquitetura de palco mais forte, o próximo salto é migrar vozes, eventos, envelopes, resampling e DSP para um núcleo C++ com memória fixa e pools pré-alocados.
2. **Banco sonoro:** a API de zonas multisample existe, mas a distribuição ainda não inclui um piano acústico estéreo profissional com camadas de velocity, round robins, releases e ressonância de pedal. O som atual sem banco carregado continua sendo o sintetizador interno. Um banco externo de piano de qualidade e suas permissões devem ser integrados e auditados separadamente.
3. **Formato dos samples:** o caminho atual de sample zones usa PCM mono em memória. Produção exige loader SFZ/SF2 confiável, samples estéreo, cache/streaming de disco, round robin, release samples e proteção contra picos de RAM.
4. **Saída:** continua uma rota por vez. Espelhamento celular + USB Audio do SMK-37 com compensação de latência/deriva ainda não está implementado. MIDI USB não prova que o teclado expõe uma saída USB Audio.
5. **Medição física:** CI não mede tecla física→fone. P50/P95/P99, jitter e XRuns precisam de loopback externo no SMK-37 e no Samsung M34, com cada rota de áudio homologada.
6. **Homologação:** ainda faltam testes de stress de 64 vozes e acordes sustentados, velocity real, sustain, aftertouch, pitch bend, CC, reconexão USB, mudanças de rota, áudio interrompido pelo sistema, gravação longa e estabilidade térmica/bateria.
7. **Release:** APK debug/CI não substitui pacote release assinado, teste de instalação/atualização, inventário de licenças e QA em hardware.

## Critérios de aceitação para uma nota máxima

- Nenhuma alocação, lock, JNI ou logging na callback de saída; e nenhum bloqueio/alocação imprevisível no núcleo de síntese em tempo real.
- P95 tecla→saída medido abaixo da meta acordada em todos os aparelhos/rotas homologados; P99 e jitter publicados junto com buffer, taxa de amostragem e XRun.
- Piano acústico estéreo com velocity layers, round robin, release samples, ressonância/sustain realista e licença verificável para distribuição comercial.
- Vozes, eventos e buffers fixos/pré-alocados, sem GC ou pico de CPU sob acordes de 64 vozes.
- MIDI 1.0 por canal/dispositivo, comandos de reset/stop sem notas presas e cobertura automatizada de regressão.
- Recuperação documentada para reconexão MIDI, troca de saída, perda de foco, interrupção do stream, encerramento e gravação.
- Teste prolongado em aparelhos reais, comparação auditiva A/B, medição externa e APK release assinado.

## Banco de samples — avaliação de licença, não integrado

- Salamander Grand Piano V3: banco de piano Yamaha C5 divulgado com 16 camadas de velocity, 48 kHz/24-bit, licença CC-BY-3.0 e pacote WAV 44,1 kHz/16-bit anunciado em 394 MB. A licença exige atribuição; o tamanho, o formato estéreo e a RAM impedem adicioná-lo cegamente ao APK. Fonte: https://sfzinstruments.github.io/pianos/salamander/.
- VCSL: biblioteca sob CC0, com patches SFZ e amostras diversas, mas a coleção publicada é de vários GB e a própria descrição ressalta menor foco em round robins/articulações/camadas de velocity. Fonte: https://versilian-studios.com/vcsl/.

A inclusão de qualquer banco deve preservar o texto integral da licença, atribuições aplicáveis e um registro de origem/hash de cada asset. Nenhum dos dois bancos acima foi incorporado nesta revisão.

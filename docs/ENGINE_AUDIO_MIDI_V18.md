# Motor de áudio/MIDI v18 — PadStage 37

## Escopo

Esta revisão é exclusivamente do motor de áudio e dos componentes necessários para compilar, alimentar, diagnosticar e testar esse motor. Não redesenha a interface e não altera o firmware visual/RAM do SMK-37.

## Caminho de áudio

1. O Android recebe MIDI USB do SMK-37.
2. Note On/Off, sustain, pitch bend, mod wheel CC1 e aftertouch são colocados em uma fila MIDI pré-alocada e limitada a 256 eventos.
3. A thread dedicada de áudio consome os eventos, atualiza as vozes e gera blocos PCM estéreo em ponto flutuante a 48 kHz.
4. Os blocos são escritos numa fila SPSC nativa limitada.
5. O callback C++ do Oboe copia os frames para o dispositivo de saída.

O Oboe tenta modo exclusivo com perfil LowLatency e depois modo compartilhado. O stream usa um buffer de hardware configurado em torno de dois bursts e a fila de software é iniciada com um burst. Isso é um ponto inicial de engenharia, não um valor universal para todos os aparelhos. Em caso de falha de biblioteca, abertura ou interrupção do stream Oboe, o motor inicia o AudioTrack existente como fallback.

**Limite desta etapa:** a síntese das vozes e o DSP ainda rodam na thread Java dedicada. O callback Oboe é nativo e restrito a operações de tempo real, mas este commit não migra a síntese inteira para C++. O ring buffer adicional também pode introduzir latência; ele deve ser ajustado a partir de medições em aparelho real.

O callback usa somente atomics, cópias limitadas e preenchimento de silêncio em underrun. Não executa JNI, locks, alocação de memória, acesso a arquivos, logging ou espera bloqueante.

## Eventos MIDI e expressão

- Note On/Off, Note On com velocity zero, sustain CC64, pitch bend, channel pressure, polyphonic aftertouch e desconexão do dispositivo.
- CC1 (modulation wheel) atualiza a profundidade do vibrato com suavização por amostra.
- Note On e Note Off são ordenados na mesma fila; se ela transbordar, a política de emergência limpa eventos pendentes e libera notas MIDI para evitar notas presas.
- Cada evento recebe timestamp monotônico na entrada. O P95 calculado é apenas o tempo de fila até o renderizador consumir o evento; não mede USB até a saída acústica.
- Aftertouch polifônico conserva a nota MIDI original mesmo quando split/transposição alteram a altura reproduzida.
- Velocity MIDI influencia amplitude, brilho e ataque. A expressividade real depende de o SMK-37 efetivamente transmitir valores de velocity diferentes; isso precisa ser medido no controlador físico.

## Timbres e samples

O motor aceita zonas multisample mono classificadas por timbre, root note, intervalo de notas e faixa de velocity, com ganho e loop de sustentação opcional. No Note Off, a reprodução sai do loop e segue para a cauda do sample. A seleção procura a zona mais específica que corresponda à nota e à velocity.

Nenhum banco de piano ou instrumento comercial foi incluído nesta mudança. O repositório não contém assets com licença comercial verificada; o sintetizador existente continua sendo o fallback. A API atual carrega samples mono; não afirmar que há uma biblioteca estéreo multi-velocity pronta.

## Polifonia e gerenciamento de vozes

O limite permanece em 64 vozes nesta etapa. Quando o limite é atingido, a política de voice stealing prioriza remover caudas já liberadas e vozes transitórias/de menor nível antes de interromper notas pressionadas. Isso reduz cortes audíveis, mas não equivale a homologar 64 vozes simultâneas em todos os aparelhos.

## DSP

- Preserva EQ, delay, feedback, reverb e ambiência já existentes.
- Acrescenta compressor no bus master (limiar aproximado 0,72; razão 3:1) e limitador de pico (alvo interno 0,94), com ataque rápido e recuperação suavizada.
- Acrescenta chorus estéreo opcional, com nível padrão zero para não mudar presets existentes.
- O processamento continua em ponto flutuante na thread Java. É necessário medir carga de renderização e underruns com muitos efeitos e vozes.

## Saída e roteamento

O Oboe abre a rota escolhida pelo Android e os diagnósticos expõem o device ID roteado. O AudioTrack segue como fallback. O aplicativo ainda trabalha com **uma saída de áudio por vez**. Não foi incluído espelhamento simultâneo celular + USB/SMK-37, pois isso exige duas streams, compensação de deriva de clock e teste de sincronização entre dispositivos.

MIDI USB e USB Audio são interfaces distintas. Só se pode usar o jack P2 do SMK-37 como saída do app quando o Android enumera o equipamento como sink USB Audio e o stream confirma essa rota. A presença do dispositivo no MidiManager não prova isso.

## Diagnósticos internos

O painel de diagnóstico informa backend (Oboe/AudioTrack), sample rate, bloco, buffer, capacidade, burst, XRun, underruns do callback, profundidade/overflow da fila MIDI e P95 interno do tempo de fila/renderização.

Essas métricas ajudam a localizar gargalos, mas **não medem ponta a ponta da tecla física até o som**. Para homologar latência, medir com loopback físico e registrar P50/P95/P99 no aparelho e na rota efetivamente usados.

## Validação obrigatória antes de release

1. Compilar NDK/CMake/Oboe em CI e verificar o fallback AudioTrack.
2. No SMK-37 físico: medir velocity mínima/máxima, acordes, notas repetidas, sustain, CC1, pitch bend, aftertouch, CCs aprendidos e desconexão com notas pressionadas.
3. Testar no Samsung M34 e em cada modelo homologado com alto-falante e fone P2 com fio.
4. Testar USB Audio/P2 do SMK somente quando o Android reportar a rota como saída real.
5. Medir tecla→saída por loopback; registrar P50/P95/P99 com o mesmo protocolo em cada aparelho.
6. Fazer ensaio de 30–60 minutos com 32–64 vozes, camadas, pads e efeitos; monitorar underruns, cortes, temperatura, memória e reconexão.
7. Comparar latência e estabilidade com o fallback AudioTrack e registrar a configuração de menor latência que não apresente estalos ou notas perdidas.

Não declarar “latência zero” ou P95 inferior a 20 ms sem a medição física correspondente.

## Referências técnicas

- Android Developers — integrar Oboe com Gradle/Prefab e CMake: https://developer.android.com/games/sdk/oboe/update-build-settings
- Oboe — callback de áudio e regras de tempo real: https://github.com/google/oboe/blob/main/include/oboe/AudioStreamCallback.h
- Oboe — guia de inicialização: https://github.com/google/oboe/blob/main/docs/GettingStarted.md

# PadStage 37 — motor nativo v20 (C++ / Oboe / SFZ / SF2)

## Arquitetura v20

A síntese e o DSP saem da thread Java. A callback Oboe/AAudio chama diretamente o renderizador C++ e o fallback AudioTrack solicita blocos PCM do mesmo renderizador. Java permanece como adaptador para ciclo de vida Android, descoberta de dispositivos, foco de áudio, configuração e encaminhamento MIDI.

O núcleo possui fila de eventos pré-alocada, pool fixo de 96 vozes, DSP com buffers persistentes e gravação PCM estéreo pré-alocada. A callback Oboe é restrita a renderização e cópia de blocos, sem JNI, mutex, alocação, log ou I/O.

## Samplers e formatos

- SFZ usa sfizz, fixado no commit 4e70dc0bef53b41f2853ed46e26f5911114c92d0. O SFZ referencia WAVs estéreo e configura velocity layers, round robins, release triggers, loops e envelopes. sfizz usa uma área de preload pequena e lê o restante sob demanda. FluidSynth carrega SoundFont SF2 em memória, com limite de arquivo de 512 MB para evitar importações descontroladas.
- SF2 usa FluidSynth, fixado no commit 60f610be7eac80b1c44b2b95d13ccacdddf2ed7f. SoundFonts são carregados pela API do FluidSynth e podem ocupar memória proporcional ao banco; este caminho não é streaming de disco igual ao SFZ.
- sfizz tem licença BSD-2-Clause. FluidSynth tem licença LGPL-2.1 e é construído como biblioteca dinâmica; a distribuição precisa entregar avisos, fontes/materiais exigidos e permitir substituição da biblioteca conforme a licença.
- A documentação e o inventário de terceiros estão em THIRD_PARTY_NOTICES_V20.md. A auditoria de dependências transitivas permanece obrigatória antes de distribuição comercial.

## Piano acústico

O Salamander Grand Piano V3 é um candidato para um pacote opcional: a página do fornecedor descreve samples estéreo, 16 camadas de velocity e licença CC-BY-3.0. O pacote completo divulgado passa de 390 MB. Ele não foi incorporado ao APK nem ao repositório nesta etapa.

O bridge Android disponibiliza métodos para carregar SFZ e SF2 apenas de arquivos sob o diretório privado files/PadStageInstruments. Ainda falta o gestor/importador de pacotes de instrumentos, adicionar o pacote Salamander completo, validar as atribuições e fazer QA auditivo. Portanto, não anunciar um piano Salamander como já incluído.

## Saída dupla celular + SMK-37

A saída principal e a secundária são streams Oboe independentes. A renderização principal publica blocos estéreo em ring buffer limitado; o callback secundário consome o mesmo áudio com interpolação e correção de deriva de clock. Android só tenta a saída secundária quando enumera um sink USB Audio cujo nome identifica M-VAVE/SMK-37. USB MIDI, sozinho, não significa USB Audio.

A correção de deriva ajusta a diferença de taxa de relógio. Ela não elimina, por si só, a diferença fixa de latência entre o alto-falante do celular e a saída P2 do teclado. Esse offset tem que ser medido e calibrado no hardware.

## Medição de latência física

A ferramenta tools/analyze_audio_loopback.py analisa um WAV PCM16 multicanal capturado com o mesmo clock. Grave o impulso de um piezo/contato na entrada 1 e a saída analógica do M34/SMK-37 na entrada 2. O script calcula P50/P95/P99, jitter MAD/desvio padrão, respostas ausentes e possíveis eventos extras.

Exemplo: python tools/analyze_audio_loopback.py capture.wav --trigger-channel 0 --audio-channel 1 --csv results.csv

Repita pelo menos algumas centenas de ataques, em intensidades e acordes distintos, para cada combinação de aparelho/rota/buffer, com e sem saída secundária. A análise interna de fila/render não é latência tecla física→som.

## Critérios para homologação

- P95 físico abaixo de 20 ms em cada aparelho e rota homologada, publicando P50/P95/P99 e jitter.
- Sem underruns/XRuns durante acordes de 64 vozes, mudanças de timbre, sustain, gravação e sessões longas.
- Sem notas presas após reconexão, perda de foco, stop/reset MIDI ou troca de saída.
- A saída dupla deve manter deriva e underruns aceitáveis e ter o offset inicial medido.
- Instalar, atualizar, exportar WAV, carregar SFZ/SF2 e testar em hardware Android real.

## Limitações que ainda impedem declarar nota 10

1. Banco acústico profissional Salamander e gestor de pacotes não estão incluídos.
2. SF2 é carregado para memória pelo FluidSynth; SFZ é o caminho preparado para streaming sob demanda.
3. Os eventos SFZ C API disponíveis aqui não incluem um argumento de canal MIDI explícito; o uso atual do sampler SFZ é essencialmente uma instância de performance. Testar e evoluir para instâncias/canais independentes antes de declarar suporte multicanal SFZ irrestrito.
4. A saída dupla ainda precisa de medição acústica e calibração fixa entre sinks.
5. Não há resultado físico de latência do Samsung M34 + SMK-37 nesta entrega.
6. CI e testes de código não substituem QA de áudio, teste prolongado e release assinado.

Não declarar latência zero, meta P95 atingida ou nota 10 final sem evidência de medição e homologação física.
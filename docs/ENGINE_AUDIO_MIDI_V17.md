# Motor de áudio e resposta MIDI — v17

## Objetivo

Reduzir o tempo entre a tecla física do M-VAVE SMK37 e o início da voz no PadStage 37, mantendo velocity, sustain, pitch bend, aftertouch, pads, MIDI Learn e as quatro camadas de instrumento.

## Caminho de uma nota física

Quando o AudioTrack e a configuração de performance já estão prontos:

1. O Android recebe a mensagem MIDI pela porta USB do SMK37.
2. O roteador nativo identifica Note On/Off, canal, nota e velocity.
3. Note On é convertido diretamente em comando para o PadAudioEngine.
4. O comando entra na fila concorrente do renderizador PCM nativo.
5. A thread de áudio gera PCM estéreo e alimenta o AudioTrack.
6. A WebView recebe apenas o feedback visual da tecla/pad; não participa da geração de som da nota física.

Durante inicialização ou enquanto o usuário está usando MIDI Learn, o caminho de compatibilidade JavaScript continua disponível.

## Expressividade

- A velocidade MIDI é normalizada e passa pela curva de toque configurada.
- A amplitude acompanha a velocity: notas suaves ficam mais baixas e notas fortes atingem o nível máximo.
- A velocity também controla a abertura/brilho da voz; notas fortes ficam mais brilhantes.
- O tempo de ataque acompanha a força nas camadas de instrumento, preservando um ataque mais lento para Strings.
- O renderizador continua usando os faders de camada já existentes, para que volumes do mixer não sejam multiplicados duas vezes.
- Pitch bend e aftertouch são aplicados diretamente ao motor nativo.
- Sustain é mantido por dispositivo e canal MIDI; notas repetidas da mesma altura são gerenciadas por pilha para liberar a instância correta.
- Ao desconectar um dispositivo, as vozes sustentadas ou pressionadas por aquele dispositivo são liberadas.
- Pads MIDI e samples mantêm seu mapeamento; a interface recebe somente um evento de animação/feedback.

## Compatibilidade preservada

- MIDI Learn de notas, knobs e faders.
- Quatro camadas/faders de timbre.
- Split de teclado e configuração de baixo.
- Canal 10 reservado para pads quando habilitado.
- Pads com velocity fixa ou variável.
- Samples importados carregados no motor nativo.
- Teclado virtual e fallback Web Audio/PWA.

## Buffer e latência

A configuração de referência usa 48 kHz e blocos de 192 frames. Um bloco corresponde a 4 ms de áudio calculado. Isso **não** representa a latência total entre pressionar a tecla e ouvir o som: ainda existem tempo de varredura/transmissão MIDI, escalonamento USB, fila de comando, buffer do AudioTrack, driver e transdutor.

Nesta etapa, o renderizador continua em Java/Android `AudioTrack`; a melhoria v17 remove a WebView do caminho crítico das notas e não representa ainda uma migração para C++/Oboe. A próxima etapa de engenharia de latência deve avaliar Oboe/AAudio com callback de alta prioridade e buffer calibrado pelo tamanho de burst real do dispositivo. Não reduzir o buffer arbitrariamente antes de verificar underruns e estabilidade em aparelhos-alvo.

A meta de produto é uma resposta percebida como imediata e P95 abaixo de 20 ms nos aparelhos homologados, mas não se deve declarar esse resultado sem medição externa ponta a ponta. Os dados de underrun/renderização são diagnósticos internos, não substitutos de loopback físico.

## Rota de saída

MIDI USB e USB Audio são interfaces diferentes. O som só pode sair pela P2 do SMK37 se o Android enumerar o equipamento como dispositivo de saída USB Audio e o AudioTrack confirmar que essa é a rota ativa. O fato de o teclado aparecer no MidiManager não prova que ele recebe áudio USB.

A rota para alto-falante e a rota USB são selecionáveis no aplicativo. A reprodução simultânea e sincronizada nas duas rotas não é garantida pelo AudioTrack atual e exige implementação/teste específico de múltiplas saídas.

## Homologação obrigatória

Antes de comercializar:

1. Testar SMK37 real, incluindo Note On/Off, velocity mínima/máxima, acordes, sustain, pitch bend, aftertouch, CCs e MIDI Learn.
2. Medir tecla→saída em loopback físico, registrando P50, P95 e P99 em cada modelo de celular/tablet homologado.
3. Testar alto-falante, fone com fio e USB Audio/P2 do SMK somente quando enumerado como saída real.
4. Testar pelo menos 32 vozes com pads e efeitos, verificando underruns e cortes.
5. Executar sessão de 30–60 minutos, mudança de timbre, suspensão/retorno, notificação e reconexão USB.
6. Comparar o APK com a build anterior e manter o firmware RAM isolado. Não gravar firmware em SPI-NOR como parte deste teste de áudio.

## Critério de aceite

Não declarar “latência zero”. Aprovar apenas quando as medições em hardware demonstrarem a meta estabelecida, não houver notas presas ou perdas audíveis e a rota de saída correspondente tiver sido identificada e validada no aparelho.

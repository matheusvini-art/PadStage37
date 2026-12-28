# Incidente de homologação — áudio USB e knobs K1/K2

**Prioridade:** P0 — bloqueia teste de palco e comercialização  
**Dispositivo relatado:** tablet Android + M-Vave SMK37 por USB  
**Sintomas informados:** áudio do PadStage não chega ao alto-falante do tablet nem à P2 do SMK37; áudio de outros apps (ex.: YouTube) deixa de tocar enquanto o cabo está conectado; giro dos knobs K1/K2 não é reconhecido ou não conclui o MIDI Learn.

## Evidências encontradas no código v16

1. A aplicação cria um `AudioContext` Web Audio com `latencyHint: 'interactive'` e conecta o compressor diretamente a `ac.destination`.
2. A seleção de saída usa `AudioContext.setSinkId()` somente quando o navegador expõe esse método e `enumerateDevices()` retorna saídas. O seletor fica oculto se não houver dispositivos alternativos enumerados.
3. O código nativo `Bridge.outputs()` lista nomes de dispositivos de saída do Android, mas não seleciona uma rota nem comprova que o SMK37 expõe USB Audio.
4. O Android abre portas de saída MIDI do dispositivo e encaminha mensagens para a WebView. USB MIDI e USB Audio são interfaces distintas.
5. O MIDI Learn dos knobs considera mensagens Control Change (status 0xB0). A versão anterior tratava todo CC como valor absoluto `value / 127`, o que não atende corretamente a encoders que transmitem incrementos relativos.
6. A interface de diagnóstico já registra mensagens MIDI recebidas, mas ainda falta uma tela de diagnóstico de rota com dispositivo, tipo, estado e seleção efetiva confirmados no Android.

## Alterações propostas nesta correção

- Melhorar o feedback do MIDI Learn dos K1–K8.
- Confirmar visualmente qual knob está aguardando movimento.
- Vincular o primeiro CC recebido durante o aprendizado e informar o número CC.
- Manter o modo absoluto como padrão e detectar padrões comuns de encoder relativo para acumular incrementos.
- Atualizar o valor visual do controle e salvar a associação.

## Áudio — correção ainda depende de identificação da rota real

Não forçar indiscriminadamente a saída para USB: se o SMK37 não anunciar uma interface USB Audio de saída compatível, o P2 do teclado não pode receber o áudio do app apenas porque o MIDI está conectado.

A implementação precisa enumerar `AudioDeviceInfo`, registrar tipo/nome/estado, consultar o dispositivo preferido do `AudioTrack` nativo (quando usado) e permitir selecionar explicitamente alto-falante do tablet ou USB Audio quando existir. Não usar `setCommunicationDevice` como substituto de roteamento de mídia. A reprodução de outros apps é controlada pelo Android e não deve ser silenciada pelo ciclo de vida/foco de áudio do PadStage.

## Testes obrigatórios no tablet

1. Com cabo desconectado: reproduzir YouTube e som de teste do PadStage simultaneamente/alternadamente.
2. Conectar SMK37: registrar a lista de saídas Android e confirmar se aparece dispositivo USB Audio, além do dispositivo MIDI.
3. Selecionar alto-falante do tablet e repetir o teste; confirmar que YouTube continua audível.
4. Se houver USB Audio de saída: selecionar essa rota e testar a P2 do SMK37; se não houver, registrar como não suportada pelo hardware/firmware.
5. Desconectar e reconectar USB durante reprodução; verificar recuperação sem reiniciar o app.
6. No diagnóstico MIDI, girar K1 e K2 lentamente e rapidamente; registrar status, CC, canal e valores recebidos.
7. Aprender cada knob, confirmar associação persistente após fechar/abrir o app e validar rotação nos dois sentidos.
8. Repetir com sustain, notas simultâneas e outros apps de áudio.

## Critério de encerramento

Não marcar como resolvido até haver evidência do tablet real para: áudio do PadStage no alto-falante, áudio do PadStage na P2 (se o SMK37 enumerar USB Audio de saída), reprodução de outros apps com o cabo conectado, e MIDI Learn/rotação de K1 e K2 nos dois sentidos.

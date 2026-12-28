# Contrato de áudio — PadStage 37 (duas saídas obrigatórias)

## Decisão de produto

O usuário deve poder escolher explicitamente uma das duas rotas:

1. **Dispositivo (padrão):** alto-falantes ou fones conectados ao celular/tablet.
2. **SMK37 (USB Audio):** saída P2 do SMK37, usando a interface USB Audio do teclado.

As duas opções são requisitos de produto e precisam passar por homologação. Não apresentar uma opção como disponível quando o Android não expõe uma rota de saída compatível.

## Regras que não podem ser violadas

- A conexão USB MIDI do SMK37 não pode, por si só, ser interpretada como confirmação de USB Audio.
- A falha/ausência da rota USB Audio nunca pode silenciar a rota Dispositivo.
- A rota selecionada deve ser verificada pelo dispositivo efetivamente roteado pelo AudioTrack (ou pelo mecanismo nativo que gere o som), não apenas pelo valor escolhido na interface.
- Ao conectar/desconectar USB, reenumerar saídas e recuperar a rota escolhida quando ela voltar a existir.
- Não solicitar foco de áudio exclusivo/transitório exclusivo para reprodução normal. Não interromper áudio de outros aplicativos.
- MIDI e áudio são subsistemas independentes: perder a rota de áudio não pode desligar a entrada MIDI.
- Não usar WebAudio AudioContext.setSinkId como único mecanismo de roteamento Android/WebView.
- Exibir estado explícito: Disponível, Selecionada, Ativa, Indisponível ou Falha, com motivo técnico.

## Arquitetura alvo

- UsbMidiManager: permissões, hot-plug, dispositivos MIDI, portas e mensagens.
- AudioOutputManager (nativo): AudioManager.getDevices(GET_DEVICES_OUTPUTS), AudioDeviceCallback e identificação por tipo/descritor.
- PadAudioEngine: AudioTrack mantido ativo e independente do ciclo de vida MIDI; saída padrão do dispositivo como rota inicial segura.
- AudioRoutingController: aplicar AudioTrack.setPreferredDevice para a rota USB Audio quando elegível, confirmar AudioTrack.getRoutedDevice e reverter para a rota Dispositivo se a seleção falhar.
- UI de saída: duas opções fixas; a opção SMK37 só fica selecionável quando uma saída USB Audio compatível for detectada. A indisponibilidade deve ser explicada, não escondida.

## Critérios de aceite

1. Sem SMK37: som no alto-falante/fone do dispositivo.
2. SMK37 conectado e sem USB Audio exposto: som continua no alto-falante/fone; MIDI permanece conectado; opção SMK37 mostra indisponível com diagnóstico.
3. SMK37 conectado e USB Audio exposto: selecionar SMK37 direciona som ao P2 do teclado e confirma a rota real.
4. Trocar entre as duas rotas durante a sessão não perde o motor, notas presas ou MIDI.
5. Desconectar o SMK37 durante a reprodução recupera automaticamente a rota Dispositivo e libera recursos USB.
6. YouTube/áudio de outros apps continua audível com PadStage aberto e fechado, salvo comportamento de foco de áudio explicitamente solicitado pelo usuário.
7. Repetir testes em pelo menos dois fabricantes Android e em versões de Android distintas.

## Estado conhecido / bloqueios

O incidente relatado no Redmi Pad SE ocorre mesmo com PadStage encerrado: conectar o SMK37 interrompe o áudio do YouTube e desconectar restaura o som. Portanto, há uma mudança de rota/enumeração do sistema no hot-plug que precisa ser isolada no hardware/firmware e no Android.

O código Web atual tenta usar AudioContext.setSinkId apenas quando disponível. Isso não constitui uma implementação confiável de roteamento USB Audio no Android WebView. O workflow reconstrói MainActivity.java e PadAudioEngine.java de um pacote-fonte compactado; alterações apenas em arquivos da raiz podem não modificar o código nativo efetivamente compilado.

**Não liberar APK como correção concluída** até implementar e testar o AudioOutputManager nativo, validar MIDI simultaneamente e confirmar ambas as rotas em hardware real. Build verde prova compilação, não comprova saída de áudio no Redmi Pad SE nem em outros dispositivos.

## Plano de teste físico

Para cada aparelho, registrar fabricante/modelo, versão Android, SMK firmware, USB descriptor/interface, saídas enumeradas, selected device, routed device, estado do AudioTrack, underruns e resultado audível.

Matriz mínima:
- SMK desconectado: saída Dispositivo.
- SMK conectado: MIDI e saída Dispositivo simultâneos.
- SMK conectado: saída USB Audio/SMK37 (se enumerada).
- Troca de rota durante nota sustentada.
- Desconexão durante reprodução.
- YouTube antes, durante e depois da conexão, com PadStage fechado e aberto.

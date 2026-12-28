# LCD física do M-VAVE SMK-37 Pro — compatibilidade com firmware stock V016

**Dispositivo de referência:** M-VAVE SMK-37 Pro  
**Firmware confirmado pelo usuário:** V016  
**Regra de segurança:** preservar o firmware e todas as funções originais; não transmitir comandos LCD experimentais.

## Comportamento de sessão

O PadStage é um aplicativo externo. Quando o SMK-37 Pro é conectado por USB, o Android enumera o dispositivo MIDI, abre a porta de saída do teclado para receber eventos e informa à interface que a sessão PadStage está ativa. Quando o dispositivo é removido, a sessão é encerrada e os recursos MIDI correspondentes são liberados.

Esse estado de sessão existe no aplicativo. Não significa que um segundo sistema operacional foi iniciado dentro do teclado. O firmware original permanece executando durante todo o tempo.

A identificação do modelo deve ser específica: reconhecer a família SMK-37 e rejeitar identificadores que contenham ELITE. A presença de outro produto M-VAVE não pode ativar o perfil SMK-37 Pro.

## LCD física: o que está comprovado

O visor do SMK-37 é um painel gráfico controlado pelo microcontrolador do instrumento. O firmware original V016 mantém o controle da LCD. A USB-MIDI permite receber e enviar mensagens MIDI, mas a existência de transporte MIDI não cria por si só um comando de framebuffer, desenho de texto ou animação.

A configuração das cores dos pads RGB e a atualização da LCD são caminhos de hardware e de firmware diferentes. Uma mensagem que altera a iluminação dos pads não prova que exista uma API para escrever pixels no visor.

Até a investigação registrada aqui, não foi encontrada uma API gráfica documentada ou um comando de desenho comprovado para a LCD do SMK-37 Pro com firmware stock V016. O código comunitário que exibe nomes/cores/texto em telas de variantes Elite ou firmwares personalizados não é evidência de compatibilidade com o Pro V016.

## Proteção aplicada ao PadStage

- A sessão USB pode reconhecer o SMK-37 Pro e receber seus eventos MIDI.
- A LCD física permanece sempre sob o controle do firmware original.
- As opções Pulse, Wave, Particles, Spectrum e Aurora são apenas preferências guardadas no aplicativo; **não são transmitidas ao teclado e não aparecem na LCD física**.
- Não abrir portas MIDI de entrada do teclado para tentar controlar a tela.
- Não enviar CC119, CC118, SysEx gráfico desconhecido, dados de framebuffer ou comandos de bootloader/atualização.
- O CI rejeita a reintrodução de emissores CC119, receptores CC118 e caminhos MidiInputPort usados para a tentativa de LCD.
- A seleção de estilos e a indicação de sessão na interface Android não são homologação da tela física.

## PATCH e áudio

O botão PATCH permanece reservado ao comportamento original do SMK-37 Pro. O PadStage não envia comandos para alterar o estado desse botão nem tenta controlar o sintetizador interno por meio da função de LCD. O comportamento relatado pelo usuário — PATCH ligado usa o som interno; PATCH desligado usa o som do PadStage — deve ser mantido e validado separadamente na integração de áudio, sem misturar essa função ao protocolo do visor.

## Critério para habilitar animações na LCD no futuro

Só habilitar a transmissão física depois que for encontrada uma API oficial para o Pro V016 ou evidência técnica estática e reproduzível de que o firmware stock já contém um receptor gráfico compatível. A validação deve ocorrer primeiro em documentação, código ou ambiente de bancada separado; nunca por envio de pacotes desconhecidos ao teclado do usuário.

Até esse critério ser satisfeito, não declarar a LCD física como controlável pelo PadStage. A tela original deve continuar funcionando normalmente, sem qualquer alteração de firmware.


## Hipótese de ponte física externa (pesquisa posterior)

O repositório público da M‑VAVE smk37_open expõe funções internas de painel como fm1_screen_init, fm1_screen_fill e fm1_screen_blit, além do driver ST7789. Essas funções são chamadas no firmware embarcado; não constituem uma API USB/MIDI para que o Android as invoque no firmware stock V016.

A proposta em estudo é uma placa intermediária que observa passivamente o SPI original, reconstrói um framebuffer sombra e, por meio de um seletor break-before-make com estado padrão STOCK, dirige o ST7789 diretamente durante uma sessão temporária. A placa externa falaria PDL com o app. O processador SMK continuaria executando V016 e não receberia PDL.

A implementação inicial do codec PDL e do simulador local está em pdl-protocol.js; a arquitetura, os riscos e os gates de bancada estão em PDL_DISPLAY_BRIDGE_ARCHITECTURE.md. Nenhum firmware da placa ou circuito de takeover está pronto. Não conectar ou testar esta hipótese na unidade do usuário.

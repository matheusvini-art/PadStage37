# Pacote de melhorias de áudio e conexão — PadStage 37

## Objetivo

Manter o PadStage funcional como instrumento MIDI com duas rotas de áudio selecionáveis, sem confundir USB MIDI com USB Audio e sem declarar uma rota ativa antes de confirmar a saída efetiva do AudioTrack.

## Cinco melhorias agrupadas

1. **Duas rotas de áudio com seleção explícita**
   - Alto-falante/fone do celular ou tablet.
   - Saída USB Audio do SMK37 para o P2, somente quando o Android enumerar uma interface de saída USB compatível.
   - Fones P2 conectados diretamente ao dispositivo também permanecem selecionáveis quando enumerados.

2. **Reconexão e recuperação automática**
   - Ao remover a saída USB selecionada, voltar à saída integrada.
   - Preservar a preferência USB e restaurá-la quando o endpoint reaparecer.
   - Atualizar a lista de saídas quando o Android notificar hot-plug.

3. **Compatibilidade Android e coexistência**
   - Usar AudioTrack com atributos de mídia.
   - Ativar o modo de baixa latência apenas em Android API 26 ou superior; API 24/25 usa o caminho compatível.
   - Não solicitar foco de áudio exclusivo: o motor não deve tomar o controle global de áudio de outros aplicativos.

4. **MIDI independente de áudio**
   - Manter descoberta e abertura de portas MIDI separadas da enumeração de saídas de áudio.
   - Preservar mensagens MIDI em running status, Note On/Off, CC, pitch bend e aftertouch.
   - Encerrar notas presas quando o controlador for removido.

5. **Diagnóstico e confirmação**
   - Consultar o dispositivo realmente roteado pelo AudioTrack.
   - Mostrar quando o Android ainda não confirmou a rota solicitada.
   - Expor buffer, underruns, carga de renderização, vozes ativas e identificador da saída no painel de diagnóstico.

## Critérios de aceite

- A opção USB/P2 só aparece como disponível se existir um sink USB Audio real.
- Um dispositivo MIDI sem interface USB Audio nunca pode ser apresentado como saída P2.
- A rota local continua sendo a opção de recuperação quando o USB é removido ou não está disponível.
- O estado visual deve refletir a rota efetiva, não apenas a última opção escolhida.
- A compilação e os testes automatizados são necessários, mas não substituem testes físicos com o SMK37 e tablets/celulares de fabricantes diferentes.

## Limitação de hardware

USB MIDI transporta eventos de controle; USB Audio transporta áudio digital. Se uma revisão de hardware/firmware do SMK37 não expuser uma interface USB Audio OUT compatível com Android, nenhum ajuste no aplicativo poderá enviar áudio ao P2 por USB nessa combinação. Nesse caso, o aplicativo deve informar a indisponibilidade e manter a saída local funcional.

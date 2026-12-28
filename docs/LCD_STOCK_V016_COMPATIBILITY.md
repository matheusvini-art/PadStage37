# LCD física do M-VAVE SMK-37 Pro — compatibilidade com firmware stock V016

**Dispositivo de referência:** M-VAVE SMK-37 Pro  
**Firmware confirmado pelo usuário:** V016  
**Regra de segurança:** preservar o firmware e todas as funções originais; não transmitir comandos LCD experimentais.

## Comportamento de sessão

O PadStage é um aplicativo externo. Quando o SMK-37 Pro é conectado por USB, o Android enumera o dispositivo MIDI, abre a porta de saída do teclado para receber eventos e informa à interface que a sessão PadStage está ativa. Quando o dispositivo é removido, a sessão é encerrada e os recursos MIDI correspondentes são liberados.

Esse estado de sessão existe no aplicativo. Não significa que um segundo sistema operacional foi iniciado dentro do teclado. O firmware original permanece executando durante todo o tempo.

A identificação do modelo deve ser específica: reconhecer a família SMK-37 e rejeitar identificadores que contenham ELITE. A presença de outro produto M-VAVE não pode ativar o perfil SMK-37 Pro.

## LCD física: o que a investigação comprovou

O visor é um painel ST7789V de 240 × 240 pixels. A LCD é controlada pelo microcontrolador do instrumento, por uma conexão SPI interna. O fato de os pads RGB também usarem o periférico SPI não cria uma API gráfica USB: os pads são LEDs endereçáveis WS2812-class num caminho de acionamento próprio; o painel ST7789 tem sua própria seleção, comandos e rotina de desenho.

Fontes da pesquisa de hardware:
- Wiki comunitária de engenharia SMK-37: https://github.com/fm1-dev/wiki/blob/master/docs/SMK-37.md
- Guia de hardware do port SMK-37: https://github.com/genkigenki/fm1-to-smk37/blob/main/docs/01-hardware.md

### 1. Comparação dos pacotes oficiais Pro V016 e Elite V016

A análise comunitária estática dos pacotes oficiais encontrou uma diferença diretamente relevante para a LCD:
- O pacote Elite contém o handler de texto do protocolo `F0 35 37 target length encoded-text F7`, usado para enviar nomes de pads, nomes/valores de knobs, nomes/valores de faders e título de tela.
- O código correspondente do Pro V016 analisado aceita a rotina menor de iluminação, mas não contém o mesmo handler de texto da variante Elite.
- Portanto, o protocolo de texto do Elite não pode ser tratado como compatível com o firmware original Pro V016.

Referência técnica da comparação: https://github.com/kritonpc/smk37-pro-fl-port/blob/main/docs/TECHNICAL.md

A presença desse protocolo no Elite demonstra que a M-VAVE implementou um recurso semelhante em outra variante. Não demonstra que o receptor esteja presente no Pro V016.

### 2. Protocolo comunitário Big Screen

Existe um protocolo comunitário de espelhamento de tela, documentado em:
https://github.com/pfkellogg/fm1_open/blob/screen-out/BIG_SCREEN.md

Ele funciona no sentido **teclado → aplicativo**:
1. O aplicativo envia uma mensagem de saudação/consulta periodicamente.
2. Um firmware que implementa Big Screen responde com linhas RGB565 que ele próprio acabou de desenhar.
3. O aplicativo remonta essas linhas e apresenta a imagem no computador ou telefone.
4. O firmware interrompe o envio quando deixa de receber consultas.

Esse caminho foi acrescentado a uma branch de firmware FM1 Open; não é uma função universal do USB-MIDI e não é um comando para enviar uma imagem do aplicativo de volta à LCD física. O código do firmware precisa interceptar a rotina de desenho e transmitir os pixels ao host.

O FM-1 Live e o FM-1 Screen Reader também documentam listas específicas de firmwares compatíveis; o firmware original M-VAVE V016 do SMK-37 Pro não aparece nessas listas como firmware com espelhamento de tela. O suporte de notas MIDI/áudio não implica suporte ao protocolo de tela.

Referências:
- FM-1 Live / discussão do desenvolvedor: https://www.reddit.com/r/MVaveFM1/comments/1ydx4rp/hi_im_steve_and_ive_made_the_tiny_screeen_go_away/
- FM-1 Screen Reader e sua lista de firmwares compatíveis: https://github.com/charlesvestal/fm1-reader

### 3. O que isso significa para animações PadStage na LCD

Há três recursos diferentes que não devem ser confundidos:

| Recurso | Direção / finalidade | Compatibilidade stock Pro V016 |
|---|---|---|
| Cores dos pads RGB | Host configura LEDs dos pads | Existe caminho de iluminação documentado; isso não escreve pixels na LCD |
| Texto Elite `F0 35 37` | Host envia nomes/valores para um handler de tela | Não foi encontrado no handler correspondente do Pro V016 |
| Big Screen | Firmware envia ao host as linhas que a LCD desenhou | Exige firmware com a extensão Big Screen; não é um canal de entrada de imagens para a LCD |

A investigação não encontrou uma API oficial ou um receptor gráfico comprovado no firmware original Pro V016 que permita ao PadStage enviar o título “PadStage 37”, um framebuffer ou animações diretamente à LCD. Não é correto afirmar impossibilidade matemática de existir algum comando privado ainda desconhecido; é correto dizer que não há um caminho stock documentado ou comprovado e que os protocolos públicos encontrados dependem de suporte específico no firmware.

**Conclusão técnica atual:** com o requisito de não alterar o firmware original e de não intervir eletricamente na placa, não existe neste momento uma implementação comprovada para desenhar animações PadStage na LCD física do SMK-37 Pro V016.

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

## Critério para reconsiderar a LCD física

A transmissão física só poderá ser habilitada se ocorrer uma destas situações:
1. A M-VAVE publicar uma API de LCD oficialmente compatível com o SMK-37 Pro V016 ou uma versão posterior do firmware stock.
2. Uma análise estática reproduzível do firmware stock demonstrar um receptor gráfico existente, com framing, comandos e limites documentados.

A validação deve começar em documentação, código ou ambiente isolado de bancada; nunca por envio de pacotes desconhecidos ao teclado do usuário. Firmware alternativo, transplante de código Elite, flashing, bootloader e interposição elétrica da SPI ficam fora do escopo aprovado.

Até esse critério ser satisfeito, não declarar a LCD física como controlável pelo PadStage. A tela original deve continuar funcionando normalmente, sem qualquer alteração de firmware.

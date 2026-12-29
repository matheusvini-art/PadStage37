# Estratégia segura para a tela do SMK-37 Pro

## Objetivo

Personalizar o visual sem substituir o firmware de fábrica V016, sem gravar a memória Flash, sem alterar calibração, presets, Bluetooth, áudio ou controles internos.

## Decisão de segurança

A rota de firmware temporário em RAM está **desativada nesta branch**. A proteção existe em três camadas:

1. A ponte JavaScript/Android não inicia o carregador.
2. `PadStageRamController.start()` recusa a operação antes de enviar o SysEx que coloca o teclado no modo UBOOT/DFU.
3. `PadStageRamLoader.upload()` recusa a operação antes de abrir o USB ou emitir qualquer comando SCSI.

O código experimental permanece no histórico para auditoria, mas não deve ser usado no teclado principal.

## O que a documentação permite concluir

- O manual do SMK-37 Pro descreve a tela como área de feedback visual para configurações e modos; não documenta uma API para transferir bitmaps ou animações por MIDI.
- A tela física é um painel ST7789 de 240 × 240, controlado pelo microcontrolador através do barramento SPI da placa.
- O repositório público SMK37 OPEN V01 implementa renderização no próprio firmware e comandos SysEx para dados de projetos, timbres e samples. Não documenta um comando de desenho de imagem arbitrária. Além disso, migrar para esse firmware é uma operação de atualização/substituição, não uma sobreposição transparente ao V016 de fábrica.
- Isso não prova matematicamente que o firmware proprietário V016 não contenha algum comando privado desconhecido. Significa que não existe, nas fontes públicas verificadas, um caminho documentado e seguro para enviar imagens à tela original sem executar código no microcontrolador.

## Caminho aprovado sob a restrição de preservar o V016

Implementar um **visor complementar** no próprio PadStage37 para Android, tablet e computador:

- Renderizar os temas/animações localmente no visor do app.
- Usar os eventos MIDI normais já recebidos do teclado (notas, velocity, pads e controles) para atualizar a animação.
- Não enviar SysEx de bootloader, comandos de atualização, dados SCSI ou comandos de escrita de memória ao SMK-37.
- Deixar a tela original do teclado exatamente sob controle do firmware V016.

Esse caminho altera apenas o aplicativo externo. O SMK continua sendo um controlador/teclado original e a imagem personalizada fica no visor complementar.

## O que não será feito

- Não enviar o comando de entrada em UBOOT/MaskROM.
- Não carregar binário na SRAM do teclado.
- Não gravar nem apagar SPI-NOR/Flash.
- Não interceptar, dessoldar ou dirigir eletricamente o painel LCD original.
- Não enviar SysEx experimental para tentar adivinhar um comando de tela.

## Critérios para reabrir a hipótese da tela interna

Só considerar a tela interna se a M-VAVE documentar uma API compatível com o firmware V016 para imagens/animações, ou se uma análise independente comprovar um comando estritamente volátil e reversível. Antes de qualquer envio ao teclado, esse comando precisa ser validado fora do instrumento principal e com prova de que não entra em bootloader nem altera memória persistente.

## Fontes técnicas consultadas

- Manual do SMK-37 Pro: https://www.manualslib.com/manual/4132288/m-vave-smk-37-pro.html
- Repositório SMK37 OPEN V01: https://github.com/m-vave/smk37_open
- Mapa de hardware SMK-37 (painel ST7789/SPI): https://github.com/fm1-dev/wiki/blob/master/docs/SMK-37.md


## Nova hipótese de engenharia: ponte externa de display (sem trocar o firmware do teclado)

A hipótese é tecnicamente plausível e merece protótipo em bancada. Em vez de iniciar UBOOT, executar um novo firmware no AC791N ou escrever na Flash, uma placa externa poderia assumir **somente as linhas físicas que chegam ao ST7789**, através de um interposer com comutação de barramento.

### Topologia conceitual

```text
          SMK-37 Pro — firmware V016 original
                  AC791N / MCU
                       |
             SPI1 do display original
                       |
              [captura de alta impedância]
                       |
             [MUX / chave de barramento]
                  /             \
       caminho de fábrica       controlador externo
              |                 (MCU/FPGA)
              |                      |
              +----------+-----------+
                         |
                    ST7789V 240x240
                         |
                  memória GRAM do LCD

     Android PadStage37 -- BLE/USB separado --> controlador externo
```

### Como funcionaria

1. **Padrão seguro:** sem alimentação ou sem sessão ativa, o interposer deixa as linhas originais ligadas diretamente ao painel. O teclado inicia e funciona com o V016 como hoje.
2. **Espelhamento passivo:** em paralelo, entradas de alta impedância capturam CLK, MOSI, CS e D/C da tela, sem dirigir as linhas. O módulo decodifica comandos e gravações de pixels para manter uma cópia da última imagem original em RAM.
3. **Modo visual:** somente após um handshake explícito com o app, uma chave eletrônica isola o painel do SPI1 original e conecta o controlador externo. Esse controlador executa seu próprio driver ST7789 e desenha os temas/animações.
4. **Retorno:** ao perder energia ou heartbeat do app, o módulo não tenta reiniciar o AC791N. Ele primeiro restaura no ST7789 a última imagem original reconstruída pelo espelhamento, depois devolve as linhas ao V016. O caminho de fábrica fica como padrão elétrico.
5. **Sincronismo:** o app recebe as notas e controles pelo MIDI USB normal e encaminha eventos pequenos ao módulo visual por um canal separado (por exemplo, BLE). Os assets e animações podem ficar armazenados localmente no controlador externo; não é necessário transmitir frames brutos continuamente.

### Por que o espelhamento importa

O ST7789 mantém pixels em memória GRAM interna, então não é necessário redesenhar a tela sem parar para ela permanecer visível. Em modo SPI, a documentação do driver indica que a memória de imagem não pode simplesmente ser lida de volta pelo host; por isso, o módulo externo deve observar as gravações originais desde a inicialização e reconstruir uma cópia própria. Essa cópia permite reapresentar a última tela do firmware de fábrica após o modo visual.

### Limitações e riscos que ainda precisam ser resolvidos

- Isso não é uma solução puramente por software nem sem intervenção física. Exige abrir uma unidade de teste e instalar um interposer reversível no caminho do display, ou acessar o conector/pads sem danificar trilhas.
- A pinagem disponível aponta SPI1 do display em PB6/PB7, CS PC8 e D/C PB5, mas a captura deve ser confirmada com osciloscópio/logic analyzer e medição elétrica na revisão exata da placa.
- O mapa comunitário descreve o painel como ST7789V 240x240 e indica que não há pino de reset acessível; essa informação está marcada como análise/reconhecimento, não deve ser tratada como certeza de fábrica.
- O mesmo periférico SPI1 também atende aos LEDs WS2812 dos pads através de outro grupo de pinos. O interposer deve isolar apenas as quatro linhas que vão ao painel, sem interferir na comutação do SPI1 original para os LEDs.
- A chave deve ser fail-safe (sem energia = caminho original), com break-before-make, níveis lógicos compatíveis e nenhuma situação em que dois mestres dirijam o mesmo painel ao mesmo tempo.
- Ao retornar, a cópia do framebuffer precisa ser restaurada corretamente antes de liberar o barramento. Devemos validar janela, orientação, formato RGB565, recortes, DMA interrompido e transações de tela incompletas.
- A conexão do telefone ao módulo visual deve ser independente da conexão MIDI principal, ou usar um hub devidamente desenhado. BLE com cenas/ordens de animação é preferível a stream de imagem sem compressão.
- Ainda não sabemos a acessibilidade física ao conector do LCD, a sequência exata de comandos usada pelo V016 nem se a temporização real permite captura transparente sem alterar o sinal.

### Plano de validação sem arriscar o teclado principal

1. Implementar decoder e framebuffer em simulação, com traces SPI gravados e frames de referência.
2. Testar captura/pass-through e takeover em um módulo ST7789 de bancada, incluindo queda de energia e retorno.
3. Construir interposer para uma unidade SMK-37 de teste, mantendo o caminho normal fechado por hardware quando desenergizado.
4. Medir sinais e confirmar que USB MIDI, keys, pads, faders, wheels, LEDs, áudio e firmware V016 continuam iguais com o interposer em modo pass-through.
5. Executar vários ciclos de takeover/restore e comparar pixel a pixel a tela restaurada com a imagem original capturada.
6. Só considerar o teclado principal depois de haver uma unidade de teste, backup e plano de recuperação; não testar protótipo inicial no instrumento do usuário.

**Conclusão:** esta ponte física exclusiva do display é a melhor hipótese técnica para manter o V016 e personalizar o painel sem executar código no AC791N. Ela ainda exige engenharia reversa e hardware reversível; não é risco zero, mas evita o caminho mais perigoso de bootloader/firmware RAM e escrita de Flash.

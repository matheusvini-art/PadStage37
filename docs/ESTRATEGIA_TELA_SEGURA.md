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

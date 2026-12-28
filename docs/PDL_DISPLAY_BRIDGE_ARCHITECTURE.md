# PadStage Display Bridge — arquitetura e plano de bancada

**Alvo:** M‑VAVE SMK‑37 Pro, firmware original V016.  
**Objetivo:** adicionar animações próprias à LCD original sem regravar, substituir ou enviar comandos não documentados ao processador principal do SMK.  
**Estado:** especificação de arquitetura e protocolo host implementados; circuito, firmware embarcado e homologação física ainda não implementados.

## 1. A ideia correta

O SMK não precisa entender o protocolo PDL. O processador original não receberá os pacotes de animação do aplicativo.

A placa externa fará duas tarefas separadas:

1. **Entender o fluxo original do SMK:** observar passivamente o tráfego SPI que o processador original já envia ao controlador ST7789V, decodificando comandos e regiões de pixels para manter um framebuffer sombra atualizado.
2. **Assumir temporariamente a tela:** depois de uma sessão PDL válida, um seletor eletrônico isolará as saídas do processador original e conectará a saída SPI da placa externa ao LCD. A placa então enviará comandos ST7789V diretamente ao controlador da tela.

Assim, o firmware V016 continua executando a lógica de teclas, pads, LEDs, MIDI, áudio e sequenciador. Ele simplesmente deixa de ser o controlador elétrico do painel enquanto a placa externa estiver selecionada.

**Importante:** isso não equivale a criar uma API gráfica dentro do firmware V016. O novo protocolo é entendido pela placa externa e pelo aplicativo PadStage, não pelo processador original.

## 2. Diagrama lógico

Aplicativo PadStage
    │ USB dedicado
    ▼
Placa Display Bridge
    ├── USB PDL decoder / session watchdog
    ├── memória de framebuffer 240 × 240 RGB565
    ├── monitor SPI de alta impedância no lado do SMK
    ├── decodificador ST7789 e atualização do framebuffer sombra
    ├── gerador SPI independente para o LCD
    └── seletor eletrônico break-before-make
             ├── entrada original: SPI do SMK
             └── entrada externa: SPI da placa
                         │
                         ▼
                    LCD ST7789V original

## 3. Caminho transparente e cópia da tela

A placa deve ficar eletricamente entre o circuito original e o LCD, através de um adaptador intermediário reversível. No modo padrão, o seletor conecta diretamente o processador original ao painel.

Em paralelo, entradas de alta impedância observam CLK, MOSI, CS e D/C do lado original. O monitor precisa capturar:
- seleção de comandos e de dados através de D/C;
- limites de transação por CS;
- comandos de janela X/Y (por exemplo, 0x2A e 0x2B);
- início da escrita de pixels (0x2C);
- pixels RGB565 na ordem de bytes correta;
- inicialização e atualizações parciais do painel.

O monitor nunca deve dirigir essas quatro linhas, injetar clock ou disputar o barramento. A captura deve começar antes do primeiro desenho da tela após a inicialização, para que o framebuffer sombra não fique incompleto. A placa não poderá solicitar takeover enquanto não tiver validado uma imagem-base coerente.

Durante o modo externo, o monitor continua conectado ao lado do SMK, antes do seletor. Assim, mesmo que o firmware continue atualizando a tela que ele acredita controlar, a placa pode atualizar seu framebuffer sombra sem que o SMK consiga disputar eletricamente o LCD.

## 4. Seletor e segurança elétrica

O seletor precisa ser hardware fail-safe, não apenas uma decisão de software:
- estado sem alimentação e estado de reset devem escolher o caminho original SMK → LCD;
- as saídas SPI do SMK e da placa nunca podem ficar ligadas em paralelo;
- a troca deve ser break-before-make;
- somente CLK, MOSI, CS e D/C do LCD pertencem ao caminho comutado; GND e alimentação do painel exigem análise elétrica separada;
- o desenho final deve considerar níveis lógicos medidos, carga capacitiva, tempos de subida, integridade do sinal a 12 MHz e ESD;
- um seletor físico STOCK/BRIDGE deve poder forçar o caminho original sem depender do aplicativo;
- a alimentação da placa externa não pode retroalimentar o SMK ou o LCD;
- reset, brownout, watchdog, perda do USB e travamento do firmware da ponte devem retornar ao caminho original por lógica de hardware.

A seleção externa só é permitida após: handshake PDL, verificação da imagem-sombra, teste do controlador de tela e solicitação explícita de takeover. Não usar uma sequência MIDI de bootloader ou comandos SysEx para isso.

## 5. Sessão e devolução do painel

Fluxo proposto:
1. A placa inicia em STOCK, observa o SPI original e constrói a imagem sombra.
2. O aplicativo abre o USB dedicado da placa e envia HELLO.
3. A placa responde HELLO_ACK com versão de protocolo, tamanho de tela, formato e estado do seletor.
4. O aplicativo solicita BEGIN_SESSION; a placa aceita apenas se a imagem sombra estiver válida e o estado elétrico estiver saudável.
5. A placa alterna o seletor para BRIDGE e passa a apresentar animações/imagens recebidas pelo PDL.
6. HEARTBEAT mantém a sessão; a perda do heartbeat libera o takeover.
7. Para devolver a tela, a placa conclui a transação externa, reenvia o framebuffer sombra completo ao ST7789, espera SPI ocioso e retorna o seletor para STOCK.
8. Depois do retorno, o SMK volta a controlar o LCD com o firmware V016 sem ter recebido alteração.

O retorno precisa também ocorrer em perda de alimentação, reset, desconexão física do app, watchdog ou comando END_SESSION. O temporizador exato do heartbeat será definido em testes de bancada; o desenho deve usar uma janela curta, mas tolerante a pausas normais de USB.

## 6. Protocolo PDL V1

Formato binário little-endian para todos os campos numéricos, exceto o conteúdo RGB565, que usa bytes na ordem exigida pelo ST7789:

| Campo | Tamanho | Descrição |
|---|---:|---|
| Magic | 4 bytes | ASCII PDL1 |
| Version | 1 byte | 1 |
| Type | 1 byte | Tipo de mensagem |
| Sequence | 4 bytes | Contador de sequência |
| Session ID | 4 bytes | Identificador da sessão |
| Payload length | 2 bytes | Até 4096 bytes |
| Payload | variável | Dados do comando |
| CRC32 | 4 bytes | CRC-32/IEEE de cabeçalho + payload |

Tipos V1 reservados:
- 0x01 HELLO; 0x02 HELLO_ACK;
- 0x10 SESSION_BEGIN; 0x11 SESSION_END; 0x12 HEARTBEAT;
- 0x20 FRAME_BEGIN; 0x21 FRAME_CHUNK; 0x22 FRAME_COMMIT;
- 0x30 ANIMATION_SELECT;
- 0x40 STATUS; 0x7F ERROR.

Um framebuffer é 240 × 240 × 2 = 115.200 bytes. É dividido em blocos contíguos e numerados, com offset de 32 bits, sequência monotônica e CRC32 do quadro completo. Os blocos devem ser reordenados/rejeitados por sequência e offset; o commit só pode ser aceito quando todos os bytes estiverem presentes e o CRC do quadro coincidir.

O aplicativo já possui um codec JavaScript isolado e testes automatizados de CRC, enquadramento, integridade, ordenação e reconstrução de um framebuffer completo. Esse codec gera bytes locais para teste. Não abre USB, MIDI, SysEx ou SPI.

## 7. Estratégia de hardware a estudar

A escolha do microcontrolador não deve ser feita antes de medir o LCD e a placa de referência. Requisitos mínimos:
- interface USB Device para o link PDL;
- captura SPI síncrona com timestamp/buffer DMA ou PIO, sem perder tráfego em 12 MHz;
- SPI master independente para enviar pixels ao ST7789;
- RAM para pelo menos um framebuffer completo de 115.200 bytes, buffers de transferência e estado do decoder;
- GPIO fail-safe para controlar o seletor;
- watchdog independente e estado padrão STOCK.

A primeira placa será um adaptador de bancada para um LCD ST7789 240 × 240 separado e uma fonte de tráfego SPI simulada. Não será desenhada como uma placa pronta para instalar no SMK até termos o conector, pinagem, alimentação, níveis, forma de onda e sequenciamento de inicialização medidos numa unidade de teste separada.

## 8. Plano de validação em fases

### Fase A — software/host
- codec PDL e testes de CRC/enquadramento;
- gerador de imagem em blocos;
- simulador local de animações 240 × 240;
- teste de reconexão e timeouts em simulador.

### Fase B — bancada separada
- painel ST7789 independente, sem conexão ao SMK;
- gerar SPI do lado original com padrões completos e parciais;
- capturar e reconstruir exatamente o framebuffer sombra;
- injetar erros de CS, D/C, clock, bytes incompletos, overflow e reset;
- comparar pixel a pixel a imagem de referência;
- testar o seletor sem dois masters ativos;
- desligar a placa em cada estado e comprovar que o padrão elétrico é STOCK.

### Fase C — protótipo em hardware reserva
Somente em uma placa/teclado de teste separado, com esquema e pontos de teste confirmados, após revisão independente de integridade elétrica. Não usar o único SMK-37 do usuário como plataforma experimental.

### Fase D — homologação
- preservar teclas, MIDI, pads, RGB, knobs, faders, sustain, pitch/mod e PATCH;
- medir áudio e latência antes/durante/depois;
- testar 100 ciclos de takeover/retorno, reset, desconexão e queda de alimentação;
- aprovar somente se o caminho STOCK continuar funcionando mesmo com a ponte sem energia.

## 9. Limitações atuais

- Não há esquema completo do circuito da unidade do usuário nem pinagem/conector do LCD medidos em uma unidade reserva.
- O código aberto M-VAVE SMK37 OPEN V01 fornece referência do driver gráfico interno; não é a versão V016 nem prova de uma API USB gráfica stock.
- O aplicativo nesta etapa apenas gera e verifica mensagens PDL localmente e mostra uma prévia. Não existe placa física, firmware embarcado, transmissão USB para a placa ou takeover real do LCD.
- A tela física do SMK-37 continua sem qualquer comando enviado a ela pelo PadStage.

## Referências técnicas

- Código aberto M-VAVE SMK37 OPEN: https://github.com/m-vave/smk37_open
- Driver LCD: https://github.com/m-vave/smk37_open/blob/main/app/board/lcd.inc
- API do painel no SDK: https://github.com/m-vave/smk37_open/blob/main/sdk/include/fm1.h
- Mapeamento comunitário do LCD Pro e SPI compartilhado: https://github.com/fm1-dev/wiki/blob/master/docs/SMK-37.md
- Nota comunitária do controlador ST7789: https://github.com/fm1-dev/wiki/blob/master/docs/Display.md

Essas referências servem à engenharia de bancada; não autorizam alterações no firmware stock nem experimentação na unidade do usuário.

# PadStage Display Bridge — projeto de bancada v0.2

**Alvo futuro:** M‑VAVE SMK‑37 Pro com firmware original V016.  
**Hardware escolhido para a primeira bancada:** Raspberry Pi Pico 2 / RP2350 + painel ST7789 240×240 independente.  
**Estado:** projeto de bancada e firmware inicial; ainda não existe placa de interposição para o SMK nem integração USB no app Android.

## Decisão técnica desta etapa

O primeiro protótipo será um controlador USB independente que recebe PDL por USB CDC e anima um painel ST7789 240×240 de bancada. O Raspberry Pi RP2350 é uma boa base de laboratório porque tem 520 KB de SRAM, USB 1.1 com modo device e 12 máquinas PIO. Um framebuffer RGB565 ocupa 115.200 bytes, cabendo na SRAM com espaço restante para buffers e firmware.

Isso não torna o RP2350 automaticamente adequado à captura SPI do SMK. A captura a 12 MHz será uma fase separada, com PIO/DMA e teste de integridade por analisador lógico antes de qualquer interposição.

## Separação física obrigatória

**Bancada v0.2:**
- Pico 2 recebe energia apenas pela própria USB de bancada.
- ST7789 independente é ligado aos GPIOs do Pico 2.
- O app PadStage ainda não participa; o envio de PDL é feito por um utilitário Python via USB CDC.
- Nenhum fio, adaptador, alimentação ou sinal deve ser conectado ao SMK-37.

**O teclado do usuário não é a bancada.** Não abrir, desmontar, soldar, medir ou conectar pontas de prova nele. A próxima fase de captura só pode usar gerador SPI e painel separados. A futura integração exige uma unidade SMK reserva ou uma placa principal de teste.

## Arquitetura alvo revisada

1. **Monitor passivo:** observar CLK, MOSI, CS e D/C no lado do processador original; nunca dirigir essas linhas. O decodificador só considera transações da LCD e deve ignorar outras transações/periféricos.
2. **Framebuffer sombra:** reconstruir janelas, pixels e estado do controlador desde a inicialização do painel. Não permitir takeover se a captura começou tarde, houve overflow, perda de bytes ou estado desconhecido.
3. **Saída externa:** RP2350 gera SPI próprio para o ST7789. O app escolhe a animação; a placa renderiza localmente para evitar enviar 115 KB por quadro pela USB.
4. **Interposição apenas no ramo da LCD:** a futura seleção deve atuar nos condutores exclusivos do painel depois do ponto de derivação. Não interromper uma linha ou recurso partilhado que também seja necessário a pads, LEDs ou outro periférico. A topologia física ainda não foi confirmada.
5. **Retorno ao stock:** estado elétrico sem alimentação deve selecionar o caminho original. A seleção deve ser break-before-make e impedir dois masters ativos. Antes de retornar de modo controlado, a placa restaura o estado de registradores conhecido e o framebuffer sombra, espera o barramento ocioso e devolve o painel.

A pesquisa comunitária descreve ST7789V 240×240 e sinais SPI no lado do microcontrolador, mas isso **não é pinout do cabo flex nem esquema elétrico da placa**. O caminho físico, os pontos de derivação, a alimentação e a topologia de outros consumidores SPI precisam de confirmação independente.

## Seletor: requisito, ainda sem componente aprovado

O seletor final não será escolhido por conveniência. Ele precisa:
- ter estado STOCK quando a placa estiver desligada, em reset ou em brownout;
- isolar eletricamente o master original antes de conectar o master externo;
- ser break-before-make, sem sobreposição de masters;
- suportar a tensão lógica medida, a frequência medida e os tempos de subida reais;
- deixar todos os outros consumidores SPI do SMK conectados ao firmware original;
- não alimentar de volta o teclado ou o painel;
- ter retorno manual STOCK, independente do firmware;
- ser validado em placa de teste e com analisador lógico.

Um relé de sinal normalmente fechado e um mux de barramento com proteção de desligamento são alternativas para comparação, não uma escolha fechada. Não existe ainda esquema final nem BOM de instalação no SMK.

## Ligação da bancada v0.2

O firmware usa estes pinos no Pico 2 para um módulo ST7789 SPI de 240×240:

| Pico 2 | Sinal do módulo ST7789 |
|---|---|
| GPIO18 | SCK / CLK |
| GPIO19 | MOSI / SDA |
| GPIO17 | CS |
| GPIO16 | D/C |
| GPIO20 | RESET |
| GND | GND |

A alimentação do módulo depende da placa breakout exata. Use um módulo com lógica 3,3 V compatível e alimente-o conforme o fabricante. Não presuma que o pino VCC aceite 5 V, nem que o pino de backlight tenha resistor. Não alimente a retroiluminação diretamente por um GPIO. A configuração vertical padrão do firmware é Y offset 80; módulos diferentes podem exigir outro offset.

## USB e integração Android futura

O protótipo usa um dispositivo USB CDC separado. Para usar ao mesmo tempo o SMK (USB-MIDI) e a placa gráfica num Android com uma única porta USB-C, provavelmente será necessário um hub USB OTG compatível, com energia adequada. A aplicação Android ainda precisa de implementar enumeração CDC + MIDI simultânea, permissões e reconexão. Isso será desenvolvido apenas depois de o painel de bancada funcionar.

O protocolo de controlo envia principalmente comandos de animação; o RP2350 desenha localmente. Isso reduz o tráfego USB e evita depender de transmissão contínua de framebuffer.

## Critérios de aceitação da bancada

- Compilação cruzada do firmware RP2350 concluída.
- Testes nativos do codec C: CRC conhecido, encode/decode, rejeição de CRC inválido e comprimento inválido.
- Pico 2 enumera como USB CDC.
- Utilitário host recebe HELLO_ACK PDL válido.
- Seleção das cinco animações: Pulse, Wave, Particles, Spectrum e Aurora.
- Heartbeat perdido encerra a sessão de bancada.
- Nenhum caminho de código aciona relé, GPIO de interposição ou sinal do SMK nesta versão.

## Gatilhos que ainda bloqueiam a ponte física

1. Obter esquema ou mapear o conector/flex exato da LCD em unidade de teste reserva.
2. Medir níveis lógicos, forma de onda e frequência real.
3. Confirmar topologia da LCD e todos os outros periféricos que compartilham controlador, DMA ou sinais.
4. Implementar e validar captura SPI passiva com gerador separado, incluindo CS/D-C, janelas, pixels, resets e overflow.
5. Comparar a imagem reconstruída pixel a pixel.
6. Aprovar seletor elétrico e retorno stock em bancada.
7. Validar em placa SMK reserva.
8. Só então desenhar interposer e integrar PDL no app Android.

## Limitação que não será escondida

A bancada v0.2 faz animações em **outro painel ST7789**, não na LCD do teclado. Ela valida o controlador externo e o protocolo. Não prova pinagem, integridade do SPI no SMK, captura da tela original nem takeover. Nenhum APK pode substituir essas etapas físicas.

## Referências

- RP2350: https://www.raspberrypi.com/products/rp2350/
- Pico SDK / PIO: https://www.raspberrypi.com/documentation/pico-sdk/hardware.html
- Pico SDK stdio USB CDC: https://www.raspberrypi.com/documentation/pico-sdk/runtime.html
- ST7789V: https://dl.espressif.com/dl/schematics/LCD_ST7789.pdf
- Repositório aberto M‑VAVE (OPEN V01, não firmware stock V016): https://github.com/m-vave/smk37_open
- Mapeamento comunitário SMK‑37 (não é esquema do fabricante): https://github.com/fm1-dev/wiki/blob/master/docs/SMK-37.md


## Referência adicional: interposer FFC m-card

Foi localizada a placa comunitária **m-card** (repositório `tidelands/m-card`), concebida como uma placa intermediária FFC que passa as dez vias da LCD e faz taps de quatro sinais SPI para adicionar um leitor microSD. O princípio mecânico de pass-through e conectores FFC de 0,5 mm é útil como referência para um adaptador reversível.

**Limites importantes:**
- A m-card não controla a LCD nem faz takeover: ela só deriva sinais para uma função microSD.
- O seu mapa elétrico e as instruções de montagem descrevem a ligação J12 do FM-1. O autor menciona SMK-37, mas o encaixe físico do cabo na unidade SMK-37 ainda precisa de confirmação.
- Não se deve importar a pinagem J12 do FM-1 para o SMK-37 Pro V016 sem confirmação independente.
- A placa de ponte precisará passar todas as vias não modificadas e mudar somente as linhas realmente exclusivas da LCD. A pesquisa comunitária indica recursos SPI partilhados; é obrigatório confirmar a topologia da placa Pro antes de projetar o seletor.

Portanto, o m-card passa a ser uma **referência mecânica/arquitetural**, não um circuito pronto nem uma garantia de compatibilidade. O desenho KiCad definitivo do interposer PadStage permanece bloqueado até conhecer o cabo, orientação dos contatos, pinagem completa, tensão, e os pontos onde cada linha atende apenas ao painel.

Referência: https://github.com/tidelands/m-card (licença CC0 declarada pelo projeto).

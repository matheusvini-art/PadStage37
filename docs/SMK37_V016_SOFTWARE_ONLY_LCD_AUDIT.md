# Auditoria: controlar a LCD do SMK-37 Pro V016 somente por software

**Restrição obrigatória do projeto:** não abrir o SMK-37 Pro, não instalar adaptadores, placas, cabos internos ou componentes, não soldar, não medir sinais físicos e não regravar o firmware. A unidade deve continuar intacta com o firmware original V016.

**Objetivo:** descobrir se o aplicativo Android pode pedir ao firmware stock V016, por USB/BLE-MIDI, que desenhe imagens ou animações próprias na LCD física.

**Estado em 2026-12-28:** não foi identificado um comando host→LCD comprovado para o firmware stock V016. Não implementar nem transmitir comandos gráficos especulativos. A investigação deve continuar offline, sobre documentação e pacote oficial do firmware.

## 1. O que o firmware stock expõe

A documentação comunitária de engenharia reversa para o Pro V016 registra USB MIDI class-compliant e os identificadores/portas do dispositivo. Isso significa que o Android pode enviar mensagens MIDI normais e SysEx suportadas pelo firmware; não significa que o host tenha acesso direto às rotinas internas do processador.

Os comandos SysEx de host documentados para a aplicação stock e para o fluxo de atualização incluem:

| Finalidade | Mensagem / comportamento | Relação com a LCD |
|---|---|---|
| Consultar identidade | `F0 00 32 45 00 00 00 40 7F F7` | Responde à identidade do equipamento; não desenha pixels. |
| Entrar no fluxo de atualização | `F0 22 24 35 7F F7` | Faz o firmware stock iniciar o fluxo de atualização e reiniciar; não usar como comando gráfico. |
| SysEx do sintetizador FM | SysEx Yamaha/DX7 para solicitar ou transferir bancos e vozes | Edita/transporta dados do motor FM; não é interface de framebuffer. |
| Soft-key UBOOT | `F0 22 24 35 7D F7` | Reconhecido pelo loader/app custom descrito na documentação, não pelo app stock como comando gráfico. É relacionado ao bootloader e fica expressamente proibido no PadStage. |

A ferramenta comunitária FM-SysEx para o SMK-37 Pro identifica seu escopo como envio/recepção de bancos DX7 e vozes individuais do motor FM. O fato de aceitar hex bruto não transforma bytes arbitrários em comandos de LCD.

## 2. Como a LCD é controlada internamente

O mapeamento reverso do SMK-37 Pro descreve um painel ST7789V de 240×240. O firmware stock inicializa e desenha o painel usando o SPI1 do próprio processador:
- CLK: PB6;
- MOSI: PB7;
- CS: PC8;
- D/C: PB5;
- clock SPI aproximado: 12 MHz;
- formato de pixel: RGB565.

Esse caminho está dentro do hardware/firmware do teclado. Os pinos SPI e as funções de desenho não aparecem como uma API USB-MIDI para o aplicativo host.

O mesmo mapeamento relata uso compartilhado do SPI1 pelo painel e pela cadeia de LEDs RGB dos pads, com troca de grupo e DMA coordenada pelo firmware. Isso reforça que a tela é um periférico gerido localmente; não é prova de um canal gráfico de entrada pelo USB.

## 3. Protocolos parecidos que não resolvem o problema

### SMK37 OPEN V01

O repositório público da M-VAVE contém firmware OPEN V01 e funções internas de desenho da tela. Essas funções são chamadas dentro daquele firmware. Não constituem uma função exportada pelo firmware stock V016 para que o Android possa invocá-las por USB.

O projeto PadStage não deve tratar a presença de código de desenho em firmware alternativo como evidência de um comando host compatível com o V016.

### Screen Cast / comando 83

Há um protocolo de Screen Cast em editores de firmwares Felucca/Skiff que permite espelhar a tela do instrumento no computador. A informação disponível descreve o fluxo no sentido **teclado → host**. As notas de Skiff também delimitam o recurso Screen tab ao FM-1 e dizem que a tela do SMK-37 ainda não faz parte do cast.

Portanto, esse protocolo não demonstra um caminho **host → LCD** e não pode ser invertido por tentativa.

### Emulador de firmware

O projeto fm1-emu consegue executar firmware stock 016 do SMK-37 num modelo de SoC/LCD e permite inspecionar o que o firmware desenha. É uma ferramenta valiosa para testes offline: podemos observar se comandos MIDI conhecidos alteram estados nativos da UI e analisar a rotina de recepção. O emulador não transforma por si só o protocolo host em interface de escrita da LCD física.

## 4. Conclusão técnica atual

Com a evidência pública consultada, **não existe um caminho de software-only validado para enviar imagens ou animações arbitrárias do PadStage para a LCD do SMK-37 Pro stock V016**.

Não é correto escrever no app um emissor MIDI/SysEx com bytes inventados: o firmware precisa conter um receptor que reconheça esses bytes e chame o driver gráfico. Sem esse receptor, o aplicativo só envia mensagens que o firmware ignora ou interpreta para outra função.

Isso não prova matematicamente que não exista algum comando privado e não documentado no V016. Significa que ele ainda não foi demonstrado e não pode ser usado como base para uma entrega.

## 5. Próxima investigação permitida — inteiramente offline

1. Obter o pacote oficial SMK-37 Pro V016 a partir da página oficial da M-VAVE, sem conectar o teclado.
2. Desempacotar o `.fwsc` respeitando os 36 blocos de interleave característicos do pacote stock V016.
3. Analisar estaticamente o `app.bin` com as ferramentas JieLi/pi32v2 e Ghidra; localizar a rotina de recepção USB-MIDI/SysEx e seguir todos os dispatchers/handlers.
4. Procurar handlers que recebam payload arbitrário, comandos gráficos, buffers de pixels, textos de UI ou uma chamada de desenho associada ao tráfego do host.
5. Reproduzir as mensagens candidatas apenas no fm1-emu, com a imagem oficial stock carregada localmente, e verificar se mudam o estado da LCD emulada. Não transmitir candidatos ao teclado real.
6. Só se existir um handler real, com estrutura de pacote, validação e ACK confirmados, implementar o encoder do lado Android. O código deve validar VID/PID/modelo, versão, resposta e timeout; nunca enviar bytes não reconhecidos.

A investigação está limitada à análise estática e ao emulador. Nenhuma etapa exige que o usuário abra o teclado ou execute comandos experimentais nele.

## 6. Critério de decisão

- **Handler host→LCD encontrado e reproduzido no emulador stock V016:** implementar e testar o protocolo no PadStage, sem alterar o firmware.
- **Nenhum handler encontrado:** encerrar a hipótese de animação arbitrária por software-only nesse firmware. Não gerar APK anunciando controle da LCD.
- **Somente comandos nativos de UI encontrados:** avaliar se eles permitem uma animação limitada usando estados gráficos que já existem no firmware; não chamar isso de envio de imagem ou framebuffer livre.

## Referências consultadas

- Firmware oficial SMK-37 Pro V016: https://www.m-vave.com/download
- Engenharia reversa / hardware e USB do SMK-37: https://github.com/genkigenki/fm1-to-smk37
- Protocolo de atualização e comandos documentados: https://github.com/genkigenki/fm1-to-smk37/blob/main/docs/02-update-and-recovery.md
- Mapeamento de hardware/display/MIDI: https://github.com/genkigenki/fm1-to-smk37/blob/main/docs/01-hardware.md
- Guia comunitário SMK-37: https://github.com/fm1-dev/wiki/blob/master/docs/SMK-37.md
- Ferramenta FM-SysEx (DX7 bank/voice): https://github.com/hartaberunfairer-web/smk37_pro_midi_sysex
- Emulador SMK-37 e firmware stock 016: https://joakimeriksson.github.io/fm1-emu/smk37/
- Editor/firmware Skiff e limites do Screen tab: https://github.com/illuminus5/skiff/releases

As fontes de engenharia reversa são projetos comunitários, não documentação oficial da M-VAVE. As conclusões são qualificadas como estado da investigação, não como afirmação absoluta sobre código proprietário não documentado.


## 7. Progresso executado em 2026-12-28 (branch de pesquisa)

Os itens abaixo foram executados em CI, sempre com o pacote V016 em arquivos temporários e com o emulador. Nenhum comando gráfico foi enviado ao teclado físico.

### 7.1 Pacote de fábrica e desassemblagem

- Pacote usado: `m-vave/smk37_open/sdk/firmware/SMK37-Pro-V16.fwsc`.
- SHA-256 do pacote: `2d98ce72530e71d617384963423820536f094501299e2cfec0a8d3c3fb6bcfb0`.
- O desembrulhador verificou os 36 marcadores do formato V016 e removeu os bytes de interleave.
- SHA-256 do app.bin extraído: `0f64fbf6ffc454eea686d78cf89f35e593229765bdcf166f10a8bd714abcb09a`.
- O app foi convertido para um ELF com uma seção executável `.fw` e desassemblado com o objdump JieLi pi32v2. A listagem interna gerada tem aproximadamente 11,3 MB; ela ficou apenas no runner temporário e não foi publicada.

O reconhecimento dos endereços do SoC no binário V016 encontrou referências para:
- controlador USB em `0x11800`;
- SPI1 em `0x11D00`;
- `IOMAP_CON1` em `0x51020`;
- UART1 em `0x12100`.

Isso confirma que os endereços descritos na documentação comunitária também aparecem no executável de fábrica V016. A simples presença desses endereços ainda não demonstra uma ligação entre mensagens SysEx e a LCD.

### 7.2 Consulta USB-MIDI no emulador do firmware stock

O repositório `joakimeriksson/fm1-emu` documenta execução do firmware stock V16 a partir do pacote completo. O CI carregou o pacote V016 e enviou, somente ao USB emulado, a consulta documentada:

```
F0 00 32 45 00 00 00 40 7F F7
```

Resultado observado:
- o firmware emulado enumerou como `SMK-37 Pro`;
- a mensagem saiu pelo USB emulado;
- o firmware devolveu um quadro SysEx de resposta;
- o emulador salvou um quadro da LCD emulada.

A resposta recebida começa com `F0 00 32 45 58 01 00 40`. Após descompactar os bytes MIDI 7-bit, o payload contém o cabeçalho `00 59 11`, comprimento 27 e a identidade `SMK-37 Pro_016`, seguida de preenchimento zero. Portanto, o teste confirma **ida e volta USB-MIDI/SysEx e identificação do stock V016 em emulação**, mas não confirma controle gráfico. A consulta não solicita atualização ou gravação.

### 7.3 Alteração Android preparatória

Na branch `research/stock-v016-sysex-probe`, o Android agora:
- abre a porta MIDI de entrada apenas quando o usuário solicita a consulta;
- restringe a transmissão à identidade USB do SMK-37 Pro, não ao Bluetooth ou outros equipamentos;
- envia apenas o quadro SysEx de identidade documentado;
- escuta a resposta SysEx pela porta de saída MIDI e apresenta os bytes HEX/ASCII;
- fecha a porta temporária após a resposta, desconexão ou timeout.

O CI de Android passou em `compileDebugJavaWithJavac`, e as verificações confirmaram que o único envio MIDI implementado nessa branch é a consulta de identidade. Não foi gerado nem entregue APK de controle de LCD.

### 7.4 Estado técnico após esses testes

**Confirmado:** o aplicativo pode ser preparado para comunicação host→device por USB-MIDI; a consulta SysEx documentada produz resposta no emulador stock V016; o binário V016 contém drivers/registradores internos de USB e SPI1.

**Ainda não confirmado:** um handler SysEx no V016 que aceite dados gráficos, pixels, coordenadas ou uma solicitação de desenho; qualquer chamada entre o parser de USB-MIDI e as rotinas de desenho da LCD.

**Próximo passo:** continuar o rastreamento estático das rotinas de recepção USB/MIDI no binário V016, seguir seus dispatchers e callbacks, e verificar se algum fluxo alcança as rotinas internas que comandam SPI1/LCD. Os candidatos continuarão sendo reproduzidos apenas no emulador até haver prova suficiente para qualquer teste físico.


### 7.5 Decodificação da resposta de identidade e teste Android

A resposta recebida pelo emulador pode ser decodificada usando a compactação MIDI 7-bit. O corpo reconstruído tem 34 bytes:
- cabeçalho: `00 59 11`;
- comprimento declarado: 27;
- texto de identidade: `SMK-37 Pro_016`, seguido de preenchimento zero.

O PadStage agora possui `identity-protocol.js`, que valida a moldura SysEx, reconstrói os bytes 8-bit e interpreta modelo/versão apenas quando o cabeçalho e o comprimento correspondem ao protocolo. O teste de regressão usa a resposta observada no emulador stock V016 e também cobre cabeçalho incorreto, frame malformado e dados MIDI fora da faixa de 7 bits.

Resultado do CI Android na branch de pesquisa (run `52408614794`): sucesso nos testes Node, na verificação da única mensagem MIDI de saída permitida e na compilação ` :app:compileDebugJavaWithJavac `. A aplicação não transmite comandos gráficos e não foi gerado APK para controlar a LCD.

Essa etapa confirma identificação do modelo/firmware via USB no emulador. Ela não prova capacidade de escrever pixels na LCD.


### 7.6 Primeira observação dinâmica de candidatos

O workflow `52409468574` executou o firmware stock V016 no emulador com USB anexado e a consulta de identidade. O emulador confirmou a enumeração `SMK-37 Pro`, recebeu uma mensagem USB-OUT e devolveu mensagens USB-IN. Também registrou 491 janelas RAMWR da LCD durante os 2,5 segundos da sessão.

Porém, os três endereços de instrução inicialmente escolhidos como candidatos (`0x02009956`, `0x02011424` e `0x0202DE7C`) não foram atingidos pelos breakpoints nessa sessão. Isso significa que os endereços/hipóteses iniciais ainda não identificam pontos de execução úteis nesse cenário; não é evidência de uma chamada gráfica nem de que o comando de identidade alterou a tela.

Foi preparada uma comparação seguinte, run `52409816220`, com a mesma duração, primeiro sem SysEx e depois com a consulta de identidade, observando entradas de funções candidatas do caminho MIDI/USB e do desenho LCD. O objetivo é separar atualizações normais da interface das atualizações relacionadas à mensagem USB.


### 7.7 Comparação com o Screen Cast do projeto Skiff

Foi examinada a interface documentada em `illuminus5/skiff/web/EDITOR_PROTOCOL.md`:

- Comando `83 CAST`: inicia/interrompe o envio de registros do próprio teclado para o host. O fluxo é teclado → computador. O host mantém uma cópia da aplicação Skiff no navegador e reproduz os eventos para desenhar uma tela correspondente; o firmware não envia um framebuffer bruto para ser escrito na LCD.
- Comando `84 PANEL`: envia estados de botões/teclas/encoders para o firmware Skiff, como se os controles físicos tivessem sido acionados. Não é uma API para escrever pixels; a LCD muda porque a aplicação executa suas próprias telas nativas.
- A documentação da edição informa que o Screen tab para SMK-37 Pro requer Skiff 2.7 e que o teclado precisa primeiro estar no V016 para então instalar Skiff. Isso substitui o firmware stock, contrariando a exigência deste projeto.

Referências públicas:
- `https://github.com/illuminus5/skiff/blob/main/web/EDITOR_PROTOCOL.md`
- `https://github.com/illuminus5/skiff/blob/main/SMK37.md`
- `https://github.com/illuminus5/skiff/releases`

Conclusão: Screen Cast é uma solução de espelhamento/reconstrução da interface do firmware alternativo, não uma interface de controle gráfico da LCD disponível no V016. Não será usada como solução PadStage porque exige firmware alternativo.

### 7.8 Próxima análise dinâmica

A primeira seleção de endereços de breakpoint não foi executada no cenário do emulador; além disso, `fm1-live` não implementa o mecanismo `FM1_BREAK_PCS` do binário CLI `fm1-emu`. A abordagem foi substituída por `FM1_TPROF` do próprio `fm1-live`: comparar amostras dos PCs executados nos dois núcleos entre 1020 e 1060 ms, após a consulta enviada aos 1000 ms, contra a mesma janela sem a consulta. Essa é uma amostragem temporal e não, isoladamente, prova de chamada ou escrita de pixels.


### 7.7 Comparação dinâmica: inicialização normal vs consulta SysEx

O workflow `52409816220` executou seis pares de sessões de 2,5 s com o mesmo firmware stock V016 no emulador: uma sessão USB baseline sem mensagem enviada e outra com a consulta de identidade. Em cada par foram monitorados candidatos associados a tarefas MIDI/USB e funções de desenho.

Em todos os seis pares:
- baseline: 0 quadros USB-OUT enviados pelo host, 4 quadros USB-IN recebidos;
- consulta: 1 quadro USB-OUT do host, 5 quadros USB-IN recebidos;
- LCD: 491 janelas RAMWR tanto no baseline quanto na consulta;
- breakpoints nos seis endereços de função candidatos: 0 hits.

Interpretação limitada: a consulta de identidade acrescenta a resposta USB esperada, mas não muda a contagem de janelas de escrita da LCD nesse cenário. Isso é compatível com uma consulta de diagnóstico que não altera a tela. Os breakpoints selecionados não foram atingidos e, portanto, ainda não identificam as rotinas reais executadas pela recepção MIDI ou pelo desenho. O resultado **não prova impossibilidade** de um caminho host→LCD; apenas não encontrou um neste teste.

O CI Android mais recente da alteração de filtragem da resposta de identidade (run `52409932908`) passou. A alteração impede que um SysEx qualquer feche a sessão temporária: somente o quadro com a assinatura e o comprimento esperados da resposta stock é aceito.


### 7.9 Preparação do primeiro teste de imagem estática

A ordem funcional correta é primeiro validar **um único quadro estático** na LCD, antes de implementar animações. Até aqui, porém, nenhum quadro de imagem foi enviado: os testes USB do PadStage enviaram apenas a consulta de identidade documentada. A comparação dinâmica mais recente (workflow `52411212889`) confirmou que a consulta acrescenta um USB-OUT e uma resposta USB-IN; a LCD emulada manteve 491 janelas RAMWR tanto na sessão baseline quanto na sessão com consulta. Isso não foi um teste de imagem.

Foi feita uma verificação adicional da SDK pública oficial SMK37 OPEN V01, que é um firmware diferente do stock V016:

- `sdk/include/fm1.h` declara `fm1_screen_fill` e `fm1_screen_blit`: são APIs internas de aplicação para escrever retângulos RGB565 na LCD 240×240.
- `app/board/lcd.inc` implementa essas rotinas diretamente sobre SPI1. Isso demonstra que uma aplicação executada no firmware pode desenhar um quadro, mas não expõe por si só um comando USB/MIDI para o PadStage.
- `app/transfer.c` recebe SysEx e despacha o protocolo de transferência de projetos, presets, samples, além de MMC e dumps DX7. O despachante examinado não contém comando de blit/imagem. Esse código OPEN V01 não deve ser confundido com o binário stock V016.

Conclusão rigorosa: encontramos um **mecanismo interno de desenho** na SDK OPEN V01, mas ainda não encontramos um **handler de host→LCD** no V016 stock. Como OPEN V01 é outro firmware, a ausência de um comando no seu despachante não prova que o V016 não tenha um protocolo privado. Também não é seguro inventar um pacote SysEx e tratá-lo como protocolo válido.

Próximo gate, antes de qualquer teste físico: identificar no binário V016 um handler USB/SysEx que aceite dados de imagem (ou comandos de desenho nativos), demonstrar no emulador que um único retângulo/quad­ro altera os pixels da LCD emulada e validar confirmação/erro e limites do payload. Só então o PadStage poderá enviar o primeiro quadro estático. Nenhum pacote gráfico desconhecido será transmitido ao teclado físico.


### 7.10 Comparação real de pixels no framebuffer do emulador V016

O workflow `52412605719` terminou com sucesso e executou duas sessões do mesmo pacote de fábrica V016 no emulador:

1. sessão baseline, sem mensagem USB enviada;
2. sessão de comparação, com apenas a consulta SysEx de identidade documentada, enviada aos 1200 ms.

As duas sessões usaram `--shot 2600 --lcd-only` e `FM1_NO_PLAY=1`. O script leu os quadros PPM RGB 240×240 e comparou os valores RGB dos 57.600 pixels, não apenas a quantidade de comandos SPI/RAMWR.

**Resultado medido:**
- SHA-256 do framebuffer baseline: `79a68b60d7c6086c6bc0dea75ef3a2ee93f0f4584168f94470f57c7e744010dd`.
- SHA-256 do framebuffer após a consulta: o mesmo valor.
- Pixels alterados: **0 de 57.600 (0,000000%)**.
- Canais RGB alterados: **0**.
- Diferença absoluta média por canal: **0**.
- Janelas RAMWR: 398 na baseline e 398 na sessão de consulta.
- USB: consulta OUT observada aos 1200 ms; resposta IN observada aos 1202 ms.

O workflow anexou o artefato `smk37-v016-framebuffer-pixel-diff` (artifact ID `18097529360`), contendo os dois quadros PPM, imagem de diferença, logs USB/LCD e resumo numérico.

**Interpretação:** a consulta de identidade chega ao V016 e recebe uma resposta, mas não provoca alteração visual na LCD. A comparação confirma igualdade dos dois framebuffers nesse cenário. **Este ainda não é um teste de envio de imagem personalizada:** não há, até agora, um comando host→LCD identificado e validado no firmware V016 para transportar pixels ou pedir um desenho.

Nenhum pacote gráfico experimental foi enviado ao SMK-37 físico. O teclado permanece intocado.

**Próximo passo técnico:** rastrear no binário stock V016 o dispatcher da recepção USB-MIDI/SysEx e identificar um handler existente que encaminhe um payload de host para as rotinas da LCD. Só após encontrar esse caminho será possível construir uma mensagem de imagem fundamentada e reproduzi-la no emulador para observar uma alteração não nula no framebuffer. Não serão inventados comandos gráficos nem feitos testes físicos com bytes desconhecidos.

### 7.11 Enumeração USB exata e jacks MIDI lógicos do stock V016

O workflow `52416284886` executou o pacote oficial `SMK37-Pro-V16.fwsc` no emulador, registrou os descritores USB efetivamente emitidos pelo firmware e validou o parser dos descritores. O artefato `smk37-v016-usb-descriptor-audit` contém o JSON completo.

**Descritor de dispositivo e configuração:**
- VID:PID observado: `4353:B64B`.
- Uma configuração USB, `wTotalLength = 357` bytes.
- Cinco números de interface, todos de classes USB padrão.
- Interfaces 0 e 3: AudioControl.
- Interfaces 1 e 2: AudioStreaming, com endpoints isócronos de áudio nos alternate settings ativos.
- Interface 4: MIDIStreaming, USB MIDI 1.0.
- Na interface MIDI, o par de endpoints é `0x04 OUT` e `0x84 IN`, ambos bulk e com pacote máximo de 64 bytes.

A interface MIDI anuncia três jacks/cabos lógicos em cada direção, mapeados ao **mesmo par de endpoints bulk**. Os descritores e strings UTF-16 identificam os cabos como:
1. `SMK-37 Pro-Private` (cabo lógico 0);
2. `SMK-37 Pro-Master` (cabo lógico 1);
3. `SMK-37 Pro-MCP` (cabo lógico 2).

Portanto, são três cabos virtuais USB-MIDI dentro de uma interface MIDI, e não três conectores físicos ou três endpoints independentes. O inventário não apresentou uma interface HID ou classe específica de fabricante que pareça ser um canal gráfico separado. Isso restringe a busca a comandos aceitos pelo firmware sobre MIDI/SysEx; não prova que algum comando gráfico privado inexista nesses cabos.

### 7.12 Consulta de identidade isolada por cabo

O workflow `52416585133` e sua repetição `52416946853` enviaram somente a consulta de identidade documentada, uma vez por sessão/cabo lógico, dentro do emulador V016. Nenhum hardware físico foi conectado.

| Cabo lógico | Resposta à consulta de identidade |
|---|---|
| 0 — Private | Resposta SysEx recebida; identidade decodificada como `SMK-37 Pro_016` |
| 1 — Master | Nenhuma resposta de identidade observada nessa sessão |
| 2 — MCP | Nenhuma resposta de identidade observada nessa sessão |

A ausência de resposta a esta consulta específica nos cabos 1 e 2 não demonstra que eles não aceitem outros comandos. Também não transforma esses cabos em canais gráficos conhecidos.

### 7.13 Bloqueio de comandos de boot e atualização

Há uma divergência pública importante sobre a mensagem chamada *soft key*:

- A especificação m-bootloader documenta `F0 22 24 35 7D F7` como comando para entrar no modo de download/bootloader.
- A documentação `fm1-to-smk37` diz que esse comando é entendido pelo app/loader Felucca/SLOOP, não pelo app stock, e usa o loader customizado como etapa separada.
- A wiki de desenvolvimento marca expressamente o comportamento do stock V016 como **disputado** e cita o primeiro cabo “Private” como possível caminho para essa ação.

Por risco de reinicialização em modo de boot/download, o PadStage **não enviará nem testará** essa mensagem em nenhum cabo. O comando de entrada em atualização `F0 22 24 35 7F F7` também permanece bloqueado. Esta investigação usa apenas a consulta de identidade de leitura, no emulador.

Referências para a divergência e o risco:
- https://github.com/jvitkauskas/m-bootloader/blob/main/docs/SPEC.md
- https://fm1-dev.github.io/wiki/Open-Questions.html
- https://github.com/genkigenki/fm1-to-smk37/blob/main/docs/02-update-and-recovery.md

**Conclusão desta etapa:** não apareceu um endpoint USB separado para gráficos. O cabo Private é o único dos três em que a consulta documentada de identidade respondeu na emulação, mas isso ainda não é um receptor de imagem. A investigação seguinte é rastrear, por execução seletiva no emulador, quais instruções do V016 processam essa consulta e se algum caminho existente pode aceitar dados de desenho. Não será inferido nem testado um formato SysEx a partir dos nomes dos cabos.

### 7.14 Rastreamento dinâmico direcionado do caminho USB no V016

O workflow `52417951097` terminou com sucesso. A compilação do `fm1-live` instrumentado passou, e quatro sessões foram executadas com o mesmo pacote stock V016: baseline sem mensagem, depois uma sessão por cabo lógico (Private, Master e MCP), usando exclusivamente a consulta de identidade documentada. O artefato `smk37-v016-targeted-usb-trace` contém os logs sanitizados e os perfis de PCs dos quatro cenários.

**Resultado do transporte:**
- Baseline: 0 mensagens USB-OUT e 0 USB-IN durante a sessão de referência.
- Private/cabo 0: 1 USB-OUT e 1 USB-IN; resposta de identidade `SMK-37 Pro_016`.
- Master/cabo 1: 1 USB-OUT e 0 USB-IN.
- MCP/cabo 2: 1 USB-OUT e 0 USB-IN.

**Resultado do rastreamento seletivo:** sete ocorrências selecionadas foram registradas em cada sessão. Os pontos selecionados nas regiões candidatas de USB/MIDI e LCD também aparecem no baseline sem consulta. Assim, esta captura não isolou um handler que só execute ao receber a mensagem, nem demonstrou um fluxo de bytes de SysEx chegando às rotinas de desenho. Os valores de registradores em alguns pontos variaram entre as sessões, mas isso, sem interpretação validada da função e do estado, não é evidência suficiente de passagem do payload para o framebuffer.

A captura também não mostra qualquer alteração de pixels causada pela consulta de identidade; o teste de comparação real de framebuffer da seção 7.10 já havia medido diferença zero nessa consulta.

**Conclusão:** o rastreamento dinâmico funcionou como ferramenta, mas o resultado funcional continua inconclusivo para host→LCD. Não apareceu um handler de imagem, um protocolo gráfico, nem um primeiro quadro personalizado validado. O próximo trabalho é melhorar a atribuição de limites de função e mapear os perfis de execução para os blocos estáticos do V016, com atenção a chamadas indiretas, tabelas de callbacks e referências ao dispatcher `midi_route`. Nenhuma mensagem de boot, atualização ou escrita gráfica especulativa foi enviada ao teclado físico.


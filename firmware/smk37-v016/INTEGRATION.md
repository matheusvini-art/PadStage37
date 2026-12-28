# Cinco animações na LCD física — M-VAVE SMK-37 Pro V016

O PadStage inclui cinco animações RGB565 para a LCD física 240×240 do SMK-37 Pro:

1. **Pulse** — círculos e pulsos centrais reagem à nota e à velocity.
2. **Wave** — forma de onda animada e influenciada pela nota.
3. **Particles** — partículas determinísticas em movimento.
4. **Spectrum** — barras espectrais com altura relacionada à velocity.
5. **Aurora** — faixas luminosas animadas.

O motor gráfico é C99 puro, sem alocação dinâmica e sem chamadas no caminho de áudio. A área animada ocupa o centro do display (240×144); o cabeçalho mostra o modo e a faixa inferior oferece a saída pelo botão HOME. As transferências continuam usando o pintor por bandas DMA já existente no firmware.

## Comunicação PadStage → teclado

O app envia um MIDI Control Change reservado:

- Status: `0xBF` (CC, canal MIDI 16).
- Controller: `119`.
- Valores `0` a `4`: Pulse, Wave, Particles, Spectrum e Aurora.
- Valor `127`: sair da animação e retornar à interface normal.

O firmware consome essa mensagem antes do roteador de instrumentos e MIDI Thru. Ela não é enviada ao sintetizador, não altera knobs/faders e não mexe na fila de áudio. Notas recebidas e notas físicas do próprio SMK atualizam a reação visual. A atualização do LCD ocorre na thread de tela, não na callback MIDI.

Depois de compor e enviar todas as faixas de tela pela rotina DMA, o firmware compatível responde com **CC118 no canal 16** (`0xBF`, controller 118), usando o valor aplicado (0–4) ou 127 para a interface original. O app só mostra a LCD como confirmada quando recebe essa resposta. Uma gravação MIDI bem-sucedida do CC119 na porta USB não prova que os pixels mudaram.

## Base de firmware e limitação importante

A integração alvo é o repositório oficial aberto da M‑VAVE: [m-vave/smk37_open](https://github.com/m-vave/smk37_open), que contém o driver real da LCD, o processamento das teclas e o ambiente de build do SMK-37 Pro/Elite.

**Isto modifica o firmware OPEN, que é um firmware alternativo completo. Não é um patch que possa ser aplicado diretamente ao binário de fábrica V016 nem uma extensão transparente sobre o firmware original.** Embora a base OPEN implemente teclado, pads, faders, knobs, rodas, MIDI/BLE e instrumentos, não é possível prometer equivalência exata a todos os recursos e dados do firmware de fábrica. Não grave este firmware sem decidir conscientemente pela migração e conferir o procedimento oficial de retorno ao V016.

O app sozinho não consegue desenhar na LCD de um teclado com firmware de fábrica que não implemente o comando CC reservado. O painel no app é a interface de controle; o firmware compatível é quem efetivamente desenha a animação.

## Aplicar ao código-fonte OPEN

1. Obtenha o código oficial `m-vave/smk37_open` e use o alvo **Pro**, não Elite.
2. A partir da raiz deste repositório PadStage, execute:

```sh
python3 firmware/smk37-v016/apply-to-smk37-open.py /caminho/para/smk37_open
```

O patcher verifica âncoras únicas e interrompe sem gravar firmware se a estrutura não corresponder. Revise o diff. O módulo `lcd_animation.c` e o cabeçalho são copiados para `app/`; `screen.c` integra o desenho e o evento das teclas; `midi_router.c` consome o CC reservado.

A compilação final exige o SDK e a toolchain oficiais correspondentes ao firmware OPEN. O CI baixa a árvore upstream `m-vave/smk37_open`, aplica o patch em uma cópia descartável e verifica as âncoras reais de `screen.c`/`midi_router.c`; isso valida a integração de fonte, não substitui a compilação para a placa. O ambiente de desenvolvimento deste repositório não dispõe da toolchain JieLi/Windows nem executou a compilação completa de firmware nesta etapa.

## Testes

Rode os testes do motor em host:

```sh
firmware/smk37-v016/tests/run-lcd-animation-tests.sh
python3 firmware/smk37-v016/tests/test_apply_to_smk37_open.py
```

O primeiro verifica as cinco animações, quadros variáveis, limites do retângulo e área 240×144. O segundo testa a aplicação do patcher a uma fixture com as âncoras de integração. CI aprovado não equivale a build para a placa nem a teste visual no teclado físico.

## Estado de segurança

- Nenhum arquivo de firmware é gravado por estes scripts.
- Nenhum pacote `.fwsc` é gerado por esta integração.
- Não altere bootloader, calibração ou memória de usuário por tentativa.
- Não instale o firmware OPEN até a build oficial completa passar e você ter um procedimento de retorno V016 verificado.
- A validação final deve ser feita no SMK-37 Pro V016 físico, verificando as cinco animações, teclas simultâneas, velocity, knobs, pads, sustain, pitch bend, MIDI Thru e retorno HOME.

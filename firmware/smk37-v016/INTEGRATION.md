# Integração das animações na LCD — SMK-37 Pro V016

Primeira implementação embarcada em C99 puro para uma faixa gráfica de 240×36 pixels. Não depende de Android, Web MIDI, heap ou chamadas de áudio.

## Cinco modos
1. Pulse — pulso central e barra de velocity.
2. Wave — forma de onda de 30 colunas.
3. Particles — partículas determinísticas de baixo custo.
4. Spectrum — 20 barras reativas.
5. Aurora — faixas horizontais animadas.

## Integração no template fm1-base / hello-smk37
O módulo ainda precisa ser ligado ao app de firmware que será compilado para o SMK-37 Pro. O template de referência usa `cv_begin`, `cv_rect`, `cv_blit`, `cv_text`, `app_frame()` e canvas lógico 240×240.

- Adicionar `lcd_animation.c` ao unity/build do app.
- Manter estado da animação na UI, nunca no callback de áudio.
- Chamar `ps37_lcd_anim_render()` somente na rotina de desenho.
- Converter cada retângulo RGB565 para a cor da camada gráfica e desenhar em faixa dedicada.
- Atualizar a cada 33–66 ms enquanto ativa ou com nota pressionada; fora disso, redesenhar somente em eventos.
- Sem alocação dinâmica nem loops sem limite.

**Seleção implementada no patcher:** o botão GLOBE percorre Pulse → Wave → Particles → Spectrum → Aurora. A escolha usa o primeiro byte reservado (`rsv[0]`) do registro de configurações já existente; REC grava a configuração pelo mecanismo normal do template. O patcher valida a faixa antes de carregar o valor. O desenho animado ocupa o cabeçalho, mantendo a grade de pads, o monitor de teclas e os outros controles do template. A atualização é limitada a aproximadamente 30 FPS enquanto uma tecla permanece pressionada.

## Aplicar ao template de firmware
Com uma cópia limpa de `hello-smk37` baseada no mesmo código de referência, execute a partir da raiz deste repositório:

```sh
python3 firmware/smk37-v016/apply-to-hello-smk37.py /caminho/para/hello-smk37
```

O patcher falha sem modificar `app.c` se algum ponto de integração não corresponder exatamente. Depois revise o diff e compile o template completo. O módulo C é incluído pela unidade de compilação existente, sem alterar `fm1.toml`.

## Testes
Execute `firmware/smk37-v016/tests/run-lcd-animation-tests.sh`. Os testes verificam os cinco modos, limites, dimensões e limite de retângulos. Não substituem build com SDK JieLi/fm1-base, simulador de placa nem homologação física.

## Segurança e estado
- Não é firmware `.fwsc` e não deve ser gravado no SMK-37 nesta forma.
- Não altera bootloader, flash, calibração, pareamento ou configurações.
- O template público `hello-smk37` declara que ainda não foi executado em teclado físico.
- Antes de integrar/gerar firmware: compilar template completo, validar cenário host, obter duas leituras idênticas do backup integral e demonstrar restauração para V016 original.

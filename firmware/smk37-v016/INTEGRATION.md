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

**Seleção:** enumeração e nomes estão definidos. A ação física para alternar os modos deve ser conectada a um controle reservado no layout final. Nenhuma função original foi sequestrada nesta etapa. Persistência só deve ser adicionada após confirmar o formato do registro V016.

## Testes
Execute `firmware/smk37-v016/tests/run-lcd-animation-tests.sh`. Os testes verificam os cinco modos, limites, dimensões e limite de retângulos. Não substituem build com SDK JieLi/fm1-base, simulador de placa nem homologação física.

## Segurança e estado
- Não é firmware `.fwsc` e não deve ser gravado no SMK-37 nesta forma.
- Não altera bootloader, flash, calibração, pareamento ou configurações.
- O template público `hello-smk37` declara que ainda não foi executado em teclado físico.
- Antes de integrar/gerar firmware: compilar template completo, validar cenário host, obter duas leituras idênticas do backup integral e demonstrar restauração para V016 original.

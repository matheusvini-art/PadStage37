# Teclado virtual — experiência de execução

## Especificação implementada

- Extensão de 37 notas, de C3 a C6.
- 22 teclas brancas e 15 teclas pretas.
- Geometria baseada na sequência cromática, sem duplicar teclas pretas.
- Pressão contínua por toque/ponteiro e teclado físico do computador.
- Liberação da nota no pointerup, pointercancel, perda de captura e perda de foco do teclado.
- Realce visual das notas recebidas do SMK37.
- Indicação acessível da nota e do estado pressionado.
- Área horizontalmente rolável em telas estreitas; largura integral em telas maiores.

## Interação

- A primeira interação solicita/retoma o motor de áudio e então dispara a nota.
- A tecla permanece pressionada enquanto o ponteiro ou tecla de computador estiver pressionado.
- O som usa a mesma função `keyNote` e o mesmo motor de áudio das teclas físicas MIDI.
- A velocidade de toque da tela é fixa em 0,84 nesta versão; não há medição de pressão real padronizada entre aparelhos.

## Testes automatizados

`scripts/virtual-keyboard-tests.mjs` verifica:
- 37 notas no intervalo C3–C6;
- 22 teclas brancas e 15 pretas;
- posições esperadas das teclas pretas;
- sequência sem notas duplicadas ou ausentes;
- presença de eventos de toque e realce MIDI.

## Limites ainda pendentes

A responsividade visual precisa ser revisada em aparelhos físicos de diferentes larguras e densidades. O toque com múltiplos dedos, a troca de foco e a latência da tela devem ser testados em celulares e tablets reais.

# SMK-37 Pro V016 — pesquisa e plano da LCD personalizada

**Status:** pesquisa inicial documentada; nenhuma alteração de firmware foi gravada no teclado.
**Hardware informado pelo proprietário:** M-VAVE SMK-37 Pro com firmware original V016.
**Repositório:** PadStage 37. Esta pesquisa fica em branch isolada e não altera `main` nem o APK Android v20.

## Objetivo

Desenvolver uma interface própria para a LCD física do SMK-37 Pro, com identidade visual PadStage 37, animações discretas e feedback em tempo real dos controles. O aplicativo Android e a LCD embarcada são componentes diferentes: a interface da LCD precisa executar no firmware do próprio teclado.

## Evidências encontradas

### 1. Base comunitária específica para V016

O repositório público [anilalperoner/hello-smk37](https://github.com/anilalperoner/hello-smk37) descreve um firmware inicial para SMK-37 Pro que exige o firmware original V016 como ponto de partida. O código lê 37 teclas, 18 botões, 8 encoders, 16 pads, 4 faders e rodas; o desenho da tela fica em `app/app.c`, na função `draw()`.

A implementação usa primitivas gráficas como `cv_begin`, `cv_rect`, `cv_text` e `cv_blit`; o ciclo de interface fica em `app_frame()`. O código desenha uma área de 240 × 240 pixels. Isso é evidência da área gráfica usada pelo projeto de referência, não uma medição independente do painel físico.

**Limitação crítica:** o README do próprio projeto declara que a versão 0.1 foi testada no computador/simulador e em testes de imagem de flash, mas ainda não foi executada em um SMK-37 Pro físico. Portanto, ela é uma referência de código, não uma firmware validada em hardware.

### 2. Firmware e recuperação

A página oficial de downloads da M-VAVE lista o firmware SMK-37 Pro V016. O repositório comunitário `hello-smk37` orienta fazer backup integral da flash antes de qualquer instalação e descreve áreas de memória que o pacote escreve e áreas que pretende preservar.

Isso não prova que a instalação ou a recuperação funcionará no teclado específico do usuário. Antes de qualquer gravação, será obrigatório:
- obter um dump integral da flash do próprio equipamento;
- repetir a leitura e comparar os hashes para comprovar consistência;
- identificar e guardar separadamente calibração, pareamento e dados persistentes;
- validar o pacote e o mapa de memória para o modelo **Pro**, nunca usar pacote Elite;
- demonstrar um procedimento de retorno ao V016 original;
- não gravar nada enquanto a restauração não estiver tecnicamente demonstrada.

### 3. Separação de responsabilidades

- **PadStage 37 Android:** áudio, biblioteca de timbres, edição e configuração.
- **Firmware do SMK-37:** leitura dos controles, desenho da LCD, animações e LEDs embarcados quando suportados.
- **Comunicação entre os dois:** só será adicionada se existir um protocolo comprovado e seguro. MIDI comum não deve ser tratado como canal de desenho da LCD.

## Direção de UX da LCD

Interface de alto contraste, legível na pequena tela, com textos curtos e hierarquia clara. Evitar telas cheias, animações contínuas pesadas ou qualquer efeito que atrase a leitura dos controles.

### Telas propostas

1. **Performance / Home**
   - nome do projeto e estado de conexão;
   - timbre/camada ativa quando a origem do dado estiver definida;
   - medidores simples de nível e indicadores de sustain/pitch/mod;
   - animação de inicialização curta e não bloqueante.

2. **Instrumento**
   - nome e categoria do timbre;
   - camada principal e camada secundária;
   - indicação compacta de transposição e oitava.

3. **Pads**
   - grade de 4 × 4;
   - cor por pad, brilho temporário no acionamento e barra/valor de velocity;
   - estado de latch claramente distinto do acionamento momentâneo.

4. **Controles**
   - K1–K8, F1–F4, pitch e mod;
   - valor atual e nome do parâmetro apenas quando o mapeamento estiver confirmado;
   - feedback de movimento sem alterar o comportamento original silenciosamente.

5. **Sistema / Diagnóstico**
   - firmware e estado USB/MIDI;
   - bateria, quando a leitura for confiável;
   - avisos curtos e códigos de erro úteis.

## Estratégia de animação

- Animações acionadas por eventos: tecla pressionada, pad acionado, knob girado, troca de página e splash.
- Taxa inicial de projeto conservadora (meta de 15–30 atualizações visuais/s, sujeita a medição no hardware).
- Redesenho parcial quando suportado; evitar redesenhar toda a tela sem necessidade.
- Nenhuma espera, alocação pesada ou operação gráfica demorada no caminho de áudio.
- Prioridade absoluta para leitura de teclas/controles e áudio; se houver carga excessiva, reduzir ou suspender animações.
- Todas as animações devem ter estado final estável e opção de movimento reduzido.

## Plano de engenharia e gates

### Gate 0 — segurança e proveniência
- confirmar modelo Pro e V016;
- estudar licença MPL-2.0 do `hello-smk37` e licenças das dependências antes de reutilizar código;
- mapear exatamente as diferenças entre firmware original V016 e o alvo de desenvolvimento;
- não misturar arquivos de firmware Pro e Elite.

### Gate 1 — reprodução sem hardware
- compilar o projeto de referência em ambiente isolado;
- executar testes automatizados e simulador;
- gerar imagens das telas para revisão de UX;
- implementar primeiro o layout estático do PadStage 37 e validar limites de memória/CPU.

### Gate 2 — validação de segurança
- backup integral real do teclado, duas leituras idênticas e hashes;
- validar restauração do V016 e integridade do pacote antes de considerar qualquer flash;
- documentar plano de recuperação passo a passo.

### Gate 3 — bancada física controlada
- somente após Gate 2;
- testar boot, LCD, botões, teclas, pads, encoders, faders, rodas, USB MIDI, áudio e consumo;
- testar reinicialização, bateria baixa e recuperação;
- interromper se qualquer função de fábrica ou calibração for perdida.

### Gate 4 — animações e integração PadStage
- habilitar animações progressivamente após estabilidade da tela estática;
- testar latência de entrada e áudio com animações ligadas/desligadas;
- só então definir o protocolo de sincronização com o app Android.

## Restrições atuais

- Nenhum firmware foi construído ou instalado para o usuário.
- Nenhum teste físico foi realizado no SMK-37 Pro do usuário.
- Não há prova de que todas as funções do firmware de fábrica possam ser preservadas em um firmware alternativo.
- Não assumir que a LCD possa ser atualizada por USB MIDI a partir do Android.
- Não gerar um APK Android como se isso modificasse a LCD física.
- Não anunciar a interface como pronta/comercial até os gates físicos e de recuperação passarem.

## Referências técnicas

- [M-VAVE — página oficial SMK-37 Pro e downloads](https://www.m-vave.com/product?id=smk-37-pro)
- [M-VAVE — downloads e firmware V016](https://www.m-vave.com/download)
- [hello-smk37 — template de firmware, MPL-2.0](https://github.com/anilalperoner/hello-smk37)
- [hello-smk37 — controles](https://github.com/anilalperoner/hello-smk37/blob/main/CONTROLS.md)
- [SMK37 OPEN — firmware V01 e workbench oficial](https://github.com/m-vave/smk37_open)

---
Última atualização: 2026-12-28.

# LCD do SMK-37 Pro — compatibilidade e preservação do firmware V016

## Resultado técnico

O PadStage contém um motor gráfico RGB565 com cinco estilos (Pulse, Wave, Particles, Spectrum e Aurora). Esse motor foi integrado como experimento de código-fonte na base **SMK37 OPEN**, que é um firmware alternativo. Ele **não é uma extensão do firmware original V016** e não pode ser aplicado ao binário de fábrica como se fosse um recurso do aplicativo.

O requisito deste projeto é preservar integralmente o firmware original do teclado. Por isso, a versão Android em modo stock-safe **não abre portas MIDI de entrada do SMK para enviar comandos de LCD, não envia CC119 e não tenta alterar a tela física**. O usuário pode guardar uma preferência de estilo no PadStage, mas ela não é transmitida ao instrumento.

## Por que o USB-MIDI não basta

A documentação técnica pública disponível descreve a LCD do SMK-37 como um painel ST7789 de 240×240, ligado diretamente ao processador por SPI. O USB-C do teclado expõe funções USB-MIDI/USB-Audio; não há uma API gráfica pública documentada para transportar quadros, pixels ou animações até a tela stock.

A referência pública de MIDI para o firmware original documenta mensagens de instrumento e SysEx de vozes/parâmetros, mas não um protocolo de framebuffer ou de desenho da LCD. O comando CC119 utilizado no antigo experimento pertence ao firmware personalizado do projeto OPEN; não é um comando confirmado no firmware original V016.

## Caminhos possíveis sem substituir o firmware original

1. **API oficial da M-VAVE:** seria o caminho correto. Até a pesquisa registrada nesta etapa, não foi localizada documentação ou confirmação de uma API de tela para o V016.
2. **Interposição física SPI:** em teoria, uma placa externa poderia isolar os sinais SPI da LCD e dirigir o painel enquanto estivesse ativa, devolvendo as linhas ao processador original quando desligada. Isso exige abrir o teclado e intervir nas conexões da placa/tela. Ainda não existe esquema validado, protótipo testado, análise de integridade de sinal ou prova de retorno seguro para esta unidade. Portanto, não é seguro instalar ou testar no teclado do usuário.
3. **Firmware alternativo:** permite integrar o renderizador ao processador, mas substitui o firmware original e contraria o requisito de preservação. Não faz parte desta solução.

## Critérios de segurança adotados no PadStage

- Não enviar CC119, SysEx de atualização ou comandos experimentais à LCD stock.
- Não abrir portas MIDI host-to-device apenas para tentar controlar o visor.
- Não escrever na memória flash, bootloader, calibração ou área de usuário do SMK-37.
- Ao conectar/desconectar USB, deixar a LCD sob o controle normal do firmware original.
- Bloquear a compilação Android caso o caminho experimental de transmissão customizada da LCD seja reintroduzido.
- Só retomar a função física quando houver API oficial documentada ou um protótipo externo SPI validado em bancada, com retorno fail-safe e teste em hardware separado.

## Escopo do renderizador OPEN

Os arquivos C em `firmware/smk37-v016/lcd_animation.c` e `lcd_animation.h` são componentes de renderização para a integração experimental com a árvore de código-fonte `m-vave/smk37_open`. Os testes de host verificam o cálculo de quadros e limites geométricos; eles não certificam a compatibilidade com o firmware de fábrica, não geram um pacote de atualização e não provam funcionamento na LCD física.

**Não instalar firmware OPEN nem qualquer pacote de atualização como parte desta etapa.**

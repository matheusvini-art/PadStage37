# PadStage 37 — organização da interface responsiva

## Objetivo

A interface usa uma única implementação para celulares compactos, celulares padrão/grandes, dobráveis, tablets e janelas em paisagem. O layout é escolhido automaticamente pelo viewport disponível, orientação e proporção da janela; não depende de uma lista fixa de marcas ou modelos.

## Matriz de layout

| Perfil detectado | Largura lógica do viewport | Comportamento principal |
|---|---:|---|
| Celular compacto | 320–359 CSS px | K1–K8 em duas colunas, pads maiores em duas colunas, ações do cabeçalho empilhadas e navegação compacta |
| Celular padrão/grande | 360–599 CSS px | K1–K8 em quatro colunas, faders em faixa compacta, pads em quatro colunas e páginas em uma coluna |
| Tablet retrato / dobrável aberto | 600–839 CSS px | páginas de conteúdo em duas colunas, controles K em quatro colunas e performance empilhada |
| Tablet paisagem / desktop | 840 CSS px ou mais | cabeçalho horizontal, K1–K8 em uma faixa, faders e pads lado a lado |
| Paisagem com pouca altura | até 540 CSS px de altura | cabeçalho e navegação reduzidos, sem retirar as ações de performance |
| Telefone alto (20:9 ou mais estreito) | proporção retrato de 9:19 ou mais estreita | margens laterais e cabeçalho compactos |

Os valores são faixas de layout, não uma promessa de compatibilidade física. O viewport lógico de cada WebView pode variar com a escala do sistema e com janelas divididas; por isso, os estilos usam limites fluidos e devem continuar corretos quando a tela muda de orientação.

## Divisão de responsabilidades

- `index.html`: estrutura inicial, metadados do viewport e ordem de carregamento.
- `ui.css`: identidade visual, tokens, componentes e estilos das páginas.
- `styles/responsive.css`: somente regras de adaptação por largura, altura, orientação, proporção e área segura.
- `ui.js`: navegação entre Tocar, Pads, Mixer, Músicas e Ajustes, componentes compartilhados e teclado virtual.
- `app.js`, `bridge.js`, `native-audio.js` e os módulos auxiliares existentes: lógica de performance, áudio, MIDI e comunicação com Android. O redesign não move nem reescreve essas rotinas.

A separação preserva a ordem dos scripts clássicos que o pipeline Android espera. Não duplicar funções de áudio/MIDI dentro de arquivos de apresentação.

## Regras de UX

1. Uma tela por vez, com título e descrição no contexto de navegação.
2. Nenhuma função pode desaparecer do produto: controles podem ficar fora de uma página quando não pertencem àquela tarefa, desde que continuem disponíveis na página de contexto correta.
3. Os controles precisam ter espaço para toque, texto legível, foco visível e largura mínima previsível.
4. Nenhum painel pode impor largura fixa maior que a área disponível, exceto o teclado musical horizontal, que permanece em uma área de rolagem própria para preservar o tamanho físico das teclas.
5. Cabeçalho, conteúdo, diálogos e navegação respeitam as áreas seguras do Android.
6. Girar ou redimensionar o aparelho reaplica automaticamente as regras CSS, sem reiniciar o áudio ou a conexão MIDI.
7. A preferência de orientação fica em Ajustes: Automática, Vertical ou Horizontal. A escolha fica salva localmente e a ponte Android aplica o bloqueio sem reiniciar a Activity.
8. Os atalhos de performance são divididos em grupos de Execução e Controles de palco. Ícones da navegação têm dimensões reservadas e seus rótulos permanecem legíveis; nenhuma função depende apenas do desenho do ícone.
9. A página Pads prioriza pads de disparo, pads contínuos e entrada MIDI. Teclado virtual, knobs, faders e atalhos gerais ficam na página Tocar, sem remoção de recursos do produto.
10. O cache offline inclui o manifesto PWA e somente intercepta requisições GET da própria origem; ao atualizar, remove apenas caches com prefixo `padstage-`.

## Verificação antes de homologar

- Inspecionar em 320×720, 360×800, 390×844, 430×932 e 560×900.
- Inspecionar tablets em 600×960, 768×1024, 1024×768 e 1280×800.
- Inspecionar paisagem curta em 800×360 e 915×412.
- Em cada perfil, navegar pelas cinco páginas, abrir diálogos, tocar cada pad, mover faders/knobs, operar MIDI Learn, testar o teclado virtual, o mixer e o repertório.
- Repetir a inspeção no WebView Android real. Visualização em navegador desktop não comprova comportamento de inset/teclado nem dimensionamento do WebView no dispositivo.

A alteração de CSS deve ser considerada aprovada apenas após o workflow compilar o APK e os testes físicos de cada aparelho de referência serem registrados.


## Orientação da tela

O modo Automático respeita a rotação permitida pelo aparelho. Os modos Vertical e Horizontal aplicam uma preferência nativa do Android, armazenada nas preferências locais do app. Alterar a orientação não altera configurações de áudio, MIDI ou repertório. O modo automático deve ser restaurado ao selecionar novamente Automática.

Os layouts vertical e horizontal mantêm os mesmos grupos e páginas; apenas a disposição, o número de colunas, a altura da navegação e o espaço reservado aos controles mudam. Ícones SVG têm largura/altura fixas e não encolhem para ceder lugar aos rótulos.


## Organização por tarefa

A página **Tocar** concentra a superfície de performance: teclado virtual, oito controles K, faders de camadas, pads de disparo e atalhos de execução. A página **Pads** apresenta somente os controles diretamente relacionados à edição e disparo de pads, timbres contínuos e entrada MIDI. Os mesmos componentes continuam no aplicativo; a navegação apenas evita repetir controles que pertencem a outra tarefa.


## Acabamento visual comercial

A linguagem visual mantém o grafite e o âmbar do PadStage 37, com superfícies em camadas, bordas discretas, tipografia mais clara e estados de interação consistentes. A tela Tocar ganha hierarquia para controles K1–K8, camadas e instrumentos; Pads recebe maior ênfase de toque e estados de disparo; Mixer apresenta canais verticais com leitura de nível e ações Mute/Solo; Repertório e Ajustes usam o mesmo padrão de cartões e campos. Em telas estreitas, ações de repertório quebram em novas linhas, sem desaparecer.

## Camada visual de UX — v17

Esta etapa é exclusivamente de apresentação: os arquivos de aplicação, os handlers e as rotinas de áudio/MIDI não foram alterados.

1. **Primeiros passos:** o tutorial existente recebe hierarquia visual por etapas numeradas, cartões de leitura rápida e ação principal destacada.
2. **Feedback de estado:** os indicadores já existentes de conexão MIDI e áudio passam a distinguir visualmente estados conectado, pronto, desligado e erro, com cor, contraste e forma consistentes.
3. **Modo palco:** a classe visual já usada pelo modo palco recebe ênfase no console e nos pads; os controles continuam disponíveis. O bloqueio de edição também ganha uma aparência mais clara.
4. **Acessibilidade visual:** foco de teclado mais evidente, alvos de toque coerentes, controles deslizantes com melhor leitura, contraste e suporte a cores forçadas.
5. **Estados de tela:** estilos para avisos, áreas vazias e carregamento, além de mensagens visuais neutras nos contêineres de pads/mixer/repertório quando estiverem vazios.

A adaptação dos diálogos acompanha celular compacto, orientação paisagem e telas maiores. Não foram adicionados passos obrigatórios, novas confirmações, temporizadores, eventos, campos ou comportamentos. A homologação visual final ainda exige abrir o APK em aparelhos reais.

## Refinamento da identidade visual — v18

Esta etapa entrega cinco melhorias estritamente visuais. Não foram criados novos botões, seletores, preferências, eventos ou comportamentos.

1. **Perfis visuais automáticos:** layouts Estúdio (telas largas), Compacto (celulares) e Palco (modo palco já existente), com densidade e áreas de destaque adaptadas por CSS.
2. **Painéis modulares:** cartões, controles K, faders, pads, teclado virtual e ferramentas seguem uma linguagem comum de superfícies, bordas e hierarquia visual. A organização existente foi preservada; não há arrastar, ocultar ou reordenar painéis nesta etapa.
3. **Tema e contraste:** tokens de cor centralizados e variação de alto contraste quando solicitada pelo sistema operacional. Grafite e âmbar continuam sendo a identidade padrão.
4. **Microinterações:** respostas visuais leves para pads, controles selecionados, navegação e foco; respeitam a preferência por movimento reduzido.
5. **Identidade de marca:** novo desenho coordenado do ícone PWA/Android, monograma no cabeçalho, tela de abertura e cores do manifesto.

As variações Estúdio/Compacto são automáticas por dimensão e capacidade de entrada. O perfil Palco usa somente a classe visual já definida pela função de palco. Nenhuma função musical ou lógica de áudio/MIDI foi modificada.


## Correções da auditoria visual — v19

A inspeção renderizada encontrou excesso de largura causado pelo modelo content-box, uma composição de duas colunas estreita no celular e uma abertura sem posicionamento de sobreposição. As correções aplicadas foram:

1. Reset global de `box-sizing: border-box`, remoção da margem padrão do navegador e largura máxima coerente para o conteúdo.
2. No perfil de celular, faders e pads da tela **Tocar** passam a ocupar linhas separadas, com largura limitada ao painel. Tablet e desktop preservam adaptação por viewport.
3. A tela de abertura volta a ser uma camada fixa, centralizada, não interativa e com encerramento visual automático; respeita movimento reduzido.
4. Rótulos, controles K, pads e navegação receberam limites tipográficos mínimos para evitar compressão excessiva nos aparelhos estreitos.
5. Os tokens principais de âmbar acompanham a cor de tema que já existia no seletor. A regra fixa que forçava duas colunas na tela Tocar foi removida; os breakpoints ficam centralizados em `styles/responsive.css`.

### Verificação visual em navegador

O build-fonte foi renderizado em Chromium com os módulos locais carregados. Foram conferidos 320×720, 390×844, 768×1024 e 1280×800, incluindo as cinco páginas. A largura do documento permaneceu igual à largura do viewport em todos os quatro tamanhos testados; os painéis de Tocar empilharam no celular e ficaram lado a lado na tela ampla. A abertura passou a ficar oculta após a animação inicial e a cor escolhida atualizou os tokens de tema.

Esses testes de navegador são uma verificação visual complementar. A homologação final ainda depende do WebView Android em aparelhos físicos, nas duas orientações, com o SMK37 conectado.


## Revisão estrutural de UX — v20

Esta revisão foi motivada por problemas de leitura, densidade e separação entre entradas e saídas. O objetivo é facilitar a identificação da função de cada área antes de qualquer ajuste musical.

### Organização das cinco telas
- **Conexões persistentes:** Entrada MIDI e saída de áudio aparecem em cartões distintos, com estado próprio; ativação de áudio e bloqueio de controles ficam em uma área de ações.
- **Tocar:** sessão e BPM, teclado virtual, controles K, camadas/faders, pads e ações auxiliares recebem hierarquia e espaçamento próprios.
- **Pads:** ações Banco, Aprender MIDI e Editar deixam o título e passam para uma barra de ferramentas. Timbre dos pads contínuos ganha rótulo próprio.
- **Mixer:** canais de volume, Mute/Solo e monitor de saída são apresentados em áreas independentes; cada canal mostra seu percentual atual.
- **Músicas:** Repertório passa para o início da tela. Andamento, seleção da música, gravação, parada de emergência e ferramentas de palco ficam separados por tarefa.
- **Ajustes:** teclado, saída/equalização, efeitos, loop, aparência, orientação e ajuda são grupos identificáveis. Campos e arquivos ficam abaixo de seus rótulos, com altura e espaçamento consistentes.

### Regras visuais
- Escala comum de espaçamento de 6, 10, 14, 18, 24 e 32 px.
- Cabeçalhos com títulos de leitura normal, descrições curtas e menos texto em caixa alta.
- Campos com rótulo acima do controle; áreas de arquivo e seletores com largura total.
- Alvos de toque de pelo menos 40–44 px para ações importantes.
- Dois níveis de painéis: cartão da página e subpainel da tarefa.
- Navegação inferior mantém rótulos e ícones legíveis em celular.

### Preservação
Nenhuma função musical foi removida. Os mesmos elementos e controles são movidos para agrupamentos mais claros, preservando seus IDs e handlers. Não foram alteradas rotinas de áudio, MIDI, samples, gravação, repertório ou persistência. A alteração de leitura do Mixer apenas reflete em texto o valor que os controles já possuem.

A validação inclui a compilação Android, quality gates estáticos e renderização das cinco telas em celular, tablet e desktop. A aprovação visual definitiva ainda requer o teste do WebView em aparelhos físicos.


## Consolidação e revisão final da experiência v20

A estrutura do produto foi reorganizada para reduzir a carga de leitura e deixar explícito o caminho do sinal:

- **Conexão:** o cartão de entrada MIDI mostra o controlador e seu estado; o cartão de saída apresenta o estado do áudio e o seletor de rota disponível; ativação e bloqueio ficam juntos nas ações do sistema.
- **Tocar:** cabeçalho da sessão, teclado, oito controles K, faders e pads são separados por nível de importância.
- **Pads:** banco, aprendizado MIDI e edição ficam numa barra própria; timbre contínuo tem rótulo independente.
- **Mixer:** canais e percentuais, comandos Mute/Solo e medidor de saída são agrupados em blocos independentes.
- **Músicas:** repertório, andamento, música atual, gravação, parada de emergência, loop, navegação e backup recebem painéis separados.
- **Ajustes:** teclado, saída/equalização, efeitos, loop, aparência, tela, orientação e suporte têm agrupamentos com rótulos próprios.

A escala de espaçamento usa tokens comuns, as descrições estão separadas dos controles e os rótulos dos campos passam a ser elementos visíveis acima das entradas. Os handlers existentes dos controles são preservados; o botão de bloqueio não recebe uma ação substituta durante a reorganização.

A camada responsiva foi consolidada para reduzir regras concorrentes e manter breakpoints explícitos para celulares estreitos/padrão, tablets, desktop, proporções altas e paisagem curta. Os quality gates incluem verificações de agrupamento visual, rótulos, perfis e preservação do handler de bloqueio.


### Separação dos estados de sinal

A entrada MIDI e a saída de áudio mantêm estados independentes. O cartão MIDI apresenta somente o estado do controlador e das mensagens recebidas. O cartão de áudio apresenta desligado, ativo ou falha, e o nome de rota disponível fica exposto como descrição acessível. Uma falha de áudio não altera mais o texto da entrada MIDI. Isso evita que a pessoa confunda ausência de controlador com falha de saída de áudio.


A publicação dos estados Web MIDI também foi alinhada ao cartão de entrada: a ausência de teclado é descrita como “Nenhum controlador MIDI conectado” e uma falha de acesso é descrita como “MIDI indisponível neste navegador”. As mensagens de erro/estado do áudio não substituem mais esse texto; aparecem exclusivamente no indicador de saída.

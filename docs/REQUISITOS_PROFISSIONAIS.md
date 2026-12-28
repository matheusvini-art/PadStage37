# PadStage 37 — Requisitos profissionais e critérios de aceitação

**Documento:** PRD + plano de validação  
**Versão de requisitos:** v18  
**Produto:** Android para M-Vave SMK37, com execução local/offline e áudio no celular/tablet  
**Objetivo:** transformar o projeto em um instrumento de palco confiável, distribuível e comercializável.

> Este documento define o que precisa ser entregue e como provar que foi entregue. Um item só deve ser marcado como concluído depois de teste reproduzível. Compilar o APK não comprova funcionamento físico, latência ou estabilidade.

## 1. Princípios do produto

1. A prioridade é tocar sem falhas: áudio, MIDI, reconexão e resposta ao vivo vêm antes de efeitos visuais.
2. O SMK37 continua sendo o controlador físico. O aplicativo complementa o teclado e não deve bloquear as funções próprias do instrumento.
3. O áudio é gerado localmente no celular/tablet. A execução básica não deve depender de internet, conta ou servidor.
4. A interface precisa ser consistente em celular e tablet, adaptando densidade e disposição sem esconder funções essenciais.
5. Não remover recursos existentes sem registrar a razão, o impacto e uma alternativa.
6. Não incluir marcas, samples, imagens, código ou presets de terceiros sem licença explícita para uso comercial.

## 2. Requisitos funcionais

### 2.1 Áudio e motor de som — prioridade P0

- Motor de áudio contínuo, com inicialização explícita, retomada após suspensão e recuperação após desconexão/reconexão USB.
- Rota selecionável e identificada: alto-falante do dispositivo, fone com fio detectado e USB Audio quando o Android realmente expuser um dispositivo de saída compatível.
- Separar claramente MIDI USB de USB Audio. O fato de o SMK37 aparecer como MIDI não prova que a P2 dele seja uma saída de áudio USB.
- Mensagem clara quando a rota solicitada não existir ou não puder ser aberta; nunca indicar que o som está saindo pela P2 sem confirmar a rota efetiva.
- Piano principal ligado por padrão; camadas de strings, órgão, synth lead e demais timbres com volume independente.
- Polifonia mínima de referência: 32 vozes simultâneas, incluindo notas sustentadas, pads e eventos de bateria.
- Controle de envelope, velocity, sustain e liberação de notas; evitar notas presas ao desconectar o teclado ou acionar “Parar tudo”.
- Mixer com master, bateria, pads/teclado, delay, reverb e ambiência; EQ de três bandas quando implementado no motor; prevenção/aviso de clipping.
- Troca de som sem congelamento, bipes inesperados, silêncio ou corte abrupto da sessão.
- Meta de latência ponta a ponta: P95 de até 20 ms no conjunto de aparelhos homologados, medida por loopback externo. É uma meta de homologação, não uma garantia universal do Android.
- Meta de estabilidade: sessão contínua de 30 minutos sem underruns audíveis, travamentos ou perda de notas; registrar contadores de underrun quando a API oferecer essa informação.

### 2.2 MIDI e integração com o SMK37 — prioridade P0

- Detectar conexão, abertura, remoção e reconexão do dispositivo MIDI sem exigir reiniciar o app.
- Tratar corretamente Note On, Note Off, velocity zero como Note Off, Control Change, Program Change, Pitch Bend, Channel Pressure e Polyphonic Aftertouch quando enviados pelo teclado.
- Preservar canal MIDI e permitir escolher canal de entrada; canal 10 pode ser reservado para pads quando ativado.
- Mapear sustain, pitch bend, modulação, knobs/CCs e controles físicos disponíveis; não assumir um número de CC fixo sem uma etapa de MIDI Learn.
- MIDI Learn com indicação visual do controle aguardado, timeout/cancelamento e prevenção de dois controles com o mesmo CC quando isso causar conflito.
- Na remoção do dispositivo, liberar todas as notas pendentes, fechar portas/dispositivos e atualizar o estado visual.
- Exibir nome do dispositivo conectado e estado real da conexão; tratar mais de um dispositivo sem misturar entradas.

### 2.3 Teclado, camadas e controles — prioridade P0/P1

- Teclado virtual com geometria musical correta, oitavas coerentes, teclas brancas/pretas sem duplicação e realce de tecla pressionada.
- Transpose, oitava, sustain, sensibilidade de velocity e velocity fixa configurável.
- Quatro faders físicos/virtuais com MIDI Learn, valor numérico legível e associação persistente a camadas ou parâmetros.
- Oito controles K1–K8 com MIDI Learn, indicação do CC, função atribuída, valor atual e ajuste virtual acessível por toque.
- Piano principal ligado por padrão; strings, órgão, synth lead e demais camadas começam desligadas para evitar som inesperado.
- Mudanças de timbre não devem interromper outras camadas ou notas que ainda estejam em execução.

### 2.4 Pads e sons de palco — prioridade P1

- Oito pads por banco, dois bancos, com resposta visual imediata e opção de MIDI Learn.
- Editor de pad: nome, cor, som, volume, afinação, panorama, EQ básico e sample importado.
- Kits internos originais: acústico, 808, percussão e worship; o conteúdo final deve ter licença comercial documentada.
- Hat fechado deve interromper o hat aberto quando configurado como kit realista.
- Pads contínuos com seleção de timbre, tom e acordes; arpejador e detector de tonalidade devem ter indicação de confiança e não alterar a música automaticamente.
- Pads de worship devem priorizar transições, risers, pratos e texturas de palco, sem imitar gravações comerciais não licenciadas.

### 2.5 Mixer, palco e repertório — prioridade P1

- Mixer por seção, medidores, aviso de clipping e comandos de mute/solo sem alterar o valor salvo do usuário.
- Delay sincronizado ao BPM, repetições controláveis, reverb/ambiência com parâmetros compreensíveis.
- BPM, tap tempo, metrônomo, luz de compasso e cronômetro.
- Looper quantizado em 1/2/4 compassos, com iniciar, parar, limpar e desfazer; gravação deve manter BPM e grade consistentes.
- Gravação de áudio com nome do arquivo, local de salvamento claro e confirmação em caso de falha.
- Modo palco mantém a tela acordada, simplifica a navegação e oferece bloqueio contra toques acidentais; “Parar tudo” deve permanecer acessível.
- Músicas/sets salvam tonalidade, BPM, timbres, volumes, pads, mapeamentos e observações; autosave, busca, ordenação, renomear, duplicar, excluir com confirmação, anterior/próxima, backup e restauração.
- Backup deve incluir configurações e samples importados, validar integridade antes de substituir dados e não sobrescrever o estado atual em caso de arquivo inválido.

### 2.6 Diagnóstico, ajuda e privacidade — prioridade P1

- Tela de diagnóstico com estado MIDI, mensagens recebidas, saídas de áudio disponíveis, rota realmente ativa, teste de som, nível de sinal e reinício seguro do motor.
- Relatório de erro exportável, sem incluir dados pessoais ou conteúdo musical por padrão.
- Tutorial inicial curto, ajuda contextual, identificação da versão e instruções de conexão.
- Política de privacidade real e revisada pela empresa antes da distribuição; não usar um texto genérico como política final.
- A permissão de internet deve ser desnecessária para a experiência básica offline. Bibliotecas e WebView devem carregar os arquivos locais empacotados.
- Arquivos externos devem usar o seletor seguro do Android. Não executar HTML/JavaScript importado como código do app.

## 3. Requisitos de experiência e interface

- Linguagem visual premium, grafite/escuro com acento âmbar, contraste suficiente e hierarquia consistente.
- Navegação principal: **Tocar, Pads, Mixer, Músicas e Ajustes**.
- Tela Tocar prioriza conexão/saída, música/BPM, controles rápidos, faders e pads; informação essencial deve ficar visível sem rolagem em paisagem nos aparelhos homologados.
- Celular e tablet compartilham componentes e linguagem visual, mas usam layouts responsivos próprios.
- Alvos de toque recomendados de pelo menos 48 dp; controles deslizantes e botões não podem ficar sobrepostos.
- Estado visual de conexão, MIDI Learn, gravação, metrônomo, mute/solo, clipping e modo palco deve ser inequívoco.
- Nenhuma ação destrutiva sem confirmação e possibilidade de recuperação quando tecnicamente possível.
- Acessibilidade básica: descrição de controles, foco visível, texto redimensionável sem corte e informação não transmitida apenas por cor.

## 4. Requisitos não funcionais

| ID | Critério | Aceitação |
|---|---|---|
| NF-01 | Latência | P95 ≤ 20 ms em aparelhos homologados, com método externo documentado. |
| NF-02 | Polifonia | 32 vozes simultâneas sem corte audível no perfil homologado. |
| NF-03 | Estabilidade | 30 min de uso contínuo sem crash, travamento ou perda de áudio. |
| NF-04 | Recuperação | Remover e reconectar USB sem reiniciar o app; liberar notas presas. |
| NF-05 | Interface | 60 fps como meta de navegação/animações em aparelhos de referência; sem flicker. |
| NF-06 | Dados | Backup exportado restaura sets, configurações e samples sem corrupção. |
| NF-07 | Offline | Fluxo principal funciona em modo avião após instalação. |
| NF-08 | Compatibilidade | Matriz de testes registrada para celular/tablet e versões Android homologadas. |
| NF-09 | Segurança | Sem permissões desnecessárias, endpoints ocultos ou coleta não informada. |
| NF-10 | Build | CI compila, valida scripts, executa análise estática e publica artefato identificável. |

## 5. Matriz mínima de homologação física

Executar e registrar cada cenário nos aparelhos reais que a empresa pretende suportar:

1. Abrir app sem teclado; iniciar áudio; tocar notas virtuais; parar e reiniciar o motor.
2. Conectar SMK37; confirmar nome/estado; testar notas, velocity, sustain, pitch bend, modulação e CC.
3. Testar cada fader e K1–K8 por MIDI Learn; fechar/reabrir app e confirmar persistência.
4. Tocar acordes e 32 vozes; disparar pads e camadas ao mesmo tempo; observar clipping e underruns.
5. Alternar alto-falante, P2 do dispositivo e USB Audio quando disponível; confirmar a rota efetiva.
6. Desconectar/reconectar USB durante nota sustentada; confirmar silêncio seguro e retomada.
7. Usar delay, reverb, ambiência, metrônomo, looper e gravação em sessão de 30 minutos.
8. Criar, duplicar, renomear, excluir, exportar e restaurar sets; testar backup inválido.
9. Girar a tela, alternar celular/tablet, entrar/sair do modo palco, bloquear/desbloquear tela e receber interrupção do sistema.
10. Ativar modo avião e confirmar que tocar, pads, mixer, sets e diagnóstico básico continuam funcionando.

Cada teste deve registrar: modelo do aparelho, versão Android, versão do app, modelo/cabo/hub USB, rota de áudio, resultado, logs e evidência. Latência deve ser medida; não pode ser estimada “no ouvido” e anunciada como resultado técnico.

## 6. Portões de lançamento

- **P0 — protótipo utilizável:** áudio e MIDI básicos estáveis, reconexão, notas sem travamento, saída identificada corretamente e build reproduzível.
- **P1 — piloto comercial:** controles físicos homologados, pads/mixer/repertório testados, backup confiável, diagnósticos, documentação, privacidade revisada e APK release assinado.
- **P2 — distribuição ampla:** matriz maior de aparelhos, monitoramento de crash consentido, processo de atualização/rollback, política de suporte, termos/licenças e aprovação de marca/conteúdo da empresa.

Não liberar como “pronto para venda” enquanto qualquer item P0 estiver sem evidência.

## 7. Achados da auditoria da versão-base v11

- O workflow reconstrói o projeto a partir de um pacote-fonte arquivado v10 e depois reaplica alguns arquivos da raiz. A auditoria deve considerar o projeto reconstruído que realmente entra na compilação.
- A documentação do repositório descreve a v10 enquanto o workflow publica v11.
- A regex usada para alterar versionName contém escape duplicado; precisa ser corrigida e validada no arquivo final.
- O CSS de customização contém duas sequências literais \\n que precisam ser convertidas em quebras de linha reais.
- A compilação v11 concluiu com sucesso, mas isso prova apenas que o pacote compilou. Não há evidência automática de teste físico do SMK37, latência, P2/USB Audio ou sessão prolongada.
- A configuração encontrada em targetSdk 34 é insuficiente para novos envios à Google Play a partir de 31/08/2026, que exigem API 36 ou superior. Antes de elevar o target, migrar AGP/Gradle e testar os comportamentos Android 16, incluindo insets/edge-to-edge.

## 8. Referências técnicas a considerar

- Android AudioTrack low latency: https://developer.android.com/reference/android/media/AudioTrack
- Android Oboe: https://developer.android.com/games/sdk/oboe
- Android MIDI: https://developer.android.com/reference/android/media/midi/package-summary
- Google Play — target API: https://support.google.com/googleplay/android-developer/answer/11926878
- Android Gradle Plugin — compatibilidade por API: https://developer.android.com/build/releases/about-agp

## 9. Correções introduzidas na v13

A automação de build aplica e valida estas proteções no código reconstruído que é compilado:

- WebView: desativa acesso direto a arquivos e conteúdo; desativa acesso de URLs file:// a outros arquivos/origens; bloqueia conteúdo misto e abertura automática de janelas.
- Navegação: permite páginas apenas no domínio HTTPS local do WebViewAssetLoader e bloqueia navegação principal para outras origens.
- MIDI: após abertura assíncrona, confirma que o dispositivo ainda está conectado e que a solicitação de conexão continua válida; fecha o dispositivo se ele tiver sido removido durante a abertura.
- Desconexão MIDI: envia parada global às vozes para evitar notas sustentadas presas quando o controlador é removido.
- Áudio: cada thread de renderização fica vinculada à instância AudioTrack que a criou, para não escrever numa nova rota após reinicialização.
- Áudio: escrita com retorno zero consecutivo gera falha controlada em vez de loop ocupado infinito.
- Encerramento de áudio: invalida a instância antiga, pausa/esvazia/interrompe a saída e aguarda a thread antes de liberar o recurso.

Essas proteções melhoram os cenários estáticos e o tratamento de estados, mas ainda precisam ser exercitadas em aparelhos reais. O portão P0 não está fechado até a homologação física.

## 10. Pendências de lançamento

- Migrar compileSdk/targetSdk para API 36 ou superior com AGP/Gradle compatíveis e teste completo de edge-to-edge.
- Avaliar Oboe/AAudio em aparelho real para latência e comparar com AudioTrack; não trocar o motor sem ensaio A/B e sem confirmar compatibilidade.
- Testar sample rate nativo do dispositivo/rota e o ajuste de buffers por modelo.
- Acrescentar testes automatizados de protocolo MIDI (Note On/Off, running status, velocity zero, CC, pitch bend e aftertouch), ciclo de vida do áudio e validação de backup.
- Completar testes de acessibilidade, dimensionamento e layouts em pelo menos um celular e um tablet reais.
- Configurar assinatura release privada e gerar pacote release; não distribuir o APK debug.
- Revisar licenças, termos, política de privacidade, nome e identidade visual com a empresa responsável.

## 11. Melhorias de experiência entregues na v14

A interface foi reorganizada para operar como console de palco, mantendo as funções existentes:
- Cabeçalho compacto com marca, estado de conexão, seletor de saída e ação para iniciar áudio.
- Console Tocar com identificação da sessão atual, BPM e navegação entre músicas.
- Controles K1–K8 no mesmo contexto, mostrando função selecionada, valor atual, ajuste virtual e acionamento de MIDI Learn.
- Faders com nome de camada, seleção de instrumento, valor percentual, controle de nível e MIDI Learn juntos.
- Pads de disparo com maior área útil; tela Pads separa os controles de execução dos pads contínuos e das opções de canal.
- Mixer, Músicas e Ajustes com navegação principal consistente.
- Identidade visual original e unificada entre splash screen, ícone Android e interface.
- Labels padrão de pads/mixer localizados para português brasileiro.
- Acessibilidade básica nos controles virtuais, foco visível, status anunciado e suporte a movimento reduzido.
- Correção da colisão de identificador entre a tela do console e o botão do looper, para preservar o comando de tocar/parar loop.

## 12. Verificações necessárias após a v14

- Revisar a tela Tocar em celular compacto, tablet e paisagem; confirmar que todos os quatro faders e oito controles são utilizáveis sem rolagem excessiva.
- Conferir que o MIDI Learn de cada K/fader persiste após fechar e reabrir o app.
- Tocar, pausar e limpar loop pelo botão principal e pelo atalho no console; confirmar que o botão de loop continua distinto do container da tela.
- Confirmar que seletor de camada e controles K não desaparecem ao alternar abas.
- Validar manualmente a apresentação do status MIDI e da saída de áudio nos cenários conectado, aguardando, USB removido e volume zero.
- Fazer inspeção visual no Android WebView real: a renderização Chromium de desktop não substitui validação do WebView/Android.

## 13. Melhorias funcionais e de navegação v15

- Navegação principal com ícones vetoriais inline, rótulos e estado acessível da aba selecionada.
- Contexto de tela com título e descrição atualizados por aba.
- Indicadores separados de conexão MIDI e estado/rota de áudio.
- Atalhos de palco para modo palco, edição de pads, MIDI Learn e parada global.
- Ajuste de layout da área de trabalho para as telas Pads, Mixer, Músicas e Ajustes.
- Repertório com filtro de busca, seleção, reordenação, renomear, duplicar, excluir e anotações.
- Painel de configuração do teclado organizado separadamente da área de performance.
- Helper de criação de botões acrescentado ao script adicional, que anteriormente chamava btn() sem definição e interrompia a montagem da tela de repertório/configurações/diagnóstico.
- Grafo de áudio expõe o nó de feedback do delay e o compressor de saída para que os ajustes de EQ/delay/reverb não tentem usar AudioNodes inexistentes.
- O CI valida a presença dessas dependências antes de compilar.

## 14. Critérios de aprovação visual v15

- Verificar se o status MIDI e o status de áudio não se confundem quando o teclado está desconectado, o áudio está ativo ou a rota USB foi removida.
- Navegar pelas cinco abas e confirmar o título/contexto correto, ícone ativo e retorno visual de toque.
- Em Pads, confirmar que os pads contínuos e a opção de canal MIDI aparecem sem controles vazios duplicados.
- Em Músicas, confirmar busca, notas, reordenação, renomear, duplicar e excluir.
- Em Ajustes, confirmar que configurações de split, transpose, curva de velocity, EQ, delay, reverb, mono e diagnóstico abrem sem erro.
- Em Mixer, confirmar que os controles de nível, mute/solo, medidor e efeitos respondem.
- Em celular compacto, confirmar que nenhum controle crítico fica escondido atrás da navegação inferior; em tablet/paisagem, confirmar espaçamento e leitura à distância.
- Confirmar funcionamento das funções em modo avião, sem dependência de bibliotecas externas.

**Observação de qualidade:** aprovação do workflow comprova integridade estática e compilação. Não comprova qualidade tímbrica, toque expressivo, latência ponta a ponta ou estabilidade do Android em equipamento real.

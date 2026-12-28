# Especificação de arquitetura — PadStage 37 dedicado ao M‑VAVE SMK‑37 Pro

**Status:** especificação técnica inicial baseada no manual oficial do SMK‑37 Pro e no repositório público SMK37 OPEN V01.  
**Código do aplicativo:** ainda não alterado por esta especificação.  
**Regra:** nenhum comportamento MIDI configurável será tratado como número fixo sem captura no hardware real.

## 1. Objetivo e limite do produto

O PadStage 37 será um instrumento virtual complementar, dedicado ao **M‑VAVE SMK‑37 Pro**. Não será uma DAW genérica nem um controlador MIDI universal com um tema visual específico.

O SMK‑37 Pro permanece responsável por suas teclas, pads, encoders, faders, rodas, pedal, botões, bancos e firmware. O PadStage recebe e interpreta os eventos do equipamento, produz áudio no dispositivo Android e apresenta uma interface própria de performance. Recursos adicionais (biblioteca de instrumentos, camadas, bateria, samples, efeitos, mixer, presets e animações) pertencem ao PadStage e não devem exigir alteração do firmware de fábrica.

**Compatibilidade inicial:** SMK‑37 Pro. SMK‑37 Elite, MKE‑P37 ou outros controladores não serão declarados compatíveis sem um perfil e uma rodada de testes separados.

**Firmware de referência:** M‑VAVE SMK‑37 Pro V016, publicado em 12/08/2026. O usuário confirmou que essa é a versão instalada em sua unidade em 28/12/2026. Não inferir firmware a partir da enumeração USB.

## 2. Evidências e distinção entre o que é conhecido e o que falta medir

### 2.1 Documentação oficial do produto

O manual oficial descreve:
- 37 teclas sensíveis à velocidade;
- 16 pads RGB sensíveis à velocidade e aftertouch;
- oito encoders rotativos de 360°;
- quatro faders físicos, expansíveis para oito funções com Fader Bank;
- Knob Bank para funções K9–K16;
- Pad Bank (Knob Bank + Fader Bank) para funções de pads 17–32;
- rodas Pitch e Mod, pedal Sustain/Expression, tela e botões dedicados;
- Patch/som FM DX7 interno, arpejador, Note Repeat, Scale, Chord, parâmetros, FX e sequenciador;
- MIDI Suite para personalizar mensagens MIDI de knobs, pads e faders.

Manual: https://mvave.com.br/downloads/manuais-mvave/pdf/midi/004-smk-37-pro.pdf  
Produto e downloads oficiais: https://www.m-vave.com/product?id=smk-37-pro  
Firmware/downloads: https://www.m-vave.com/download

### 2.2 Repositório público do fabricante

O repositório M‑VAVE `smk37_open` contém o firmware/app aberto V01 e drivers de hardware do SMK‑37 Pro/Elite. Ele é uma referência útil para entender a estrutura de leitura das teclas, matriz dos encoders, pads, pressão, faders, rodas, display e LEDs.

Repositório: https://github.com/m-vave/smk37_open  
README técnico: https://github.com/m-vave/smk37_open/blob/main/README.md

**Limite de uso:** o código aberto V01 não é prova de que o firmware de fábrica V016 envia exatamente as mesmas mensagens. A implementação do PadStage não deve copiar código do fabricante; usamos essas informações para compreender a arquitetura e definir testes. O README do fabricante contém condições de licença específicas para APP, SDK, binários e redistribuição.

### 2.3 Classificação de evidência

- **Documentado:** descrito no manual ou na página oficial do produto.
- **Referência de firmware:** observado no código público SMK37 OPEN V01; confirmar em V016.
- **Configurável:** pode variar conforme o perfil/preset salvo no MIDI Suite.
- **Pendente de captura:** precisa ser registrado no teclado físico antes de virar regra fixa do software.

## 3. Mapa físico e comportamento esperado

### 3.1 Teclas (37)

**Documentado:** 37 teclas com velocidade; canal de teclado ajustável de 1 a 16 no menu Globe. O manual ilustra CH1 como padrão.

**Contrato PadStage:**
- tratar Note On com velocidade real e Note Off explícito;
- normalizar Note On com velocidade zero como Note Off;
- guardar a origem, canal, nota e identidade da voz até a liberação;
- não iniciar uma segunda voz duplicada para o mesmo evento;
- atualizar a tecla correspondente na interface virtual;
- mudar a janela de 37 teclas apenas quando a nota recebida estiver fora do intervalo visível;
- preservar oitava/transposição do SMK, sem aplicar transposição duplicada;
- ao desconectar, executar liberação segura das notas pertencentes somente àquela origem MIDI.

**Pendente:** capturar os 37 pitches, velocidade em diferentes curvas e comportamento do Octave +/- no firmware instalado.

### 3.2 Pads físicos 1–16 e banco lógico 17–32

**Documentado:** 16 pads RGB, velocity-sensitive e aftertouch. Pressionar Knob Bank e Fader Bank simultaneamente seleciona o banco lógico 17–32.

**Implicação:** há 16 superfícies físicas, mas até 32 destinos lógicos selecionáveis por banco. O modelo de dados do PadStage deve separar:
- índice físico (1–16);
- banco lógico (A/B, 0/1);
- slot lógico (1–32);
- nota/canal/mensagem MIDI efetivamente recebida;
- som, sample, cor, ganho, afinação, panorama e parâmetros específicos do slot.

**Contrato PadStage:**
- manter 32 slots lógicos configuráveis, exibindo 16 controles físicos por vez no layout correspondente;
- não confundir o banco físico do SMK com a paginação visual do aplicativo;
- uma pressão no pad inicia a voz; a liberação encerra ou libera a cauda conforme o tipo do som;
- aftertouch altera um parâmetro definido no perfil do pad, sem disparar outra nota;
- animações do app devem refletir Note On/Off e pressão disponível;
- uma animação individual de pressão só será atribuída a um pad quando o protocolo permitir identificar aquele pad. Se o dispositivo enviar channel aftertouch agregado, o app não deve inventar pressão independente para vários pads simultâneos.

**Referência de firmware V01:** o scanner possui 16 sensores de pad e caminhos separados para evento de pad/velocidade e pressão. O código de controle V01 agrega a pressão ativa dos pads por canal e envia Channel Pressure (status 0xD0) no canal original. Isso pode impedir a identificação inequívoca da pressão de cada pad quando vários estão pressionados no mesmo canal. Confirmar a mensagem exata na unidade V016.

### 3.3 Encoders K1–K8 e banco K9–K16

**Documentado:** oito encoders infinitos de 360°. Knob Bank alterna para K9–K16. O MIDI Suite permite configurar cada encoder para CC, Pitch ou Aftertouch.

**Contrato PadStage:**
- armazenar 16 atribuições lógicas, com banco e encoder físico separados;
- associar mapeamento por origem do dispositivo, banco, canal, tipo de mensagem e número CC (quando aplicável);
- suportar CC absoluto e relativo; o modo deve vir de configuração explícita ou ser classificado com movimentos repetidos, nunca por uma única mensagem;
- para relativo, interpretar apenas deltas documentados/confirmados (por exemplo, convenções comuns 1/2 e 126/127 não serão presumidas sem captura);
- aplicar suavização apenas ao parâmetro de destino, sem atrasar o fluxo MIDI de notas;
- bloquear Pitch Bend/Aftertouch durante MIDI Learn de volume/efeitos e manter Note On/Off intactos;
- não produzir som de teste, apito ou frequência de oscilador quando o usuário gira um encoder em modo Learn;
- não associar um evento de Pitch/Aftertouch a volume, BPM ou ganho;
- exibir valor e nome do destino em tempo real e persistir a configuração por preset.

**Pendente:** obter dumps MIDI de cada K no MIDI Suite em CC, Pitch e Aftertouch, nos dois bancos; identificar se os eventos de troca de banco chegam ao host e com qual mensagem.

### 3.4 Faders F1–F4 e banco F5–F8

**Documentado:** quatro faders físicos, com Fader Bank para as funções 5–8; mensagens personalizáveis pelo MIDI Suite.

**Contrato PadStage:**
- 8 alvos lógicos, 4 controles físicos;
- manter posição física e valor salvo do parâmetro separadamente;
- implementar soft takeover/pickup: após trocar de banco/preset, o fader não altera o valor até cruzar ou alcançar o valor de destino;
- filtrar ruído de ADC sem criar atraso perceptível;
- não aplicar saltos na troca de banco;
- fornecer atribuições típicas (volume das camadas, master, bateria, efeitos, expressão) com limites seguros;
- enviar atualizações de UI sem bloquear o áudio.

**Referência de firmware V01:** a lógica interna de fader usa pickup ao trocar banco ou preset para evitar saltos. Isso é um comportamento desejável para o perfil PadStage, mas a transmissão MIDI da V016 deve ser verificada.

### 3.5 Pitch Wheel e Mod Wheel

**Documentado:** Pitch Wheel envia Pitch Bend e retorna ao centro; Mod Wheel envia mensagem CC contínua.

**Contrato PadStage:**
- interpretar Pitch Bend como valor assinado de 14 bits (quando recebido em duas mensagens de 7 bits);
- manter centro neutro correto e intervalo de bend configurável;
- suavizar mudanças de pitch sem alterar a afinação de novas notas de forma errada;
- Mod Wheel controla o destino explicitamente atribuído ao CC recebido;
- nenhum valor neutro deve sobrescrever um parâmetro ao apenas conectar/navegar.

**Referência V01:** Mod Wheel usa CC1 no firmware aberto. Confirmar V016 e calibração antes de fixar o comportamento.

### 3.6 Pedal

**Documentado:** o menu Globe permite alternar entre Sustain e Expression. Em Sustain, o pedal mantém as notas; em Expression, envia mensagens contínuas configuráveis no MIDI Suite.

**Contrato PadStage:**
- Sustain usa CC64 somente no canal e origem corretos;
- Expression usa a atribuição MIDI aprendida/configurada;
- ao desconectar ou perder a origem, liberar sustain e notas dessa origem;
- nunca tratar CC64 como sustain quando ele estiver explicitamente associado a um knob/fader/pad em MIDI Learn.

### 3.7 Bancos, oitava e botões físicos

**Documentado:** Knob Bank, Fader Bank, Pad Bank (combinação), Octave +/- e botões Left/Right; botão Left/Right pode enviar mensagens personalizadas ou executar funções internas.

**Contrato PadStage:**
- manter estado do banco de cada família de controle independentemente;
- preferir mensagens de banco recebidas do equipamento, quando comprovadas;
- se o firmware não expuser evento de banco ao host, oferecer seleção visual/manual no app e capturar a atribuição MIDI separada para cada banco;
- nunca inferir troca de banco apenas pelo valor de um CC;
- testar combinações simultâneas, pressão/soltura e troca de banco durante notas sustentadas.

**Pendente:** verificar quais botões geram mensagens MIDI externas na configuração V016/MIDI Suite e quais são funções locais do teclado.

## 4. Funções internas do SMK que devem ser respeitadas

O equipamento já contém funções próprias. PadStage deve coexistir com elas e não disparar uma segunda implementação por engano.

| Função física | Função interna descrita no manual | Regra de integração |
|---|---|---|
| PATCH | Bancos/presets do sintetizador FM integrado; latch de tela; o manual diz que a saída de áudio do SMK fica sem som quando Patch está desativado | Não assumir que controla presets do PadStage. Tratar áudio interno e áudio do app como fontes distintas. |
| ARP | Arpejador interno com modo, oitava, gate, swing, tempo, rate e latch | Detectar se o firmware transmite notas processadas. Evitar arpejador duplo. |
| NOTE REPEAT | Repetição de notas/pads com gate, swing, tempo, rate e latch | Não repetir novamente no app quando o hardware já estiver enviando eventos repetidos. |
| SCALE | Correção de notas fora da escala e seleção de escala | Não aplicar correção duplicada se o SMK já enviar a nota corrigida. |
| CHORD | Geração de tríades/extensões | Não duplicar acordes se eventos já chegarem expandidos. |
| GLOBE | Preset, canais de keys/pads, curvas de velocidade, pad aftertouch e pedal SUS/Expression | Refletir configurações recebidas; não gravar por cima do teclado sem interface confirmada. |
| PARA | Parâmetros do motor FM interno, incluindo algoritmo, feedback, mono/poly, volume e latch | Não confundir estes parâmetros com o mixer do PadStage. |
| FX | Cutoff, distorção, reverb, delay e latch do som interno | Efeitos do PadStage são independentes e terão nomes/controles próprios. |
| SEQ / SEQ PLAY / SEQ REC | Sequenciador de até 64 passos e 8 padrões, modos Key/Drum/Live | Não assumir que os padrões são enviados como MIDI em tempo real da mesma forma em todos os modos; capturar primeiro. |
| BT | Controle de Bluetooth do equipamento | Distinguir BLE MIDI de Bluetooth Audio. |

**Local Control / som interno:** antes de habilitar o uso do SMK apenas como controlador, verificar a opção e o comportamento de Patch/Local Control no firmware instalado. A meta é evitar notas duplicadas do motor interno e do motor do PadStage, preservando a possibilidade de voltar ao som original do teclado.

## 5. Conexões e rotas de áudio

| Conexão | Natureza | Regra para o PadStage |
|---|---|---|
| USB-C | USB MIDI e, em host compatível, dispositivo de áudio | Enumerar MIDI e USB Audio separadamente; pedir permissão USB quando necessária. |
| BLE MIDI | Entrada/saída de eventos MIDI sem fio | Tratar como uma origem distinta do USB; evitar processar duas vezes a mesma execução se ambos estiverem conectados. |
| Bluetooth Audio | Transporte de áudio sem fio | Não confundir com BLE MIDI; não recomendar para performance de baixa latência sem medição. |
| Audio Out 3,5 mm | Saída analógica de áudio do SMK | Só reproduz áudio que realmente chega à rota interna/USB compatível; confirmar com teste de sinal. |
| MIDI Out 3,5 mm | Saída MIDI com adaptador apropriado | Não é saída de áudio nem entrada do PadStage. |
| Sustain 1/4" | Entrada de pedal | Seguir modo Sustain ou Expression configurado. |
| Alto-falante/fone do Android | Saída do motor PadStage | Rota inicial de referência para celular/tablet. |
| Saída USB Audio do SMK | Possível rota de saída do Android | Só mostrar como disponível quando Android listar USB Audio e AudioTrack confirmar o dispositivo roteado. |

Manual: USB em PC/Mac aparece como MIDI e áudio; o equipamento possui uma saída de áudio 3,5 mm e uma saída MIDI 3,5 mm. Isso não garante que cada combinação de Android/OTG enumere e direcione USB Audio. Testar em cada aparelho alvo.

### 5.1 LCD física e sessão USB no firmware stock V016

A unidade de referência está confirmada como SMK-37 Pro V016. O PadStage inicia uma sessão externa quando a identificação USB-MIDI do modelo Pro é recebida pelo Android; o app encerra essa sessão e libera os recursos MIDI quando o dispositivo é removido. O firmware original permanece ativo o tempo todo.

A LCD física continua sob controle do firmware original. Não foi encontrada uma API gráfica documentada ou um comando de desenho comprovado para o Pro V016. A capacidade de configurar LEDs RGB dos pads não demonstra compatibilidade com a LCD, pois são caminhos de hardware e rotinas de firmware diferentes.

Por segurança, a integração Android não deve abrir portas MIDI de entrada para transmitir animações, nem usar CC119/CC118 ou SysEx gráfico não documentado. As preferências Pulse, Wave, Particles, Spectrum e Aurora no app não são transmitidas à tela física. A análise detalhada e os critérios para reconsiderar esse recurso estão em [LCD_STOCK_V016_COMPATIBILITY.md](LCD_STOCK_V016_COMPATIBILITY.md).

## 6. Arquitetura interna recomendada para o PadStage

### Camada A — Device transport

- Adaptadores independentes USB MIDI e BLE MIDI.
- Identidade de dispositivo e origem por porta.
- Buffer de eventos ordenado, sem descarte silencioso.
- Decoder que aceite mensagens fragmentadas/running status quando necessário.
- Desconexão e reconexão sem parar vozes pertencentes a outra origem.

### Camada B — SMK37 Profile

- Modelo de estado dedicado: firmware/perfil, bancos, canais de teclas/pads, configuração de pedal, origem ativa e mapeamentos.
- Configuração dos 37 keys, 16 pads físicos, 32 slots lógicos, 16 knobs lógicos e 8 faders lógicos.
- Conversão de eventos MIDI brutos em eventos tipados: KeyDown/Up, PadDown/Up/Pressure, EncoderDelta/Absolute, FaderValue, Pitch, Mod, Sustain/Expression e Button.
- Mapeamentos MIDI configuráveis e exportáveis; nenhum CC fixo sem evidência.

### Camada C — Performance router

- Separar notas de teclado, pads e comandos.
- Roteamento por origem + canal + nota + ID de voz.
- Ownership de Note On/Off para impedir notas presas ou liberação de nota de outro controlador.
- Política para hardware ARP/Note Repeat/Scale/Chord e recursos equivalentes do PadStage.
- Estado de panic/recuperação.

### Camada D — Instrument engine

- Voice manager com limites por família (teclas, pads, samples e efeitos).
- Instrumentos híbridos: síntese e samples; cada camada com envelope, volume, panorama, região de notas, oitava e velocity response.
- Banco de presets por categoria, com metadados, versão e validação.
- Biblioteca sem rede no fluxo de performance.
- Samples próprios ou licenciados para uso comercial; manter origem, licença e checksum.

### Camada E — Mixer e DSP

- Buses separados para teclado, camadas, pads/bateria, samples e efeitos.
- Ganho de entrada e saída por estágio, medidor peak/RMS e headroom.
- Reverb, delay sincronizável ao BPM, EQ, filtro e efeitos por send/insert.
- Limitador final estéreo com medição de gain reduction; não usar limiter para esconder ganho excessivo ou realimentação instável.
- Processamento em thread de áudio sem alocação de objetos, logs, locks de UI ou I/O bloqueante no loop.
- Medir underruns, tempo de render, pico pré/pós-limiter, clipping, vozes ativas e voice stealing.

### Camada F — Interface de palco

- Interface própria para o app, não substituição do LCD do SMK.
- Teclado de 37 teclas que acompanha a faixa física.
- 16 superfícies visuais de pads com troca entre bancos lógicos A/B.
- Feedback de velocidade/pressão apenas conforme dados recebidos.
- Controles K/F com estado de banco claro, valor e atribuição.
- Modo palco com alvos grandes, leitura rápida e prevenção de toque acidental.
- Layouts distintos para telefone e tablet, sem mudar o modelo de dados do hardware.

### Camada G — Presets, sets e recuperação

- Presets de instrumento e de performance separados.
- Mapeamentos do SMK salvos por perfil de dispositivo, não apenas por nome de preset musical.
- Backup/restauração com schema versionado, validação e rollback.
- Na reconexão, restabelecer estado sem disparar notas ou saltos de parâmetros.

## 7. Biblioteca musical e recursos adicionais

### Instrumentos — roadmap de conteúdo

Categorias planejadas:
1. Pianos acústicos: grand, upright, soft/ felt e variações de dinâmica.
2. Pianos elétricos: Rhodes/Wurlitzer-style, tine/reed, variações com drive.
3. Órgãos: drawbar, transistor e church/pipe-style.
4. Synths: pad, warm pad, analog poly, lead, pluck, mono bass e texture.
5. Strings, ensemble, brass, bells e mallets.
6. Camadas worship: piano + pad, piano + strings, electric + pad.
7. Presets de usuário com macros e mapeamentos K/F.

Os nomes de referência não implicam uso de samples/marcas protegidos. Os timbres finais precisam ser gravados/licenciados ou sintetizados originalmente.

### Pads e bateria

- Kits acústicos, eletrônicos, percussão, worship FX e samples de usuário.
- 32 slots lógicos; 16 pads físicos por banco.
- Parâmetros por slot: fonte sonora/sample, velocidade, curva, ganho, pitch, decay, filtro, EQ, panorama, send de reverb/delay, choke group e cor visual.
- Grupos de choke (ex.: closed hat corta open hat) definidos por kit.
- Preparação/preload de samples antes de tocar; nenhuma leitura de arquivo deve ocorrer no callback de áudio.
- Importação e conversão de formatos com limites explícitos e validação.

### Efeitos e mixer

- Reverb (tamanho/damping/predelay/wet).
- Delay (tempo livre ou sincronizado, divisão, feedback, ping-pong quando viável).
- EQ paramétrico, filtro e drive/saturação controlada.
- Sends individuais e buses de grupo.
- Master limiter transparente, proteção de pico e medição de redução de ganho.
- Cada efeito deve ser bypassável e testável isoladamente.

## 8. Bloqueio atual: distorção em acordes e notas sustentadas

O relato do usuário é que mais de três notas/teclas simultâneas ou sustentadas fazem o áudio “estourar”. Esse é o primeiro bloqueio técnico e impede declarar o motor aprovado.

A inspeção do motor v20 identificou pontos que exigem ensaio:
- cada nota é criada com amplitude-base fixa e pode gerar até quatro vozes por camada;
- somam-se muitas vozes no mesmo canal/bus antes do estágio final;
- master, buses e EQ aceitam ganhos que podem elevar bastante o nível acumulado;
- delay usa feedback e o reverb usa redes de realimentação;
- o limitador atual estima o pico por bloco de 192 frames (4 ms a 48 kHz), ajusta o ganho e limita PCM, mas não há medição visível de quanto de redução está aplicando;
- o teste de compilação não mede timbre, distorção audível, resposta de transiente nem pumping.

**Não aumentar a polifonia até a correção e validação desta etapa.** Aumentar o limite de vozes sem corrigir ganho e headroom pode agravar a sobrecarga.

### Critérios de áudio obrigatórios

- Testar notas isoladas e acordes de 2, 3, 4, 6, 8 e 12 notas.
- Testar 1, 2 e 4 camadas por nota.
- Testar notas sustentadas por 5, 15 e 60 segundos.
- Testar piano + pad + bateria + efeitos simultaneamente.
- Testar pitch bend, aftertouch e sustain enquanto o acorde está ativo.
- Testar master e EQ nos extremos permitidos.
- Registrar peak/RMS pré e pós DSP, gain reduction, clipping samples, underruns, render budget, voz ativa e voice stealing.
- Usar áudio de teste determinístico e análise automatizada offline; completar com escuta A/B em dispositivo físico.
- Nenhuma amostra PCM deve exceder o teto definido; a métrica não substitui avaliação auditiva nem prova ausência de distorção harmônica.

## 9. Plano de implementação por gates

### Gate 0 — Baseline e rastreabilidade

- Confirmar modelo físico e versão de firmware.
- Fazer backup das configurações MIDI Suite.
- Registrar o estado atual do PadStage v20 e dos testes.
- Não alterar firmware do teclado.

### Gate 1 — Captura de protocolo SMK-37

- Capturar eventos brutos com dispositivo e porta identificados.
- Registrar cada tecla, pad, pressão, K1–K8, K9–K16, F1–F4, F5–F8, rodas, pedal e botões.
- Repetir com todos os canais/bancos relevantes e diferentes presets do MIDI Suite.
- Validar eventos de banco e coexistência USB/BLE.

**Saída do gate:** tabela de eventos confirmada + arquivos de captura + teste que reproduza cada interpretação.

### Gate 2 — Corrigir motor de áudio

- Reproduzir o problema de 4+ notas com áudio determinístico.
- Isolar ganho de voz, layer, bus, EQ, delay, reverb e limiter.
- Corrigir headroom por estágio e suavização de ganho; não simplesmente reduzir tudo sem medir.
- Validar transientes, sustentação, polifonia e consumo de CPU.
- Só liberar o gate com testes automatizados e teste auditivo em hardware.

### Gate 3 — Perfil de hardware dedicado

- Implementar mapeamento físico/lógico de bancos.
- Pad Bank com 32 slots lógicos.
- K1–K16 e F1–F8 com source/channel/type e modos absoluto/relativo.
- Pressão, Pitch, Mod e pedal com rotas independentes.
- Banco, canal e mapeamento persistidos sem saltos.

### Gate 4 — Biblioteca e produção sonora

- Voice manager e envelopes.
- Instrumentos por categoria.
- Samples licenciados/originais e kits de bateria/FX.
- Camadas, split, velocity layers, key range, tuning e presets.
- Mixer, buses, sends e efeitos.

### Gate 5 — Interface de performance

- Teclado virtual, pads visuais e feedback.
- Banco de instrumentos, presets, mixer e controles.
- Modo palco, modo edição e perfis para celular/tablet.
- Animações nunca podem bloquear o audio thread.

### Gate 6 — Homologação de produto

- USB MIDI, BLE MIDI, desconexão/reconexão.
- Alto-falante, fone P2 e rota USB Audio quando suportada.
- Sessões longas, backup/restore, troca de presets e panic.
- Medições em aparelhos Android de referência.
- Build release assinado e artefatos versionados só depois dos gates.

## 10. Matriz mínima de testes físicos

| Área | Cenário | Resultado esperado |
|---|---|---|
| Keys | 1 e 37 teclas; notas graves/agudas | Note On/Off, velocity e destaque coerentes |
| Keys | acorde de 4+ notas e sustain | áudio sem estalos, clipping ou corte de vozes |
| Pads | 1 pad e vários pads simultâneos | slot correto, velocity e liberação correta |
| Pad Bank | 1–16 e 17–32 | o mesmo pad físico dispara slots distintos conforme banco |
| Aftertouch | pressão leve/forte em um pad | destino de pressão correto; sem nota duplicada |
| Knobs | K1–K8 e K9–K16 em modo CC | valor e sentido corretos |
| Knobs | Pitch/Aftertouch no MIDI Suite | nunca altera volume por engano |
| Faders | F1–F4 e F5–F8 após trocar de banco | soft takeover sem salto |
| Pedal | Sustain e Expression | sem nota presa; destino conforme modo |
| Wheels | pitch center, mínimo e máximo; mod | centro e alcance corretos, sem desvio após soltar |
| Buttons | ARP, Note Repeat, Scale, Chord, Patch e Seq | sem processamento duplicado |
| USB/BLE | conectar ambos, desconectar um | sem duplicar notas nem parar a outra origem |
| Audio | alto-falante, fone, USB Audio | rota real confirmada e diagnóstico coerente |
| Long run | sessão de 60 minutos | sem degradação, travamento, nota presa ou underrun recorrente |

## 11. Gaps do PadStage v20 observados na inspeção

Estes pontos devem orientar a programação, não ser tratados como aprovação:
- modelo atual de pads armazena 16 objetos; não representa claramente os 32 destinos lógicos do Pad Bank físico;
- modelo atual de knobs tem oito atribuições; não representa o segundo banco K9–K16;
- modelo atual de faders tem quatro canais; não representa o segundo banco F5–F8;
- o perfil atual presume um canal para teclado e outro para pads, mas não foi construído a partir de um perfil versionado por dispositivo/firmware;
- a interpretação de pressão ainda precisa distinguir poly pressure de channel pressure e reconhecer a agregação por canal descrita no firmware V01;
- o motor de áudio v20 permanece não homologado devido à distorção relatada pelo usuário em acordes;
- os timbres atuais do motor não constituem ainda uma biblioteca comercial de instrumentos amostrados e validados.

## 12. Regras de engenharia não negociáveis

1. Não alterar o firmware do SMK‑37 nem escrever em sua tela interna como parte do fluxo normal do PadStage.
2. Não assumir número CC, canal, velocidade relativa ou mensagem de botão sem captura ou configuração explícita.
3. Não deixar MIDI Learn consumir Note On/Off de performance.
4. Não misturar origem USB e BLE nem liberar notas pertencentes a outra origem.
5. Não alterar volume de fader ao trocar banco/preset antes do soft takeover.
6. Não aumentar polifonia antes de corrigir e testar clipping/headroom.
7. Não executar alocação, I/O, logging ou operação de UI no callback/thread crítico de áudio.
8. Não indicar saída USB/P2 como ativa sem enumeração e confirmação da rota.
9. Não usar samples, código, nomes de presets ou recursos de terceiros sem direito comercial verificado.
10. CI verde prova somente os testes executados; não prova funcionamento físico, latência percebida ou qualidade sonora.

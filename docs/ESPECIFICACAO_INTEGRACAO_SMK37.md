# PadStage 37 — Especificação de integração M-VAVE SMK-37

**Status:** especificação de engenharia em andamento  
**Escopo:** entrada USB-MIDI, mapeamento de controles, roteamento de áudio e homologação.  
**Regra de segurança:** não alterar firmware do SMK-37 nem copiar código, firmware, samples ou assets do fabricante sem análise de licença. Esta especificação descreve comportamento/protocolos e orienta uma implementação independente.

## 1. Objetivo e sintomas de referência

O PadStage deve tratar o SMK-37 como controlador MIDI externo e gerar os instrumentos no Android. A interface e o motor de áudio devem permanecer independentes da camada de entrada MIDI.

Sintoma físico reportado no Redmi Pad SE:
- teclas virtuais do PadStage geram áudio;
- áudio é audível no alto-falante e na saída P2 testada;
- pressionar teclas físicas não gera áudio;
- as teclas físicas não acendem no feedback visual do PadStage.

**Diagnóstico atual:** falha anterior ao sintetizador (enumeração/abertura da porta USB-MIDI, recepção de bytes, bridge JavaScript ou registro do listener). A causa exata ainda depende de telemetria no tablet. Não modificar o motor de áudio/rotas enquanto a entrada MIDI não for isolada.

## 2. Separação obrigatória de transportes

| Transporte | Finalidade | O que não significa |
|---|---|---|
| USB-MIDI | Eventos de notas e controles entre SMK-37 e PadStage | Não é fluxo de áudio |
| USB Audio | Áudio digital entre host e SMK-37, quando enumerado e suportado | Não é garantido por existir USB-MIDI |
| P2 do SMK-37 | Saída analógica do áudio interno/áudio recebido pelo dispositivo | Não é porta MIDI |
| MIDI OUT 3,5 mm | Saída MIDI física para equipamento externo, com adaptador apropriado | Não é saída de áudio |
| Sustain | Entrada de pedal | Não deve ser confundida com saída |

A rota USB Audio no Android só pode ser considerada suportada quando o sistema enumerar um dispositivo USB de áudio de saída compatível e a rota efetiva for confirmada. Manual/funcionamento em PC não comprovam funcionamento no Android/Redmi Pad SE.

## 3. Modelo MIDI e canais

O projeto público SMK37 OPEN V01 apresenta configuração padrão com:
- KEY associado à pista 1 / canal MIDI 1;
- PAD associado à pista 8 / canal MIDI 10;
- pistas 1–7 inicialmente nos canais 1–7 e pista 8 no canal 10.

Esses valores são defaults configuráveis, não constantes universais. O PadStage deve detectar e respeitar o canal recebido; oferecer perfis editáveis e não assumir que todo canal 10 significa bateria.

Mensagens a suportar:
- Note On (0x9n), incluindo velocity;
- Note Off (0x8n) e Note On com velocity zero;
- Control Change (0xBn);
- Program Change (0xCn);
- Channel Pressure (0xDn);
- Polyphonic Key Pressure / Aftertouch (0xAn);
- Pitch Bend (0xEn);
- mensagens realtime (0xF8–0xFF) devem ser ignoradas/encaminhadas conforme necessário sem corromper o parser.

O parser deve suportar running status, mensagens fragmentadas em callbacks, mensagens múltiplas em um callback e mensagens de comprimento variável (Program Change/Channel Pressure têm 2 bytes; mensagens de canal restantes geralmente 3). System Common/SysEx devem ser descartados com segurança ou tratados explicitamente, nunca interpretados como notas.

## 4. Mapa funcional de controles

| Controle | Evento esperado | Política PadStage |
|---|---|---|
| Teclas (37) | Note On/Off + velocity | Tocar instrumento principal e atualizar highlight |
| Pads (16) | Note On/Off + velocity; possível pressão | Disparar sons/packs independentes das teclas |
| Encoders K1–K8 | Normalmente CC ou mensagem configurada | MIDI Learn por controle e mapeamento salvo |
| Faders | Normalmente CC; bancos podem mudar | Camadas/volumes e MIDI Learn |
| Modulation | Normalmente CC1, configurável | Modulação do timbre/camada |
| Pitch wheel | Pitch Bend | Pitch bend contínuo com faixa configurável |
| Sustain | Frequentemente CC64; configurável | Sustain do instrumento ativo |
| Aftertouch | Channel Pressure ou Poly Aftertouch | Expressão/timbre; comportamento configurável |

Não fixar números CC ou notas de pads sem captura real do dispositivo/perfil. O fabricante permite personalização; os valores reais devem vir de configuração/documentação e captura MIDI.

## 5. Arquitetura proposta

1. **UsbMidiDiscovery (Android nativo):** enumera todos os MidiDeviceInfo, nome, ID, tipo, portas de entrada/saída, propriedades e estado.
2. **UsbMidiConnection:** abre MidiDevice, cada MidiOutputPort relevante, conecta receiver, mantém referência às portas e fecha corretamente no hot-unplug/destroy.
3. **MidiByteStreamParser:** parser testável, independente de Android/WebView; preserva running status e estado entre blocos, respeita comprimentos de mensagens e timestamps.
4. **MidiEventRouter:** transforma bytes em eventos tipados (note/control/pressure/bend/program), preservando canal, porta, deviceId, timestamp e velocity.
5. **WebViewBridge:** encaminha eventos e diagnósticos em JSON estruturado; listeners persistentes por device/port, sem recriar Map e perder handlers.
6. **ControlMapping:** mapeia eventos para KEY, PAD, K1–K8, faders, pitch, modulation, sustain e aftertouch; MIDI Learn deve permitir atribuir e salvar.
7. **InstrumentEngine:** recebe apenas eventos já interpretados. Não acoplar enumeração USB ao motor de áudio.

## 6. Requisitos de diagnóstico nativo

A tela/relatório de diagnóstico precisa exibir:
- estado do MidiManager;
- lista completa de dispositivos e suas propriedades;
- quantidade de input/output ports por dispositivo;
- tentativa de openDevice e resultado (incluindo callback null);
- resultado de openOutputPort por índice;
- resultado de MidiOutputPort.connect e exceções;
- contagem de callbacks, bytes e mensagens válidas por porta;
- último evento (status, canal, tipo, dados, timestamp relativo);
- eventos Note On/Off recebidos;
- hot-plug: adicionado/removido, encerramento e nova enumeração;
- erros legíveis para usuário e log técnico para suporte.

Não mostrar “conectado” apenas porque o dispositivo apareceu em getDevices(). O estado deve distinguir: detectado, porta disponível, aberto, receiver conectado e eventos recebidos.

## 7. Critérios de aceite MIDI

- [ ] SMK-37 aparece na lista de dispositivos MIDI do Android.
- [ ] Dispositivo e porta de saída são abertos sem erro.
- [ ] Pressionar tecla física gera Note On e acende a tecla virtual correspondente.
- [ ] Soltar tecla gera Note Off e apaga o highlight.
- [ ] Velocity altera a intensidade/resposta conforme instrumento.
- [ ] KEY e PAD são tratados de forma independente por canal/mapeamento.
- [ ] CC, pitch, modulation, sustain e aftertouch são observados e mapeáveis.
- [ ] Mensagens fragmentadas, running status e múltiplas mensagens por callback são processadas.
- [ ] Desconectar/reconectar USB recupera a conexão sem reiniciar o app.
- [ ] Falhas de porta são visíveis e não ficam silenciosas.
- [ ] Teclas virtuais e áudio que já funcionam continuam funcionando.
- [ ] Teste físico concluído no Redmi Pad SE; CI isoladamente não é homologação.

## 8. Critérios de áudio e roteamento

- Preservar a rota atual do áudio virtual para alto-falante/P2 enquanto corrigimos MIDI.
- USB-MIDI e USB Audio devem ter estados, permissões, callbacks e diagnósticos separados.
- Não interromper áudio de outros aplicativos sem uma razão explícita do sistema/usuário.
- Seleção de saída deve mostrar rota solicitada e rota efetivamente confirmada.
- A P2 do SMK-37 só será declarada funcional para o PadStage após enumeração USB Audio no Android e teste físico de áudio.
- Latência alvo é requisito de medição, não promessa baseada em configuração low-latency.

## 9. Licenças e uso do projeto aberto do fabricante

O SMK37 OPEN V01 é uma referência técnica do fabricante. Antes de reutilizar qualquer arquivo, SDK, firmware, ferramenta ou recurso:
- registrar arquivo, origem, versão e licença;
- verificar GPLv3 e eventual exceção de linking, bem como licenças próprias de SDK/binários e dependências;
- não incorporar código GPL em distribuição proprietária sem análise de compatibilidade e obrigações;
- não copiar samples, imagens, fontes, marcas ou firmware;
- preferir implementação independente baseada em comportamento MIDI documentado e testes de interoperabilidade.

## 10. Plano de execução

1. Instrumentar MainActivity sem alterar áudio: descoberta, abertura, conexão, erros e contadores.
2. Confirmar a origem real do MainActivity na pipeline (o workflow reconstrói source/v10/package-parts antes de compilar; patches pós-reconstrução precisam ser aplicados ao código efetivamente compilado).
3. Melhorar parser/bridge com testes unitários e eventos por porta.
4. Exibir diagnóstico MIDI na interface.
5. Compilar APK debug e verificar os testes de CI.
6. Instalar no Redmi Pad SE e registrar diagnóstico com SMK-37 conectado.
7. Somente após receber Note On/Off, ativar mapeamento completo e testar controles.
8. Homologar USB Audio separadamente; não misturar com a correção MIDI.

## Referências técnicas

- M-VAVE SMK37 OPEN V01: https://github.com/m-vave/smk37_open
- M-VAVE SMK37 Workbench: https://open.m-vave.com/smk37-workbench
- Manual SMK-37 Pro: https://mvave.com.br/downloads/manuais-mvave/pdf/midi/004-smk-37-pro.pdf
- Android MIDI API: https://developer.android.com/reference/android/media/midi/package-summary
- Android USB host: https://developer.android.com/develop/connectivity/usb/host
- Android USB audio: https://source.android.com/docs/core/audio/usb

# PadStage 37 — plano de preparação comercial v18

## Objetivo

Entregar um aplicativo de performance confiável para músicos que usem controladores MIDI USB compatíveis, com integração prioritária ao M-Vave SMK37. A distribuição comercial exige evidência de qualidade funcional, compatibilidade, segurança, titularidade e suporte — não apenas uma interface premium ou uma build que compila.

## Escopo consolidado

### Produto musical
- Teclado virtual e instrumentos/camadas locais.
- Controles K1–K8 e quatro faders com MIDI Learn.
- Dois bancos de oito pads, editor e associação MIDI por nota/CC e canal.
- Mixer, efeitos, BPM, metrônomo, sets/repertório, loop e backup.
- Modo palco e diagnóstico de áudio/MIDI.
- Animações de pads configuráveis e independentes do caminho de áudio.

### Integração física
- MIDI USB deve ser enumerado, aberto, encaminhado e diagnosticado sem confundir porta MIDI com saída de áudio.
- A remoção do dispositivo deve liberar notas e recursos pendentes.
- A reconexão deve recuperar a entrada sem reiniciar o app.
- Saída USB Audio só deve ser oferecida quando existir um sink real e o AudioTrack confirmar a rota.
- O visor no app é uma representação complementar; o LCD e os LEDs do SMK37 não são controlados pelo software nesta linha.

### Experiência
- Identidade visual grafite/âmbar consistente.
- Navegação clara: Tocar, Pads, Mixer, Músicas e Ajustes.
- Layout adaptado a celulares e tablets, retrato e paisagem.
- Alvos de toque adequados, estados legíveis e respeito a redução de movimento.
- Preferências persistentes e feedback acessível; animação não pode comandar nem bloquear o áudio.

## Plano de gates

### Gate A — integridade do código e CI
- [x] Workflow Android compila APK debug.
- [x] Quality gates estáticos para arquitetura, áudio, MIDI, UI e segurança do WebView.
- [x] Testes automatizados para protocolo MIDI, teclado virtual e backup.
- [ ] Adicionar testes automatizados de comportamento para todos os modos de MIDI Learn, pads, reconexão e lifecycle.
- [ ] Auditar a fonte reconstruída e comparar o pacote compilado com os arquivos revisados.
- [ ] Revisar dependências e produzir SBOM/notices.

### Gate B — homologação musical física
- [ ] Testar entrada física MIDI no Redmi Pad SE com o SMK37.
- [ ] Confirmar teclas, velocity, sustain, pitch bend, aftertouch, CC, faders e K1–K8.
- [ ] Confirmar MIDI Learn sem disparo de nota ou ruído durante a captura.
- [ ] Confirmar pads físicos e virtuais em ambos os bancos.
- [ ] Testar desconexão, reconexão e liberação de notas presas.
- [ ] Medir latência P50/P95 por loopback externo.
- [ ] Validar 32 vozes e sessão contínua de 30 minutos.

### Gate C — áudio e rotas
- [ ] Testar alto-falante e fone com fio em todos os aparelhos suportados.
- [ ] Homologar fisicamente a seleção nativa existente por AudioDeviceInfo/AudioTrack quando existir sink USB Audio.
- [ ] Confirmar rota efetiva por AudioTrack.getRoutedDevice; não inferir rota por nome ou presença MIDI.
- [ ] Testar YouTube e foco de áudio antes/durante/depois do hot-plug.
- [ ] Medir clipping, underruns, carga do renderer e recuperação após troca de rota.

### Gate D — experiência e compatibilidade
- [ ] Validar Redmi Pad SE e pelo menos um telefone de outro fabricante.
- [ ] Validar celular/tablet em retrato e paisagem, multiwindow e áreas seguras.
- [ ] Testar sessões longas com animações ligadas e desligadas; garantir que o visual não afeta o áudio.
- [ ] Validar acessibilidade, fontes ampliadas, foco e alvos de toque.
- [ ] Testar modo palco e bloqueio contra toques acidentais.

### Gate E — lançamento comercial
- [ ] Confirmar titularidade, marca, nome, domínio, package ID e direitos de assets.
- [ ] Preencher e revisar política de privacidade e termos.
- [ ] Completar SBOM e notices.
- [ ] Configurar keystore/Secrets e gerar release assinado.
- [ ] Testar instalação e atualização do APK/AAB assinado.
- [ ] Definir suporte, documentação, política de atualização e canal de distribuição.
- [ ] Realizar piloto fechado com músicos antes da venda ampla.

## Regras de decisão

1. CI verde autoriza avançar para testes físicos; não autoriza anunciar compatibilidade total.
2. Um recurso não testado deve aparecer como experimental ou indisponível, nunca como homologado.
3. A saída P2 do SMK37 permanece não homologada até confirmação USB Audio no Android e teste de som físico.
4. A meta de latência P95 ≤ 20 ms só pode ser anunciada para aparelhos em que foi medida.
5. APK debug é para avaliação interna; distribuição paga exige release assinado.
6. Não publicar política de privacidade com campos em aberto.
7. Não remover recursos existentes sem registrar impacto e alternativa.

## Dados ainda necessários do responsável comercial

- Razão social/nome do responsável e contato de suporte/privacidade.
- Domínio e página pública do produto.
- Titularidade e autorização de uso do nome PadStage 37.
- Keystore de produção e procedimento de custódia.
- Lista final de aparelhos Android suportados.
- Política de preço, licença, suporte, atualização e reembolso.

## Estado

**v18 é candidata de homologação, não versão comercial liberada.** A venda fica bloqueada até conclusão dos Gates B–E e evidências registradas no checklist de lançamento.

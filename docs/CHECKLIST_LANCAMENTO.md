# Checklist de lançamento comercial — PadStage 37 v18

Este checklist é um gate de release. **Não liberar venda ou distribuição pública enquanto qualquer bloqueador obrigatório estiver pendente.** Build verde significa que o pacote foi compilado e os testes automatizados definidos passaram; não comprova a integração física.

## 1. Produto e titularidade

- [ ] Definir pessoa/empresa responsável pelo produto e titularidade/cessão do código.
- [ ] Confirmar disponibilidade e uso comercial do nome PadStage 37.
- [ ] Confirmar package/applicationId definitivo (`com.padstage.app`) antes da primeira publicação.
- [ ] Definir site, suporte, e-mail de contato e canal de privacidade.
- [ ] Preparar termos de uso, condições de licença, reembolso e suporte.
- [ ] Revisar a referência a M-Vave/SMK37 como compatibilidade técnica, sem sugerir afiliação.

## 2. Privacidade, segurança e dependências

- [ ] Reauditar o APK final, manifest, permissões, tráfego de rede, WebView e dependências.
- [ ] Confirmar que a experiência offline não coleta nem transmite dados.
- [ ] Preencher e revisar juridicamente a política de privacidade; não publicar o modelo com campos em aberto.
- [ ] Completar SBOM/inventário de dependências e notices de licenças.
- [ ] Documentar origem, autoria e licença comercial de todos os sons, samples, fontes, ícones e imagens distribuídos.
- [ ] Testar importação de samples/backups malformados e arquivos grandes.
- [ ] Confirmar que dados do usuário não são sobrescritos por backup inválido.

## 3. Build e assinatura

- [ ] Confirmar package ID, versionCode/versionName e metadados finais.
- [ ] Criar keystore de produção sob controle exclusivo da empresa e guardar cópia offline segura.
- [ ] Configurar GitHub Actions Secrets: `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`.
- [ ] Gerar APK/AAB release assinado (não usar APK debug como produto de venda).
- [ ] Verificar certificado, assinatura, hash e instalação/atualização sobre versão anterior.
- [ ] Gerar AAB se a distribuição for pela Google Play.
- [ ] Arquivar commit, artefato, hash, SBOM, notices e evidências de teste da mesma versão.

## 4. Homologação física obrigatória

- [ ] Redmi Pad SE + M-Vave SMK37: conectar, tocar notas, acordes e soltar notas.
- [ ] Confirmar feedback visual das teclas físicas e som sem atraso perceptível.
- [ ] Testar velocity, sustain, pitch bend, modulação, aftertouch, CCs, K1–K8 e quatro faders.
- [ ] Testar MIDI Learn: eventos não-CC não podem produzir notas/sons durante o aprendizado; CC correto deve ser salvo e restaurado.
- [ ] Testar pads virtuais e físicos, os dois bancos, notas/canais aprendidos, velocity e edição.
- [ ] Testar alto-falante, fone com fio e USB Audio apenas quando existir sink USB real.
- [ ] Testar YouTube antes/durante/depois da conexão e remoção do SMK37.
- [ ] Medir latência ponta a ponta por loopback externo; registrar P50/P95, aparelho, Android, rota e taxa de amostragem.
- [ ] Testar 32 vozes simultâneas, camadas e pads; verificar clipping, underruns e cortes.
- [ ] Executar sessão contínua de pelo menos 30 minutos, sem crash, congelamento, nota presa ou perda audível.
- [ ] Desconectar/reconectar USB repetidamente sem reiniciar o app.
- [ ] Validar layout em celular e tablet, retrato/paisagem, multiwindow, gestos, notch e fontes ampliadas.
- [ ] Testar backup/restauração, sets, samples importados, modo avião e recuperação após encerramento.

## 5. Critérios objetivos de aprovação

| Área | Critério |
|---|---|
| Latência | P95 ≤ 20 ms em cada aparelho homologado, medida externamente |
| Polifonia | 32 vozes simultâneas sem corte audível |
| Estabilidade | 30 min contínuos sem crash, travamento ou perda de áudio |
| MIDI | Notas, velocity, sustain, CC, pitch bend e reconexão comprovados no SMK37 |
| Áudio USB | Só declarar disponível se sink USB Audio e rota do AudioTrack forem confirmados |
| Interface | Sem overflow, controles cortados ou navegação inconsistente |
| Dados | Backup inválido não substitui dados atuais; backup válido restaura corretamente |
| Privacidade | Manifest, permissões, dependências e comportamento revisados na versão final |

## Estado conhecido nesta revisão

- A linha v18 reúne correções e recursos implementados no código e quality gates automatizados.
- A saída pelo alto-falante e P2 relatada anteriormente para as teclas virtuais não prova que a entrada física MIDI esteja homologada.
- O bug de MIDI Learn K1–K8 recebeu uma proteção para descartar eventos não-CC enquanto aguarda CC; precisa de confirmação física.
- Os pads têm lógica de disparo e associação MIDI por canal, mas ainda precisam ser testados no SMK37.
- O visor de palco atual é um painel dentro do aplicativo; não substitui nem reprograma o LCD físico do SMK37.
- A saída P2 do SMK37 não está declarada homologada.
- A assinatura release depende de keystore e secrets de produção.
- A política de privacidade ainda contém campos que precisam ser preenchidos e revisados.

**Decisão atual: NÃO LIBERAR PARA VENDA.** Avançar para homologação física e preparação de release assinado. Só mudar esta decisão quando todas as caixas obrigatórias tiverem evidências anexadas.

# Auditoria técnica — PadStage 37 v15

**Data:** 27/12/2026  
**Base examinada:** branch `main`, commit `9a13c4b779cc56dde342a098aead721208ba2d67`  
**Objetivo:** estabelecer uma linha de base verificável antes da evolução comercial.

## Resultado executivo

A v15 compila e contém melhorias reais, mas não deve ser classificada como release comercial. A auditoria identificou riscos de manutenção e lacunas de validação que precisam ser tratados por fases. Nenhuma medição de latência, estabilidade prolongada ou compatibilidade física pode ser inferida apenas do build.

## Achados priorizados

### P0 — Resolver antes de anunciar ou vender

1. **Fonte efetiva fragmentada.** O workflow reconstrói o projeto a partir de `source/v10/package-parts`, sobrescreve a árvore de trabalho e depois restaura somente uma lista parcial de arquivos da raiz. Em seguida, aplica correções por substituição textual em Java/JavaScript. Isso cria duas fontes de verdade e risco de uma mudança desaparecer ou não chegar ao APK.
2. **Sem homologação física.** Não há evidência automatizada de latência ponta a ponta, underruns audíveis, resposta simultânea de 32 vozes, reconexão real do SMK37 ou estabilidade de 30–60 minutos.
3. **Ponte MIDI/áudio atravessa WebView.** O código nativo encaminha mensagens MIDI para JavaScript via `evaluateJavascript`. Isso adiciona escalonamento e serialização no caminho crítico de notas; é um risco de latência/jitter e deve ser medido antes de decidir a arquitetura final.
4. **MIDI ainda requer cobertura de protocolo.** O parser atual encaminha mensagens de dois bytes de dados, mas ignora explicitamente Program Change e Channel Pressure; não há evidência de teste de running status, velocity zero como Note Off, interleaving de realtime, desconexão com notas presas ou múltiplos dispositivos.
5. **Distribuição não pronta.** A configuração versionada usa compileSdk/targetSdk 34 e o artefato atual é debug. API 36, assinatura release, política de privacidade, inventário de permissões e documentação de licenças continuam pendentes.

### P1 — Necessário para qualidade de produto

6. **Timbres.** As camadas padrão são sintetizadas por osciladores simples; isso é útil como protótipo, mas não equivale a uma biblioteca de pianos/órgãos/strings com qualidade de instrumento. Samples comerciais exigem origem e licença documentadas.
7. **Testes de interface.** `node --check` valida sintaxe, não inicialização do DOM, fluxos de navegação, acessibilidade, responsividade nem erros de runtime. A v15 precisa de testes de execução em navegador/WebView.
8. **Persistência e backup.** Importação/restauração precisa ser testada com backups inválidos, versões antigas, samples grandes, armazenamento cheio e interrupção do processo.
9. **Ciclo de vida de áudio.** Suspensão, retomada, troca de rota, foco de áudio, chamadas/notificações e desconexão USB precisam de testes em aparelhos reais.
10. **Compatibilidade visual.** Celular compacto, tablet retrato/paisagem, baixa altura em landscape e áreas seguras precisam de evidência por screenshots/testes.

## Quality gates adicionados

O script `scripts/quality-gates.mjs` é uma primeira camada de proteção do build. Ele verifica arquivos obrigatórios, ordem dos scripts e presença de pontos estruturais críticos de áudio, MIDI, WebView e interface. É uma validação estática; não substitui testes funcionais nem hardware.

## Plano de execução

| Fase | Entrega | Critério para encerrar |
|---|---|---|
| 1. Fundação | Fonte única, CI previsível, testes estáticos e de runtime | Build reproduzível sem reconstrução de pacote antigo |
| 2. Áudio | Perfil de performance, telemetria de underrun, testes de rota e polifonia | Medições documentadas em aparelhos homologados |
| 3. MIDI | Parser robusto, lifecycle, mapeamento e teste de protocolo | Matriz MIDI aprovada com SMK37 físico |
| 4. UX/UI | fluxos de palco, acessibilidade, layouts e repertório | Testes funcionais em celular/tablet |
| 5. Homologação | testes de campo, regressão, backup e recuperação | Nenhum P0 aberto e evidências arquivadas |
| 6. Comercial | API 36, release assinado, privacidade, licenças e suporte | checklist legal/técnico aprovado |

## Limites conhecidos

- Não declarar latência abaixo de 20 ms sem medição externa ponta a ponta.
- Não afirmar que a P2 do SMK37 recebe áudio do aplicativo sem enumeração e confirmação de rota USB Audio.
- Não anunciar sons como samples profissionais sem validar qualidade e direitos comerciais.
- Não distribuir APK debug como versão de venda.

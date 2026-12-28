# Checklist de lançamento comercial — PadStage 37 v16

## Bloqueadores antes de vender

- [ ] Definir a empresa/pessoa responsável pelo produto e titularidade do código.
- [ ] Definir package/applicationId definitivo. O atual é `com.padstage.app`; confirmar disponibilidade e domínio reverso da empresa antes da primeira publicação.
- [ ] Definir suporte, contato de privacidade, site e política de privacidade publicada.
- [ ] Revisar termos de uso, política de reembolso e condições de licença comercial.
- [ ] Confirmar direitos do nome PadStage 37, ícone, UI, sons e qualquer conteúdo distribuído.
- [ ] Completar inventário de dependências/SBOM e avisos de licenças.
- [ ] Gerar uma keystore de produção sob controle exclusivo da empresa; guardar cópia offline segura.
- [ ] Configurar GitHub Actions Secrets: `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`.
- [ ] Produzir APK/AAB assinado e verificar assinatura, certificado e hash.
- [ ] Preparar AAB para Google Play, caso essa seja a loja escolhida.
- [ ] Concluir homologação física MIDI/áudio em aparelhos suportados.
- [ ] Testar backup/restauração, atualização sobre versão anterior e recuperação de falhas.
- [ ] Revisar acessibilidade, screenshots e comportamento Android 15/16, notch, gestos e tablet multiwindow.

## Estado técnico observado

- v16.0 compila com compileSdk/targetSdk 36.
- Android Gradle Plugin 8.10.1 e Gradle 8.11.1.
- Quality gates estáticos, testes de protocolo MIDI, geometria do teclado virtual e esquema de backup aprovados no CI.
- Artefato disponível atualmente é APK **debug**.
- A etapa de assinatura release foi ignorada porque não há keystore/secrets configurados.
- A homologação física com SMK37 e loopback de áudio ainda não foi executada.

## Processo de release recomendado

1. Congelar o commit de release e registrar o hash.
2. Executar todos os testes de CI e hardware na mesma versão.
3. Gerar AAB/APK release com keystore da empresa.
4. Verificar assinatura com apksigner e testar instalação/atualização.
5. Publicar primeiro em canal interno/closed testing.
6. Coletar feedback de músicos e corrigir regressões.
7. Liberar produção após aprovação formal do responsável técnico e comercial.

**Não distribuir o APK debug como versão paga ou de produção.**

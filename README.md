# PadStage 37 — v9

Drum pads e pads contínuos para o M-Vave SMK37.

## Versão ativa

O pacote-fonte v9 foi recebido como `PadStage37-v9-GitHub.zip` e está armazenado no repositório em `source/package-parts/` em fragmentos Base64 comprimidos. O workflow reconstrói o ZIP, verifica seu SHA-256, aplica o código-fonte v9 ao ambiente de build e compila o aplicativo Android.

Pacote reconstruído esperado (SHA-256):

`0e7dc5c3938a3c7137be9962549d81c2f0776fe8e63df6f09e1bc45612cd3252`

## Gerar e baixar o APK

1. Abra **Actions**.
2. Entre na execução **Gerar APK PadStage37 v9**.
3. Baixe o artefato **PadStage37-v9-APK** quando estiver concluído.
4. Extraia o arquivo e instale `app-debug.apk` no Android.

## Assinatura para distribuição

A compilação de teste é `debug`. Para criar um APK de distribuição que possa receber atualizações mantendo a mesma assinatura, configure os quatro segredos do repositório em **Settings → Secrets and variables → Actions**:

- `KEYSTORE_BASE64`: conteúdo Base64 do arquivo keystore (.jks).
- `KEYSTORE_PASSWORD`: senha da keystore.
- `KEY_ALIAS`: alias da chave.
- `KEY_PASSWORD`: senha da chave.

O workflow só tenta compilar e publicar a variante `release` quando todos os quatro segredos estão presentes. Não compartilhe nem coloque essas credenciais no código-fonte.

## Observações

A compilação aprovada confirma que o projeto gera o APK. Ainda é necessário testar no dispositivo real, com o SMK37 conectado por USB, antes de considerar a versão pronta para uso em palco ou distribuição comercial.

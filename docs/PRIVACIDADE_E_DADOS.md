# Política de privacidade — PadStage 37

**Modelo interno para revisão jurídica antes da publicação.**  
**Versão do aplicativo auditada:** 18.0  
**Última revisão técnica:** 28/12/2026

## 1. Responsável

- Responsável legal pelo aplicativo: **[preencher razão social ou nome empresarial]**
- CNPJ/identificação fiscal: **[preencher se aplicável]**
- Contato de privacidade e suporte: **[preencher e-mail]**
- Endereço/canal para solicitações: **[preencher]**

Este documento não deve ser publicado com campos em aberto. O responsável comercial deve confirmar os dados e revisar o texto conforme a LGPD e os mercados de distribuição.

## 2. Como o aplicativo funciona

O PadStage 37 conecta-se a controladores MIDI compatíveis, como o M-Vave SMK37, por USB MIDI. O processamento de áudio, as configurações, os repertórios e os samples importados são mantidos localmente no aparelho.

Na versão 18.0 auditada:
- O AndroidManifest não declara a permissão INTERNET.
- Não foram encontrados SDKs de publicidade, analytics, crash reporting ou serviços remotos no pacote-fonte examinado.
- O WebView carrega os arquivos empacotados por WebViewAssetLoader.
- A navegação para origens não confiáveis é bloqueada.
- Acesso a arquivos e conteúdo por URLs do WebView é desativado; arquivos são escolhidos pelo seletor do sistema.

Essa descrição reflete a implementação examinada e deve ser revalidada a cada versão.

## 3. Dados tratados localmente

O aplicativo pode armazenar no próprio dispositivo:
- configurações e preferências;
- mapeamentos MIDI, notas, valores de CC e controles;
- repertórios, músicas, sets, volumes e efeitos;
- samples e arquivos de áudio escolhidos pelo usuário;
- gravações e backups criados pelo usuário, quando esse recurso for utilizado.

O aplicativo recebe mensagens MIDI do controlador para executar as funções musicais. Essas mensagens não são enviadas a um servidor pela implementação atual.

## 4. Arquivos e backups

A importação e exportação de arquivos é iniciada pelo usuário, usando o seletor/armazenamento do sistema. Backups podem conter configurações, repertórios, mapeamentos e samples importados. O usuário deve armazenar esses arquivos em local protegido e não compartilhá-los sem verificar seu conteúdo.

## 5. Compartilhamento e transmissão

Na versão auditada, não foi identificado envio de dados a servidores externos nem integração de publicidade ou analytics. O aplicativo não exige cadastro ou conta. Se futuras versões incluírem atualização remota, telemetria, sincronização, pagamentos ou suporte conectado, esta política deverá ser atualizada antes do lançamento.

## 6. Retenção e exclusão

Os dados locais permanecem no dispositivo até que o usuário os exclua, limpe os dados do aplicativo ou desinstale o app. Backups exportados ficam sob controle do usuário e devem ser excluídos separadamente dos locais onde foram armazenados.

## 7. Segurança

O aplicativo usa conteúdo local empacotado, restringe navegação externa e desativa acesso genérico do WebView a arquivos. O usuário deve manter Android e aplicativo atualizados e importar somente backups e samples de origem confiável.

## 8. Direitos e contato

Solicitações relacionadas a dados e privacidade devem ser encaminhadas ao responsável identificado na seção 1. O responsável deverá definir o processo de atendimento, os prazos e os meios de comprovação de identidade antes da distribuição.

## 9. Alterações

Esta política deve ser revisada quando houver mudança de permissões, bibliotecas, transmissão de dados, funcionalidades de conta, pagamentos ou armazenamento.

**Atenção:** este texto é uma base técnica, não substitui a revisão jurídica nem a validação final do responsável pelo tratamento.

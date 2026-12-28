# Licenças, samples e marcas — PadStage 37

## Código e dependências

A versão 18.0 inclui, entre outros componentes:
- AndroidX WebKit 1.11.0 — biblioteca AndroidX, licença Apache License 2.0.
- AndroidX Core 1.15.0 — biblioteca AndroidX, licença Apache License 2.0.
- Android Gradle Plugin 8.10.1 e Gradle 8.11.1 — ferramentas de build; não são bibliotecas de áudio distribuídas como conteúdo do app.

Antes da publicação, gerar e arquivar um inventário SBOM/depêndencias completo a partir do artefato final e incluir os avisos de licença exigidos por cada dependência.

## Sons e samples

Na árvore de assets da versão 18.0 examinada não há uma biblioteca de samples de terceiros empacotada. O motor gera os timbres básicos por síntese e aceita samples importados pelo usuário.

Regras para o lançamento:
1. Não incorporar samples extraídos de teclados, bibliotecas comerciais, apps concorrentes, vídeos ou gravações sem licença explícita.
2. Para cada sample fornecido com o app, manter registro de autor, origem, licença, território, prazo, direito de distribuição comercial e autorização para edição/loop.
3. Samples importados pelo usuário não devem ser incluídos em backups compartilhados ou pacotes de demonstração sem autorização.
4. Não anunciar os timbres sintetizados atuais como biblioteca de samples de estúdio.

## Marca e compatibilidade

- M-Vave e SMK37 são nomes de terceiros e devem ser usados apenas para descrever compatibilidade técnica.
- O PadStage 37 deve ser apresentado como produto independente, sem sugerir patrocínio, certificação ou afiliação oficial com a M-Vave.
- Confirmar a disponibilidade jurídica do nome “PadStage 37” e do ícone antes de registrar marca ou publicar comercialmente.
- Manter comprovantes de autoria/licença de todos os elementos visuais e textos distribuídos.

## Inventário a completar antes do release

| Item | Estado |
|---|---|
| Código próprio do projeto | Revisar autoria e titularidade com a empresa |
| AndroidX WebKit/Core | Apache 2.0; arquivar notices |
| Samples bundled | Nenhum sample de terceiros identificado na árvore examinada |
| Samples do usuário | Importados localmente; usuário é responsável pelos direitos |
| Ícone e identidade visual | Registrar autoria e cessões |
| Marca PadStage 37 | Pesquisa/validação jurídica pendente |
| Marca M-Vave/SMK37 | Uso descritivo; sem afiliação sugerida |

Este documento é um inventário técnico inicial e não constitui parecer jurídico.

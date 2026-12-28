# Migração Android 16 / API 36 — PadStage 37 v16

## Configuração

- compileSdk: 36
- targetSdk: 36
- Android Gradle Plugin: 8.10.1
- Gradle: 8.11.1
- JDK: 17
- androidx.core:core: 1.15.0 para WindowCompat/ViewCompat/WindowInsetsCompat
- minSdk permanece 26.

O AGP 8.10 requer Gradle 8.11.1 ou superior. A tabela oficial de compatibilidade e o mínimo para API 36 devem ser consultados antes de futuras atualizações.

## Edge-to-edge e WebView

Ao direcionar para API 35 ou superior em Android 15+, o conteúdo passa a desenhar atrás das barras do sistema. O PadStage usa um FrameLayout externo ao WebView e aplica insets de system bars, display cutout e teclado (IME) no contêiner. Isso evita que controles de toque sejam encobertos sem depender de CSS safe-area, que não é confiável em todas as versões do WebView Android.

A Activity também:
- define cores transparentes para as barras;
- mantém ícones claros para a interface escura;
- permite redimensionamento e orientação não fixa;
- usa `adjustResize` para o teclado virtual.

## Requisitos de publicação

Desde 31 de agosto de 2026, novos apps e atualizações enviados ao Google Play devem direcionar para Android 16 / API 36 ou superior. A atualização técnica para API 36 é necessária, mas não garante aprovação na Play Store: assinatura, política de privacidade, licenças, conteúdo, testes e demais requisitos continuam aplicáveis.

## Verificações de CI

O workflow valida:
- AGP 8.10.1 e Gradle 8.11.1;
- compileSdk e targetSdk 36;
- aplicação dos insets de barras, recorte e teclado;
- Activity redimensionável;
- compilação do APK debug.

## Testes manuais obrigatórios

1. Android 15 e Android 16, em navegação por gestos e três botões.
2. Recorte/notch em retrato e paisagem.
3. Abrir e fechar teclado virtual em campos de texto e busca.
4. Redimensionar janela e testar multitarefa em tablet.
5. Verificar que navegação inferior, faders e pads não ficam atrás das barras.
6. Repetir com tema escuro e claro do sistema.

## Referências oficiais

- Política de target API: https://support.google.com/googleplay/android-developer/answer/11926878
- Compatibilidade AGP/Gradle e mínimo de API: https://developer.android.com/build/releases/about-agp
- Guia edge-to-edge e insets: https://developer.android.com/develop/ui/views/layout/edge-to-edge
- Mudanças de comportamento Android 15: https://developer.android.com/about/versions/15/behavior-changes-15

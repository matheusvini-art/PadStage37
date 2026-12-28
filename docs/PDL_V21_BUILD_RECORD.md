# PadStage 37 — registro do build experimental v21

**Finalidade:** empacotar o laboratório PDL Display Bridge em um APK Android debug para avaliação de interface e protocolo.

## Conteúdo

- Codec PDL v1 no aplicativo: enquadramento, sequência, sessão, CRC32 e blocos RGB565 240 × 240.
- Prévia local das cinco animações do laboratório.
- Testes automatizados do CRC32, integridade do frame, ordenação e reconstrução dos blocos.
- Proteção stock-safe V016: não envia MIDI, SysEx ou comandos de LCD ao SMK-37.

## Limite da entrega

Este APK não se conecta à futura placa gráfica, não captura SPI, não aciona seletor eletrônico e não controla a LCD física. O firmware da placa e sua validação em bancada continuam pendentes. Não usar a unidade do usuário como bancada.

O artefato publicado por esta execução é APK debug experimental; não é release assinado nem certificação comercial.

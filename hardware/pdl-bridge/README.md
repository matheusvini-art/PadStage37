# PDL Bridge — bancada RP2350

Esta bancada anima um módulo ST7789 240×240 separado, controlado por um Raspberry Pi Pico 2. **Não conectar ao SMK‑37.**

## Material de bancada

- Raspberry Pi Pico 2 (RP2350).
- Módulo TFT SPI ST7789 de 240×240, com lógica compatível com 3,3 V.
- Cabos curtos e alimentação correta para o módulo conforme o fabricante.
- PC Windows/Linux para compilar e enviar PDL.
- Cabo USB de dados.

Não usar o teclado do usuário como fonte SPI ou como fonte de alimentação. Não ligar o módulo TFT ao cabo flex da LCD do SMK.

## Ligações

| Pico 2 | ST7789 |
|---|---|
| GP18 | SCK |
| GP19 | MOSI / SDA |
| GP17 | CS |
| GP16 | D/C |
| GP20 | RES / RESET |
| GND | GND |

Alimente o módulo de acordo com o seu datasheet. A tabela acima só define sinais de lógica. Não conecte VCC do módulo antes de confirmar se a placa aceita 3,3 V ou 5 V e se já tem regulador. A retroiluminação deve seguir a placa do módulo; não a acione diretamente por GPIO.

O firmware inicia com Y offset 80, comum em alguns módulos 240×240 baseados em ST7789. Se a imagem aparecer deslocada ou cortada, ajuste a constante em firmware/src/st7789.c de acordo com o módulo específico.

## Compilar firmware

Requisitos: Raspberry Pi Pico SDK 2.3.1, CMake, Ninja ou Make, ARM GNU Toolchain.

No terminal:

    git clone https://github.com/raspberrypi/pico-sdk.git --branch 2.3.1 --depth 1
    git -C pico-sdk submodule update --init
    export PICO_SDK_PATH="$PWD/pico-sdk"
    cmake -S hardware/pdl-bridge/firmware -B build/pdl-bridge -DPICO_BOARD=pico2
    cmake --build build/pdl-bridge --parallel

O arquivo pdl_bridge_bench.uf2 fica em build/pdl-bridge/. Coloque o Pico 2 em BOOTSEL e copie o UF2. O firmware não configura nem comanda hardware de interposição.

## Enviar uma animação

Instale a dependência do host:

    python -m pip install -r hardware/pdl-bridge/host/requirements.txt

Identifique a porta serial USB CDC do Pico 2 (COM no Windows, /dev/ttyACM* em Linux/macOS) e rode:

    python hardware/pdl-bridge/host/pdl_bench.py --port COM5 --animation aurora --duration 20

Troque COM5 pela porta real. Animações válidas: pulse, wave, particles, spectrum, aurora.

## O que deve acontecer

O utilitário envia HELLO, recebe HELLO_ACK, abre sessão, seleciona a animação e envia heartbeat periódico. A tela ST7789 independente apresenta a animação. Ao terminar ou perder heartbeat, a sessão de bancada é encerrada.

## Limites

- USB CDC do Pico 2, não USB-MIDI do SMK.
- Tela independente, não LCD do teclado.
- Sem captura SPI, sem relés/muxes e sem interposer nesta revisão.
- Não é APK nem integração Android.
- Testes de CI compilam e verificam o protocolo; não substituem o teste com o módulo real.

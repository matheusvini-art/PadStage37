# Integrating the RAM heartbeat into a screen-only JieLi target

This is the integration and build contract for a **screen-only** RAM image. It is not a replacement firmware for daily use. The RAM image must keep audio generation on Android and must not start a local synth/DAC engine.

## Apply and build the RAM-only overlay

The repository now includes `apply_jellybean_patch.py` and `tools/build_padstage37_ram.sh`. The patch helper copies the required C files into `src/mcu/padstage37`, then changes only the `jellybean37_ram.elf` target, `mcu_main.c` screen-only startup branch, and USB-MIDI receive hook. It is idempotent and fails closed when expected Jellybean source anchors are absent. The flash/XIP target is not patched.

Run `tools/build_padstage37_ram.sh /path/to/jellybean-37` on Linux. CI runs the same helper and publishes a `PadStage37-Visual-RAM-ScreenOnly` artifact when the toolchain build succeeds.

## Copy the RAM-link files

Copy this directory into the JieLi/Jellybean SMK-37 Pro target, retaining the platform source and headers:

- `padstage_link.h`
- `padstage_link.c`
- `jieli/ps37_ram_link_adapter.c`
- `jieli/ps37_factory_reset.c`

Add the three C translation units to the target's MCU image build. The C state machine is platform-independent; the two `jieli/` files adapt it to Jellybean's `hal_get_ms()`, `hal_midi_send_raw()`, and SMK-37 register layer.

Compile with `PADSTAGE37_RAM_SESSION=1` (or an equivalent target-only definition) so the hook is not added to a normal flash firmware build.

## Hook 1: receive the complete SysEx before the existing TLC parser

In `src/mcu/mcu_midi.c`, include the adapter declarations:

```c
int ps37_ram_link_receive_sysex(const uint8_t *message, size_t length);
```

At the very beginning of `process_tlc_frame(const uint8_t *frame, size_t len)`, before it strips F0/F7 or handles the factory bootloader commands, add:

```c
#if defined(PADSTAGE37_RAM_SESSION)
    if (ps37_ram_link_receive_sysex(frame, len)) {
        return; /* Valid PadStage37 heartbeat consumed. */
    }
#endif
```

The parser calls `process_tlc_frame` after assembling a complete F0..F7 SysEx. This check only consumes a frame if the C state machine validates the private PS37 header, boot nonce, sequence and checksum-free 7-bit framing. All other SysEx traffic falls through to the existing parser.

Do not put the heartbeat parser in the USB ISR. It belongs in the existing serialized control task.

## Hook 2: start the HELLO publisher after USB MIDI initialization

In `src/mcu/mcu_main.c`, declare:

```c
void ps37_ram_link_start(void);
void ps37_ram_link_poll(void);
```

In `gui_task()`, immediately after `mcu_usb_init()`, start the session publisher:

```c
#if defined(PADSTAGE37_RAM_SESSION)
    ps37_ram_link_start();
#endif
```

Inside the existing `while (1)` loop, after `mcu_usb_poll()`, poll the state machine:

```c
#if defined(PADSTAGE37_RAM_SESSION)
        ps37_ram_link_poll();
#endif
```

The GUI task already wakes every 10 ms. That is comfortably faster than the 500 ms HELLO cadence and keeps all screen, MIDI and reset operations outside the audio/USB interrupt paths.

## Hook 3: render only while the RAM session is alive

The RAM UI should keep rendering while no reset has been requested. The PadStage heartbeat does not drive the animation frame rate; it only asserts session presence. The render loop can continue at its normal frame cadence (for example 15–30 FPS). When `ps37_ram_link_poll()` calls the reset callback, control does not return.

Do not enable the Jellybean audio/DAC engine for this screen-only target. The phone is the only sound generator. If any local audio/DMA subsystem is nevertheless started, the reset callback stops Core 1 and ALNK0 before resetting.

## Connect the supplied pro.c animation

The supplied five-theme renderer is now included as `pro_animation.c` with its interface in `pro_animation.h`. It uses `screen_blit(x,y,w,h,pixels,count)`, native RGB565 pixels and 240x16 bands. Add `pro_animation.c` and `pro_screen_blit_adapter.c` from this repository to the RAM target. The adapter validates each band, byte-swaps into an aligned 240x16 DMA buffer, then calls Jellybean's `st7789_set_window()` and `st7789_write_pixels()`. It does not allocate memory dynamically.

In the screen-only `gui_task()` branch:

1. Do not call LVGL `hal_display_init()` or the original `app_init()` mixer/synth UI. The panel has already been initialized by `st7789_init()` in the MCU startup.
2. Call `viz_init()`, then `ps37_ram_link_start()`, then draw the 60-frame startup sequence with `viz_intro(frame)`.
3. While showing the intro, continue calling `mcu_usb_poll()` and `ps37_ram_link_poll()` so READY messages are delivered and the startup watchdog stays serviced.
4. In the main control loop, call `mcu_usb_poll()`, `ps37_ram_link_poll()`, and `hal_input_poll()`; call `viz_frame(PADSTAGE37_THEME_PADS)` at the chosen animation frame rate (target 30 FPS, not every 10 ms task tick).

In `mcu_midi_process_rx_packet()`, inside the incoming USB-MIDI Note Off / Note On cases, call `viz_note(note, 0)` for Note Off and `viz_note(note, velocity != 0)` for Note On. The renderer's note callback only updates small per-note state; it is safe to keep the drawing itself in the GUI/control task. In a `PADSTAGE37_SCREEN_ONLY` build, do not enqueue those note events to `hal_synth_midi_event_from_isr()`.

A true screen-only target must also skip `hal_synth_init()`, the Core 1 audio start/handshake, and any local DAC/audio DMA startup in `mcu_main.c`. Keep the USB MIDI endpoint active. Otherwise the device would continue running a local synth or consume unnecessary CPU/RAM, contrary to the PadStage37 audio-on-phone design. This is a required target build change; the full Jellybean dual-synth target is not the PadStage37 screen-only image.

## HELLO / heartbeat timing

- RAM → Android: HELLO every 500 ms, until a valid heartbeat is received.
- Android → RAM: heartbeat every 1,000 ms, only after a valid HELLO arrives.
- No first heartbeat within 8,000 ms of RAM app startup: reset toward stock.
- No fresh sequence for 4,500 ms after the session begins: reset toward stock.
- Repeated/stale sequences and wrong nonces are ignored. A stale queued SysEx cannot keep an unplugged phone session alive.

Android also stops its local timer when MidiManager reports that the SMK MIDI device has been removed and when the Activity is destroyed. The device-side timeout is the actual fail-safe; it also covers Android process death or USB host failure.

## Return to the factory application

`ps37_factory_reset.c` performs the following sequence:

1. Wait for the current LCD SPI1 transfer to finish and deassert LCD CS.
2. Halt Core 1 and stop ALNK0 audio DMA, SPI2 matrix-scan DMA, Timer 4 and Timer 5.
3. Request the documented P33 software reset by setting POWER-register bit 4 at `0x10000`.
5. Do not write `usb_update_mode` to retained SRAM. That string is the separate handoff used to enter MaskROM/UBOOT download mode.

The P33 reset bit and the retained `usb_update_mode` handoff are separate mechanisms in the published AC791N boot-chain specification. The reset routine uses the P33 bit-4 operation directly and does not write the MaskROM handoff tag. It currently does not manually restore clocks. The stock-return outcome still requires a physical Pro V016 test: the spec confirms the reset primitive, but it does not provide an end-to-end test of this exact PadStage37 RAM image returning to the unchanged stock screen.

## Mandatory host and hardware checks

Before installing or running this image on the physical keyboard:

1. Build and run the host C state-machine tests.
2. Build the Android APK in CI and inspect the compiled source artifact.
3. Build the RAM image; verify the ELF entry, SRAM ranges and the image ends below the reserved boot-status area at `0x01C7FD80`.
4. Review the final ELF/map to prove there are no SPI-NOR erase/program calls and no writes to retained boot tags.
5. Use a full verified 1 MiB flash backup and a test keyboard. First test the RAM loader independently, then HELLO/heartbeat, then cable removal, then Android process death.
6. Verify that a timeout performs a normal P33 reset and that the exact stock V016 home screen, factory key/pad calibration and normal USB identity return.
7. Repeat at least ten unplug/reconnect and process-kill cycles before considering the feature stable.

**Not yet validated:** the Android device hot-plug behaviour, USB MIDI SysEx round-trip on the user's handset, exact P33 reset behaviour from the RAM image, factory V016 screen restoration, and the RAM image's no-Flash-write property. The included unit tests do not prove any of these hardware properties.

## Host-side tests

```sh
cc -std=c11 -Wall -Wextra -Werror -pedantic \
  firmware/ram-link/padstage_link.c \
  firmware/ram-link/tests/test_padstage_link.c \
  -o /tmp/test-padstage-link
/tmp/test-padstage-link
```

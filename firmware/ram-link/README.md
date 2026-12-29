# SMK-37 Pro RAM visual session link

This directory implements the host-independent heartbeat state machine for a temporary RAM-resident PadStage37 visual application. It does not write firmware, presets, calibration, Bluetooth data, or any other SPI-NOR region.

## Wire protocol

The Android app waits for the temporary RAM program's RAM_READY SysEx before sending heartbeats. A 14-bit boot nonce prevents a stale/foreign PadStage37 session from being accepted.

| Direction | Raw SysEx bytes | Meaning |
|---|---|---|
| SMK → PadStage37 | F0 7D 50 53 33 37 01 01 NN_H NN_L F7 | RAM_READY; announces the boot nonce |
| PadStage37 → SMK | F0 7D 50 53 33 37 01 02 NN_H NN_L SQ_H SQ_L F7 | Heartbeat with the same nonce and a monotonically increasing 14-bit sequence |

All bytes between F0/F7 are 7-bit MIDI data. 0x7D is the MIDI non-commercial manufacturer ID. This protocol is private to PadStage37 and is not sent to the stock V016 app.

## Timings and fail-safe behaviour

- The RAM app broadcasts RAM_READY every 500 ms until the first valid heartbeat.
- Android sends a heartbeat every 1,000 ms, after RAM_READY has been received.
- No first heartbeat within 8,000 ms of RAM-app startup: request a return to stock.
- After the first heartbeat, 4,500 ms without a fresh sequence: request a return to stock.
- Repeated, old, malformed, or wrong-nonce frames do not refresh the timer.
- The timer uses unsigned subtraction, so millisecond-counter wrap is safe.

## Firmware integration contract

Call ps37_link_init() once at RAM-app startup with a per-boot 14-bit nonce. Call ps37_link_receive_sysex() from the serialized USB-MIDI SysEx/control-task path for each complete raw SysEx frame. Call ps37_link_poll() frequently (at least every 50 ms) from the RAM application's control/main task, not from an interrupt.

Provide two platform callbacks:

1. send_sysex: transmit the complete raw SysEx frame to the host over USB MIDI.
2. factory_reset: stop/wait for LCD SPI DMA (and any other active DMA), perform the documented normal P33 software reset after DMA shutdown. The current reset adapter does not manually restore clocks; factory-screen return still requires a hardware test.

The reset callback must NOT write `usb_update_mode` to retained RAM. That tag requests MaskROM download mode; it is not the factory-return operation. The normal P33 reset is documented separately from the ROM-download handoff in the community boot-chain reference.

The RAM program must be linked to the correct SRAM address and its startup must initialize stacks, vectors, and peripherals safely. The heartbeat module alone is not a complete display firmware and must not be loaded onto the physical keyboard before that integration and the P33 reset path have been validated on a test unit.

## Android integration

PadStageLinkProtocol.java builds and validates the wire messages. MainActivity opens the keyboard's MIDI input port for host-to-device traffic, detects RAM_READY on the MIDI output port, and sends the heartbeat while the session is active. The timer is stopped when Android reports the MIDI device removed or the app is destroyed.

## JieLi / Jellybean integration

See [JELLYBEAN_INTEGRATION.md](jieli/JELLYBEAN_INTEGRATION.md) for the exact receive hook, HELLO start, 10 ms control-task poll, screen-only constraints, and normal P33 factory-reset integration. The source overlay and build script are now provided. Run `tools/build_padstage37_ram.sh` on Linux (or use the RAM-firmware CI workflow) to produce the dedicated screen-only `.bin` and `.elf`; compilation and hardware behaviour must still be verified before loading it.

## Build the isolated Jellybean target

The integration helper clones a pinned Jellybean-37 revision, applies the overlay only to `jellybean37_ram.elf`, installs the JieLi Linux toolchain, and builds the 512-byte-padded image:

```sh
tools/build_padstage37_ram.sh /path/to/jellybean-37
```

The script does not change `jellybean37_flash.elf`, the SPI-NOR package, or any V016 image. The RAM image output is `build/mcu/bin/jellybean37_ram.bin` in the Jellybean checkout. A successful compile is not proof of stock-screen restoration; that still needs a physical test.

## Tests

Run the host-side state-machine tests with:

cc -std=c11 -Wall -Wextra -Werror -pedantic firmware/ram-link/padstage_link.c firmware/ram-link/tests/test_padstage_link.c -o /tmp/test-padstage-link
/tmp/test-padstage-link

The tests cover handshake cadence, nonce validation, sequence replay rejection, timeout reset, sequence wrap, and millisecond-counter wrap. They do not replace a physical test of USB unplug/replug, screen DMA shutdown, or factory V016 reboot.

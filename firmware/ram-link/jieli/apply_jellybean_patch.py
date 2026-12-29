#!/usr/bin/env python3
"""Apply the PadStage37 screen-only RAM overlay to a Jellybean-37 checkout.

This never edits SPI-NOR flashing targets. It only adds sources and compile
flags to jellybean37_ram.elf; the normal flash target remains unchanged.
"""
from __future__ import annotations

import argparse
import shutil
from pathlib import Path


ROOT = Path(__file__).resolve().parents[3]
UPSTREAM_FILES = {
    "firmware/ram-link/padstage_link.h": "src/mcu/padstage37/padstage_link.h",
    "firmware/ram-link/padstage_link.c": "src/mcu/padstage37/padstage_link.c",
    "firmware/ram-link/jieli/ps37_ram_link_adapter.c": "src/mcu/padstage37/jieli/ps37_ram_link_adapter.c",
    "firmware/ram-link/jieli/ps37_factory_reset.c": "src/mcu/padstage37/jieli/ps37_factory_reset.c",
    "firmware/ram-link/jieli/pro_animation.c": "src/mcu/padstage37/pro_animation.c",
    "firmware/ram-link/jieli/pro_animation.h": "src/mcu/padstage37/pro_animation.h",
    "firmware/ram-link/jieli/pro_screen_blit_adapter.c": "src/mcu/padstage37/jieli/pro_screen_blit_adapter.c",
    "firmware/ram-link/jieli/ps37_screen_input.c": "src/mcu/padstage37/ps37_screen_input.c",
}


def replace_once(text: str, old: str, new: str, label: str) -> str:
    if new in text:
        return text
    count = text.count(old)
    if count != 1:
        raise RuntimeError(f"{label}: expected one patch anchor, found {count}")
    return text.replace(old, new, 1)


def patch_cmake(path: Path) -> None:
    source = path.read_text(encoding="utf-8")
    anchor = "    target_compile_definitions(jellybean37_ram.elf PRIVATE TARGET_RAM=1)\n"
    insertion = anchor + """
    # PadStage37 is an isolated, screen-only direct-to-SRAM image. It is never
    # attached to the flash/XIP target and does not initialize the local synth.
    option(PADSTAGE37_SCREEN_ONLY "Build the PadStage37 visual RAM-session image" OFF)
    if(PADSTAGE37_SCREEN_ONLY)
        target_sources(jellybean37_ram.elf PRIVATE
            src/mcu/padstage37/padstage_link.c
            src/mcu/padstage37/jieli/ps37_ram_link_adapter.c
            src/mcu/padstage37/jieli/ps37_factory_reset.c
            src/mcu/padstage37/pro_animation.c
            src/mcu/padstage37/jieli/pro_screen_blit_adapter.c
            src/mcu/padstage37/ps37_screen_input.c
        )
        target_include_directories(jellybean37_ram.elf PRIVATE
            src/mcu/padstage37
            src/mcu
        )
        target_compile_definitions(jellybean37_ram.elf PRIVATE
            PADSTAGE37_RAM_SESSION=1
            PADSTAGE37_SCREEN_ONLY=1
        )
    endif()
"""
    source = replace_once(source, anchor, insertion, "CMake RAM target")
    path.write_text(source, encoding="utf-8")


def patch_main(path: Path) -> None:
    source = path.read_text(encoding="utf-8")
    include_anchor = '#include "mcu_ota.h"\n'
    include_insert = include_anchor + """
#if defined(PADSTAGE37_SCREEN_ONLY)
#include "pro_animation.h"
void ps37_ram_link_start(void);
void ps37_ram_link_poll(void);
void ps37_screen_input_init(void);
#endif
"""
    source = replace_once(source, include_anchor, include_insert, "mcu_main includes")

    gui_anchor = "    diag_set_flag(DIAG_FLAG_GUI_TASK_ENTRY);\n"
    gui_branch = gui_anchor + """
#if defined(PADSTAGE37_SCREEN_ONLY)
    /* The stock panel was initialized in main(). Do not start LVGL, app_main,
     * the local synth, DAC, audio DMA, or the Core 1 engine in this image. */
    st7789_backlight(1);
    mcu_usb_init();
    isr_stage = ISR_ST_MATRIX | ISR_ST_ADC;
    ps37_ram_link_start();
    viz_init();

    /* Branded startup animation while continuing to service USB and the
     * unplug watchdog. The actual READY SysEx is published by link_poll(). */
    for (int frame = 0; frame < 60; ++frame) {
        const uint32_t frame_start = hal_get_ms();
        viz_intro(frame);
        while ((uint32_t)(hal_get_ms() - frame_start) < 33U) {
            mcu_usb_poll();
            ps37_ram_link_poll();
            hal_input_poll();
            vTaskDelay(1);
        }
    }

    uint32_t last_visual_frame = hal_get_ms();
    while (1) {
        const uint32_t now = hal_get_ms();
        mcu_usb_poll();
        ps37_ram_link_poll();
        hal_input_poll();
        if ((uint32_t)(now - last_visual_frame) >= 33U) {
            last_visual_frame = now;
            viz_frame(PADSTAGE37_THEME_PADS);
        }
        vTaskDelay(1);
    }
#else
"""
    source = replace_once(source, gui_anchor, gui_branch, "screen-only GUI branch")

    loop_anchor = "        vTaskDelay(1); // 1 tick = 10 ms pacing\n    }\n}\n"
    loop_replacement = "        vTaskDelay(1); // 1 tick = 10 ms pacing\n    }\n#endif /* PADSTAGE37_SCREEN_ONLY */\n}\n"
    source = replace_once(source, loop_anchor, loop_replacement, "screen-only GUI close")

    synth_anchor = "    hal_synth_init(AUDIO_SAMPLE_RATE);\n"
    source = replace_once(
        source,
        synth_anchor,
        "#if !defined(PADSTAGE37_SCREEN_ONLY)\n" + synth_anchor + "#endif\n",
        "local synth initialization",
    )

    input_anchor = "    app_register_input();\n    diag_set_flag(DIAG_FLAG_INPUT_PRE_INIT);\n"
    input_replacement = """#if defined(PADSTAGE37_SCREEN_ONLY)
    ps37_screen_input_init();
#else
    app_register_input();
#endif
    diag_set_flag(DIAG_FLAG_INPUT_PRE_INIT);
"""
    source = replace_once(source, input_anchor, input_replacement, "input listener selection")

    start = source.find("    /* Pre-populate Core 1 reset vector in physical SRAM */")
    end = source.find("    /* 9. Start FreeRTOS Kernel Scheduler on Core 0 (Single-Core Mode) */", start)
    if start < 0 or end < 0:
        raise RuntimeError("Core 1 startup block anchors not found in mcu_main.c")
    block = source[start:end]
    if "#if !defined(PADSTAGE37_SCREEN_ONLY)" not in block:
        source = source[:start] + "#if !defined(PADSTAGE37_SCREEN_ONLY)\n" + block + "#endif /* PADSTAGE37_SCREEN_ONLY */\n\n" + source[end:]
    path.write_text(source, encoding="utf-8")


def patch_midi(path: Path) -> None:
    source = path.read_text(encoding="utf-8")
    include_anchor = '#include "synth_engine.h"\n'
    include_insert = include_anchor + """
#if defined(PADSTAGE37_RAM_SESSION)
#include "padstage_link.h"
int ps37_ram_link_receive_sysex(const uint8_t *message, size_t length);
#endif
#if defined(PADSTAGE37_SCREEN_ONLY)
#include "pro_animation.h"
#endif
"""
    source = replace_once(source, include_anchor, include_insert, "mcu_midi includes")

    frame_anchor = "static void process_tlc_frame(const uint8_t *frame, size_t len)\n{\n"
    frame_insert = frame_anchor + """#if defined(PADSTAGE37_RAM_SESSION)
    /* Consume only a nonce/sequence-valid PadStage37 heartbeat. Other SysEx
     * frames continue through Jellybean's normal parser unchanged. */
    if (ps37_ram_link_receive_sysex(frame, len)) return;
#endif
"""
    source = replace_once(source, frame_anchor, frame_insert, "SysEx heartbeat hook")

    note_off_old = """        case 0x8: { /* Note Off */
            hal_synth_midi_event_from_isr(SPSC_EVT_NOTE_OFF, 0, b2, b3);
            break;
        }
"""
    note_off_new = """        case 0x8: { /* Note Off */
#if defined(PADSTAGE37_SCREEN_ONLY)
            viz_note(b2, 0U);
#else
            hal_synth_midi_event_from_isr(SPSC_EVT_NOTE_OFF, 0, b2, b3);
#endif
            break;
        }
"""
    source = replace_once(source, note_off_old, note_off_new, "MIDI note-off route")

    note_on_old = """        case 0x9: { /* Note On */
            if (b3 > 0) {
                hal_synth_midi_event_from_isr(SPSC_EVT_NOTE_ON, 0, b2, b3);
            } else {
                hal_synth_midi_event_from_isr(SPSC_EVT_NOTE_OFF, 0, b2, 64);
            }
            break;
        }
"""
    note_on_new = """        case 0x9: { /* Note On */
#if defined(PADSTAGE37_SCREEN_ONLY)
            viz_note(b2, b3 > 0U ? 1U : 0U);
#else
            if (b3 > 0) {
                hal_synth_midi_event_from_isr(SPSC_EVT_NOTE_ON, 0, b2, b3);
            } else {
                hal_synth_midi_event_from_isr(SPSC_EVT_NOTE_OFF, 0, b2, 64);
            }
#endif
            break;
        }
"""
    source = replace_once(source, note_on_old, note_on_new, "MIDI note-on route")

    control_start = "        case 0xB: { /* Control Change */\n"
    sysex_start = "        /* SysEx Accumulation for TLC protocol */\n"
    if control_start not in source or sysex_start not in source:
        raise RuntimeError("MIDI controller/SysEx switch anchors not found")
    control_pos = source.index(control_start)
    sysex_pos = source.index(sysex_start, control_pos)
    control_block = source[control_pos:sysex_pos]
    if "#if !defined(PADSTAGE37_SCREEN_ONLY)" not in control_block:
        source = source[:control_pos] + "#if !defined(PADSTAGE37_SCREEN_ONLY)\n" + control_block + "#endif /* !PADSTAGE37_SCREEN_ONLY */\n\n" + source[sysex_pos:]

    path.write_text(source, encoding="utf-8")


def apply(upstream: Path) -> None:
    upstream = upstream.resolve()
    if not (upstream / "CMakeLists.txt").is_file():
        raise RuntimeError(f"{upstream} não parece ser a raiz do Jellybean-37.")
    if not (upstream / "src/mcu/mcu_main.c").is_file() or not (upstream / "src/mcu/mcu_midi.c").is_file():
        raise RuntimeError("Arquivos MCU do Jellybean-37 não encontrados.")

    for src_relative, dst_relative in UPSTREAM_FILES.items():
        src = ROOT / src_relative
        dst = upstream / dst_relative
        if not src.is_file():
            raise RuntimeError(f"Arquivo PadStage37 ausente: {src}")
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)

    patch_cmake(upstream / "CMakeLists.txt")
    patch_main(upstream / "src/mcu/mcu_main.c")
    patch_midi(upstream / "src/mcu/mcu_midi.c")
    print("PadStage37: overlay screen-only aplicado ao target jellybean37_ram.elf.")
    print("O target flash jellybean37_flash.elf não foi alterado.")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("jellybean_root", type=Path, help="Caminho para o checkout edco/jellybean-37")
    args = parser.parse_args()
    apply(args.jellybean_root)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""Integrate PadStage LCD animations into the official M-VAVE smk37_open source tree.

This creates a modified OPEN firmware source tree. It does not patch the factory
V016 binary and must not be presented as an in-place add-on to stock firmware.
"""
from __future__ import annotations

import argparse
from pathlib import Path
import shutil


def replace_once(source: str, old: str, new: str, label: str) -> str:
    count = source.count(old)
    if count != 1:
        raise SystemExit(f"Refusing to patch {label}: expected one anchor, found {count}.")
    return source.replace(old, new, 1)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("firmware", type=Path, help="Clean M-VAVE smk37_open checkout")
    args = parser.parse_args()
    firmware = args.firmware.resolve()
    app = firmware / "app"
    screen_path = app / "screen.c"
    midi_path = app / "midi_router.c"
    if not screen_path.is_file() or not midi_path.is_file():
        raise SystemExit("Expected app/screen.c and app/midi_router.c; this is not smk37_open.")

    root = Path(__file__).resolve().parent
    screen = screen_path.read_text(encoding="utf-8")
    midi = midi_path.read_text(encoding="utf-8")

    screen = replace_once(
        screen,
        '#include "wheel.h"\n',
        '#include "wheel.h"\n#include "lcd_animation.h"\n',
        "LCD animation header include",
    )
    screen = replace_once(
        screen,
        "static uint8_t key_note[27], key_track[27], retry_reset;\n",
        """static uint8_t key_note[27], key_track[27], retry_reset;
/* Cross-task request/state: no LCD drawing occurs in the MIDI callback. */
static volatile uint8_t lcd_animation_request = 255u;
static volatile uint8_t lcd_animation_ack_pending = 255u;
static volatile uint8_t lcd_animation_wait_for_paint;
static volatile uint8_t lcd_animation_note = 255u;
static volatile uint8_t lcd_animation_velocity;
static volatile uint32_t lcd_animation_note_until;
static uint8_t lcd_animation_mode = 255u;
static uint8_t lcd_animation_static_marked_mode = 255u;
static uint32_t lcd_animation_static_pending;
""",
        "LCD animation state",
    )

    draw_code = r'''
static void draw_lcd_animation(void)
{
    ps37_anim_frame_t frame;
    uint32_t now = fm1_millis();
    int note = -1;
    unsigned velocity = 0;
    char note_label[12];
    if ((int32_t)(lcd_animation_note_until - now) > 0 &&
        lcd_animation_note < 128u) {
        note = (int)lcd_animation_note;
        velocity = lcd_animation_velocity;
    } else {
        lcd_animation_note = 255u;
        lcd_animation_velocity = 0u;
    }

    /* Mark the full refresh once per mode change. During DMA painting, render
     * static content only for the band currently being submitted. */
    if (!paint_rendering && lcd_animation_static_marked_mode != lcd_animation_mode) {
        paint_fill(0, 0, FM1_SCREEN_WIDTH, FM1_SCREEN_HEIGHT, BACK);
        lcd_animation_static_marked_mode = lcd_animation_mode;
    }
    if (paint_rendering &&
        (lcd_animation_static_pending & (1UL << (paint_top / PAINT_ROWS)))) {
        paint_fill(0, 0, FM1_SCREEN_WIDTH, FM1_SCREEN_HEIGHT, BACK);
        paint_fill(0, 0, FM1_SCREEN_WIDTH, 40, PANEL);
        text(8, 7, "PADSTAGE 37", 1, ACCENT, PANEL);
        text(8, 19, ps37_lcd_anim_name((ps37_anim_style_t)lcd_animation_mode),
             2, TEXT, PANEL);
        text(188, 15, "LCD FX", 1, GREEN, PANEL);
        paint_fill(0, 40, FM1_SCREEN_WIDTH, 2, ACCENT);
        paint_fill(0, 198, FM1_SCREEN_WIDTH, 42, PANEL);
        text(8, 207, "HOME OR APP TO EXIT", 1, TEXT, PANEL);
        text(8, 224, "SMK-37 PRO  /  LIVE DISPLAY", 1, DIM, PANEL);
    }

    /* The 144-pixel animation canvas occupies the central display area.
     * The existing bounded 16-row DMA painter handles all LCD transfers. */
    paint_fill(0, 48, FM1_SCREEN_WIDTH, 144, BACK);
    ps37_lcd_anim_render((ps37_anim_style_t)lcd_animation_mode,
                         (int16_t)note, (uint8_t)velocity, now, &frame);
    for (unsigned i = 0; i < frame.count; ++i) {
        const ps37_anim_rect_t *rect = &frame.rects[i];
        paint_fill(rect->x, 48u + rect->y, rect->w, rect->h, rect->color);
    }
    /* Clear the compact note readout before drawing a shorter new label. */
    paint_fill(148, 198, 92, 10, PANEL);
    if (note >= 0) {
        note_name((unsigned)note, note_label);
        text(154, 200, note_label, 1, GREEN, PANEL);
    } else {
        text(154, 200, "READY", 1, DIM, PANEL);
    }
}

'''
    screen = replace_once(
        screen,
        "static void draw_page(const struct fm1_ble_status *ble)\n{\n    draw_page_body(ble);",
        draw_code + """static void draw_page(const struct fm1_ble_status *ble)
{
    if (lcd_animation_mode < PS37_LCD_ANIM_COUNT) {
        draw_lcd_animation();
        return;
    }
    draw_page_body(ble);""",
        "LCD animation page renderer",
    )
    screen = replace_once(
        screen,
        "        paint_left[band] = FM1_SCREEN_WIDTH;\n        paint_right[band] = 0;\n        paint_priority &= ~(1U << band);",
        "        paint_left[band] = FM1_SCREEN_WIDTH;\n        paint_right[band] = 0;\n        paint_priority &= ~(1U << band);\n"
        "        lcd_animation_static_pending &= ~(1UL << band);",
        "static LCD band completion",
    )
    screen = replace_once(
        screen,
        "    paint_rendering = 0;\n    cache = &saved_cache;\n}",
        "    paint_rendering = 0;\n    cache = &saved_cache;\n"
        "    if (lcd_animation_wait_for_paint) {\n"
        "        unsigned busy = fm1_screen_pending() != 0;\n"
        "        for (unsigned b = 0; b < PAINT_BANDS && !busy; ++b)\n"
        "            if (paint_left[b] < paint_right[b]) busy = 1;\n"
        "        if (!busy) lcd_animation_wait_for_paint = 0u;\n"
        "    }\n"
        "}",
        "wait for submitted LCD bands and DMA",
    )
    screen = replace_once(
        screen,
        "void groove_screen_init(void)\n{\n    smk37_controls_reset();",
        """void groove_screen_init(void)
{
    lcd_animation_request = 255u;
    lcd_animation_mode = 255u;
    lcd_animation_static_marked_mode = 255u;
    lcd_animation_static_pending = 0u;
    lcd_animation_wait_for_paint = 0u;
    lcd_animation_note = 255u;
    lcd_animation_velocity = 0u;
    lcd_animation_note_until = 0u;
    smk37_controls_reset();""",
        "LCD animation startup defaults",
    )
    screen = replace_once(
        screen,
        "    uint32_t now = fm1_millis(), key_down = controls.keys & ~previous_keys;\n",
        """    uint32_t now = fm1_millis(), key_down = controls.keys & ~previous_keys;
    if (lcd_animation_request != lcd_animation_mode) {
        lcd_animation_mode = lcd_animation_request;
        lcd_animation_static_marked_mode = 255u;
        lcd_animation_static_pending = lcd_animation_mode < PS37_LCD_ANIM_COUNT
            ? ((1UL << PAINT_BANDS) - 1UL) : 0UL;
        lcd_animation_wait_for_paint = 1u;
        saved_cache.shown_page = ~0U;
    }
    /* Wait until the painter and the physical DMA transfer have finished. */
    if (lcd_animation_ack_pending != 255u && !lcd_animation_wait_for_paint) {
        uint8_t ack[3] = {0xbfU, 118U, lcd_animation_ack_pending};
        if (fm1_midi_send_port(FM1_MIDI_USB, ack, sizeof ack) == 0)
            lcd_animation_ack_pending = 255u;
    }
    /* HOME is a hardware escape hatch; all other original controls still run. */
    if (lcd_animation_mode < PS37_LCD_ANIM_COUNT &&
        (controls.buttons & BUTTON(HOME)) && !(previous_buttons & BUTTON(HOME))) {
        lcd_animation_request = 255u;
        lcd_animation_ack_pending = 127u;
    }
""",
        "LCD animation request handoff",
    )
    screen = replace_once(
        screen,
        "void smk37_screen_note(unsigned owner,unsigned note)\n{\n",
        """void smk37_screen_animation_set(unsigned mode)
{
    lcd_animation_request = mode < PS37_LCD_ANIM_COUNT ? (uint8_t)mode : 255u;
    lcd_animation_ack_pending = mode < PS37_LCD_ANIM_COUNT ? (uint8_t)mode : 127u;
}

void smk37_screen_animation_note(unsigned note, unsigned velocity)
{
    if (note >= 128u) return;
    lcd_animation_note = (uint8_t)note;
    lcd_animation_velocity = (uint8_t)(velocity > 127u ? 127u : velocity);
    lcd_animation_note_until = fm1_millis() + 450u;
}

void smk37_screen_note(unsigned owner,unsigned note)
{
    /* Called by the physical key path; visual feedback stays off the audio task. */
    smk37_screen_animation_note(note, 100u);
""",
        "physical key animation feedback",
    )

    midi = replace_once(
        midi,
        '#include "fm1_engine_control.h"\n',
        '#include "fm1_engine_control.h"\n#include "lcd_animation.h"\n',
        "MIDI animation header include",
    )
    midi = replace_once(
        midi,
        "    if (source >= 3 || !m || !n || n > 3) return;\n",
        """    if (source >= 3 || !m || !n || n > 3) return;
    /* Reserved host-to-keyboard command: CC119 on MIDI channel 16.
     * Values 0..4 select an animation; 127 returns to the factory-style UI.
     * Consume it here so no synth, pad, knob, or MIDI-thru route sees it. */
    if (n == 3 && m[0] == 0xbfU && m[1] == 119U) {
        if (m[2] <= 4U) smk37_screen_animation_set(m[2]);
        else if (m[2] == 127U) smk37_screen_animation_set(255U);
        return;
    }
    if (n == 3 && (m[0] & 0xf0U) == 0x90U && m[2] != 0U)
        smk37_screen_animation_note(m[1], m[2]);
""",
        "reserved LCD CC and incoming MIDI note feedback",
    )

    # Copy the renderer as independent app sources; the official build scans app/*.c.
    shutil.copy2(root / "lcd_animation.h", app / "lcd_animation.h")
    shutil.copy2(root / "lcd_animation.c", app / "lcd_animation.c")
    screen_tmp = screen_path.with_suffix(".c.padstage.tmp")
    midi_tmp = midi_path.with_suffix(".c.padstage.tmp")
    screen_tmp.write_text(screen, encoding="utf-8")
    midi_tmp.write_text(midi, encoding="utf-8")
    screen_tmp.replace(screen_path)
    midi_tmp.replace(midi_path)
    print("Applied five LCD animations and reserved CC119/channel 16 control.")
    print("This modifies the OPEN firmware source; it is not a patch for the stock V016 binary.")


if __name__ == "__main__":
    main()

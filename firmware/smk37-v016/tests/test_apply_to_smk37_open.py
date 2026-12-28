#!/usr/bin/env python3
import subprocess
import sys
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as tmp:
    firmware = Path(tmp) / "smk37_open"
    app = firmware / "app"
    app.mkdir(parents=True)
    (app / "screen.c").write_text('''#include "wheel.h"
static uint8_t key_note[27], key_track[27], retry_reset;
static void draw_page(const struct fm1_ble_status *ble)
{
    draw_page_body(ble);
}
void paint_flush(void)
{
        paint_left[band] = FM1_SCREEN_WIDTH;
        paint_right[band] = 0;
        paint_priority &= ~(1U << band);
        paint_rendering = 0;
        cache = &saved_cache;
}
void groove_screen_init(void)
{
    smk37_controls_reset();
}
void groove_screen_control(void)
{
    uint32_t now = fm1_millis(), key_down = controls.keys & ~previous_keys;
}
void smk37_screen_note(unsigned owner,unsigned note)
{
    if(owner!=track)return;
}
''')
    (app / "midi_router.c").write_text('''#include "fm1_engine_control.h"
void fm1_app_midi_received(unsigned source, const uint8_t *m, size_t n)
{
    if (source >= 3 || !m || !n || n > 3) return;
    (void)fm1_midi_post(m, n);
}
''')
    subprocess.run(
        [sys.executable, str(root / "apply-to-smk37-open.py"), str(firmware)],
        check=True,
        capture_output=True,
        text=True,
    )
    screen = (app / "screen.c").read_text()
    midi = (app / "midi_router.c").read_text()
    assert "#include \"lcd_animation.h\"" in screen
    assert "draw_lcd_animation();" in screen
    assert "PS37_LCD_ANIM_COUNT" in screen
    assert "smk37_screen_animation_note(note, 100u);" in screen
    assert "lcd_animation_request = 255u;" in screen
    assert "m[0] == 0xbfU && m[1] == 119U" in midi
    assert "smk37_screen_animation_set(m[2]);" in midi
    assert "lcd_animation_ack_pending = mode < PS37_LCD_ANIM_COUNT" in screen
    assert "lcd_animation_static_pending" in screen
    assert "lcd_animation_static_pending &= ~(1UL << band)" in screen
    assert "lcd_animation_static_marked_mode != lcd_animation_mode" in screen
    assert "lcd_animation_wait_for_paint = 1u" in screen
    assert "if (!busy) lcd_animation_wait_for_paint = 0u" in screen
    assert "fm1_midi_send_port(FM1_MIDI_USB, ack, sizeof ack) == 0" in screen
    assert "(void)fm1_midi_post(m, n);" in midi
    assert (app / "lcd_animation.c").is_file()
    assert (app / "lcd_animation.h").is_file()
print("SMK37 OPEN firmware patcher contract tests: PASS")

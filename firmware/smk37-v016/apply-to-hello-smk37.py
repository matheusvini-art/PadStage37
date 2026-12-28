#!/usr/bin/env python3
"""Apply the PadStage 37 LCD animation module to a clean hello-smk37 template."""
from pathlib import Path
import argparse
import shutil

def once(source: str, old: str, new: str, label: str) -> str:
    count = source.count(old)
    if count != 1:
        raise SystemExit(f"Refusing to patch: expected one {label} anchor, found {count}.")
    return source.replace(old, new, 1)

def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("template", type=Path, help="Root of a clean hello-smk37 checkout")
    args = parser.parse_args()
    root = Path(__file__).resolve().parent
    app = args.template / "app" / "app.c"
    if not app.is_file():
        raise SystemExit(f"Missing {app}")
    src = app.read_text(encoding="utf-8")
    src = once(src, '#include "fastmath.h"\n',
        '#include "fastmath.h"\n#include "lcd_animation.h"\n#include "lcd_animation.c"\n',
        "module include")
    src = once(src, '    set.master_x10 = -120;               /* -12 dB: not too loud at the first boot */\n',
        '    set.master_x10 = -120;               /* -12 dB: not too loud at the first boot */\n'
        '    set.rsv[0] = PS37_ANIM_PULSE;         /* persisted LCD animation selection */\n',
        "default animation")
    src = once(src, '|| set.octave < -2 || set.octave > 2 || set.wave > 1u\n',
        '|| set.octave < -2 || set.octave > 2 || set.wave > 1u || set.rsv[0] >= PS37_LCD_ANIM_COUNT\n',
        "settings validation")
    src = once(src, '        else if (k == PLAT_SMK_REC) {\n',
        '        else if (k == PLAT_SMK_GLOBE) {\n'
        '            set.rsv[0] = (uint8_t)((set.rsv[0] + 1u) % PS37_LCD_ANIM_COUNT);\n'
        '            set_dirty = 1;\n'
        '            app_say("LCD ANIM", ps37_lcd_anim_name((ps37_anim_style_t)set.rsv[0]));\n'
        '        } else if (k == PLAT_SMK_REC) {\n',
        "GLOBE animation selector")
    src = once(src, '    cv_begin(240, 30, C_BLACK);\n',
        '    cv_begin(240, 30, C_BLACK);\n'
        '    {\n'
        '        ps37_anim_frame_t frame;\n'
        '        uint32_t a;\n'
        '        int16_t note = ui.key_down >= 0 ? (int16_t)key_note(ui.key_down) : -1;\n'
        '        uint8_t velocity = ui.key_down >= 0 ? ui.key_vel[ui.key_down] : 0u;\n'
        '        ps37_lcd_anim_render((ps37_anim_style_t)set.rsv[0], note, velocity, now, &frame);\n'
        '        for (a = 0; a < frame.count; ++a) {\n'
        '            const ps37_anim_rect_t *r = &frame.rects[a];\n'
        '            if (r->y < 30u) cv_rect(r->x, r->y, r->w, r->h, r->color);\n'
        '        }\n'
        '    }\n',
        "LCD header animation renderer")
    src = once(src, '    input();\n',
        '    input();\n'
        '    if (ui.key_down >= 0 && now >= next_anim_frame) {\n'
        '        next_anim_frame = now + 33u;\n'
        '        ui.redraw = 1;\n'
        '    }\n',
        "animation frame scheduler")
    src = once(src, '    static uint32_t lit_until;\n',
        '    static uint32_t lit_until;\n'
        '    static uint32_t next_anim_frame;\n',
        "animation scheduler state")
    module_dir = args.template / "app"
    shutil.copy2(root / "lcd_animation.h", module_dir / "lcd_animation.h")
    shutil.copy2(root / "lcd_animation.c", module_dir / "lcd_animation.c")
    # app.c is a unity-build translation unit, so including the C module above
    # keeps the existing fm1-base build manifest unchanged.
    tmp = app.with_suffix(".c.padstage.tmp")
    tmp.write_text(src, encoding="utf-8")
    tmp.replace(app)
    print("Applied five LCD animations. Review the diff before compiling.")

if __name__ == "__main__":
    main()

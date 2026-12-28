#include <assert.h>
#include <stdio.h>
#include <string.h>
#include "lcd_animation.h"

static void check_frame(const ps37_anim_frame_t *frame)
{
    unsigned i;
    assert(frame->count > 0);
    assert(frame->count <= PS37_LCD_ANIM_MAX_RECTS);
    for (i = 0; i < frame->count; ++i) {
        const ps37_anim_rect_t *rect = &frame->rects[i];
        assert(rect->w > 0 && rect->h > 0);
        assert((unsigned)rect->x + rect->w <= PS37_LCD_ANIM_WIDTH);
        assert((unsigned)rect->y + rect->h <= PS37_LCD_ANIM_HEIGHT);
    }
}

int main(void)
{
    ps37_anim_frame_t a, b;
    unsigned style, note, velocity, time;
    for (style = 0; style < PS37_LCD_ANIM_COUNT; ++style) {
        assert(ps37_lcd_anim_name((ps37_anim_style_t)style)[0] != '\0');
        for (time = 0; time < 12000; time += 17) {
            ps37_lcd_anim_render((ps37_anim_style_t)style, -1, 0, time, &a);
            check_frame(&a);
            for (note = 36; note <= 96; note += 20) {
                for (velocity = 1; velocity <= 127; velocity += 31) {
                    ps37_lcd_anim_render((ps37_anim_style_t)style,
                        (int16_t)note, (uint8_t)velocity, time, &a);
                    check_frame(&a);
                }
            }
        }
        ps37_lcd_anim_render((ps37_anim_style_t)style, 60, 100, 300, &a);
        ps37_lcd_anim_render((ps37_anim_style_t)style, 60, 100, 633, &b);
        check_frame(&a);
        check_frame(&b);
        assert(memcmp(&a, &b, sizeof a) != 0);
    }
    ps37_lcd_anim_render((ps37_anim_style_t)255, 60, 90, 123, &a);
    check_frame(&a);
    puts("SMK37 LCD animation tests: PASS");
    return 0;
}

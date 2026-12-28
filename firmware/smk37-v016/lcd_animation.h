/* SPDX-License-Identifier: MIT
 * PadStage 37 - bounded RGB565 animation renderer for the SMK-37 LCD.
 * Rendering is pure C99: no heap, platform I/O, or audio-path calls.
 */
#ifndef PADSTAGE37_LCD_ANIMATION_H
#define PADSTAGE37_LCD_ANIMATION_H
#include <stdint.h>

#define PS37_LCD_ANIM_COUNT 5u
#define PS37_LCD_ANIM_MAX_RECTS 40u
#define PS37_LCD_ANIM_WIDTH 240u
#define PS37_LCD_ANIM_HEIGHT 144u

typedef enum {
    PS37_ANIM_PULSE = 0,
    PS37_ANIM_WAVE = 1,
    PS37_ANIM_PARTICLES = 2,
    PS37_ANIM_SPECTRUM = 3,
    PS37_ANIM_AURORA = 4
} ps37_anim_style_t;

typedef struct {
    uint8_t x, y, w, h;
    uint16_t color;
} ps37_anim_rect_t;

typedef struct {
    uint8_t count;
    ps37_anim_rect_t rects[PS37_LCD_ANIM_MAX_RECTS];
} ps37_anim_frame_t;

void ps37_lcd_anim_render(ps37_anim_style_t style, int16_t note,
                          uint8_t velocity, uint32_t now_ms,
                          ps37_anim_frame_t *out);
const char *ps37_lcd_anim_name(ps37_anim_style_t style);

/* Called by the MIDI routing task; the screen task applies the request. */
void smk37_screen_animation_set(unsigned mode);
void smk37_screen_animation_note(unsigned note, unsigned velocity);

#endif

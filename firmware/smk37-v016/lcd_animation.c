/* SPDX-License-Identifier: MIT - PadStage 37 embedded LCD animations. */
#include "lcd_animation.h"

#define C_CYAN   0x5F7Fu
#define C_MINT   0x7FEFu
#define C_LIME   0xC7ECu
#define C_WHITE  0xFFFFu
#define C_BLUE   0x245Fu
#define C_VIOLET 0xA35Fu
#define C_GOLD   0xF5A0u

static uint32_t hash32(uint32_t x)
{
    x ^= x >> 16; x *= 0x7feb352du;
    x ^= x >> 15; x *= 0x846ca68bu;
    return x ^ (x >> 16);
}

static void add(ps37_anim_frame_t *out, int x, int y, int w, int h, uint16_t color)
{
    ps37_anim_rect_t *r;
    if (out->count >= PS37_LCD_ANIM_MAX_RECTS || w <= 0 || h <= 0) return;
    if (x < 0) { w += x; x = 0; }
    if (y < 0) { h += y; y = 0; }
    if (x >= (int)PS37_LCD_ANIM_WIDTH || y >= (int)PS37_LCD_ANIM_HEIGHT) return;
    if (w > (int)PS37_LCD_ANIM_WIDTH - x) w = (int)PS37_LCD_ANIM_WIDTH - x;
    if (h > (int)PS37_LCD_ANIM_HEIGHT - y) h = (int)PS37_LCD_ANIM_HEIGHT - y;
    if (w <= 0 || h <= 0) return;
    r = &out->rects[out->count++];
    r->x = (uint8_t)x; r->y = (uint8_t)y;
    r->w = (uint8_t)w; r->h = (uint8_t)h; r->color = color;
}

const char *ps37_lcd_anim_name(ps37_anim_style_t style)
{
    static const char *const names[PS37_LCD_ANIM_COUNT] = {
        "PULSE", "WAVE", "PARTICLES", "SPECTRUM", "AURORA"
    };
    return (unsigned)style < PS37_LCD_ANIM_COUNT ? names[style] : names[0];
}

void ps37_lcd_anim_render(ps37_anim_style_t style, int16_t note,
                          uint8_t velocity, uint32_t now_ms,
                          ps37_anim_frame_t *out)
{
    unsigned i;
    uint32_t frame;
    unsigned energy;
    if (!out) return;
    out->count = 0;
    if ((unsigned)style >= PS37_LCD_ANIM_COUNT) style = PS37_ANIM_PULSE;
    frame = now_ms / 33u;
    energy = note >= 0 ? (velocity ? velocity : 1u) : 22u;

    switch (style) {
    case PS37_ANIM_PULSE: {
        unsigned beat = (unsigned)(frame % 96u);
        unsigned gain = 24u + energy * 72u / 127u;
        for (i = 0; i < 4u; ++i) {
            unsigned span = 18u + ((beat + i * 23u) % 86u) * gain / 96u;
            int x = 120 - (int)span / 2;
            int y = 72 - (int)span / 2;
            uint16_t color = i & 1u ? C_MINT : C_CYAN;
            add(out, x, y, (int)span, 2, color);
            add(out, x, y + (int)span - 2, (int)span, 2, C_LIME);
            add(out, x, y, 2, (int)span, C_BLUE);
            add(out, x + (int)span - 2, y, 2, (int)span, color);
        }
        add(out, 112, 70, 16, 4, note >= 0 ? C_WHITE : C_GOLD);
        break;
    }
    case PS37_ANIM_WAVE:
        for (i = 0; i < 36u; ++i) {
            uint32_t phase = (frame * 2u + i * 5u + (unsigned)(note + 1) * 3u) & 63u;
            unsigned triangle = phase < 32u ? phase : 63u - phase;
            unsigned height = 8u + triangle * (note >= 0 ? energy : 48u) / 40u;
            if (height > 122u) height = 122u;
            add(out, 2 + (int)i * 6, 72 - (int)height / 2, 4, (int)height,
                i % 3u ? C_CYAN : C_LIME);
        }
        add(out, 4, 140, 232, 2, C_BLUE);
        break;
    case PS37_ANIM_PARTICLES:
        for (i = 0; i < 28u; ++i) {
            uint32_t seed = hash32((i + 1u) * 0x9e3779b9u +
                                   (frame / 2u) * (11u + i % 7u) +
                                   (unsigned)(note + 1) * 97u);
            unsigned size = 2u + ((seed >> 19) & 3u);
            int x = 4 + (int)(seed % 232u);
            int y = 4 + (int)((seed >> 9) % 136u);
            add(out, x, y, (int)size, (int)size,
                seed & 1u ? C_MINT : C_LIME);
        }
        for (i = 0; i < 8u; ++i) {
            uint32_t seed = hash32(frame / 3u + i * 131u + (unsigned)(note + 1) * 17u);
            int x = 8 + (int)(seed % 216u);
            int y = 8 + (int)((seed >> 12) % 120u);
            add(out, x, y, 8, 1, C_BLUE);
        }
        add(out, 8, 142, (int)(energy * 224u / 127u), 2, C_WHITE);
        break;
    case PS37_ANIM_SPECTRUM:
        for (i = 0; i < 24u; ++i) {
            uint32_t seed = hash32(i * 71u + frame / 2u +
                                   (unsigned)(note + 1) * 131u);
            unsigned max_height = 22u + energy * 112u / 127u;
            unsigned height = 6u + seed % max_height;
            if (height > 130u) height = 130u;
            add(out, 2 + (int)i * 10, 140 - (int)height, 7, (int)height,
                i % 4u == 0 ? C_LIME : i % 4u == 1 ? C_MINT : C_CYAN);
        }
        for (i = 0; i < 12u; ++i) {
            uint32_t seed = hash32(frame + i * 97u + 9u);
            add(out, 5 + (int)i * 20, 4 + (int)(seed % 18u), 2, 2, C_GOLD);
        }
        add(out, 0, 142, 240, 2, C_BLUE);
        break;
    case PS37_ANIM_AURORA:
        for (i = 0; i < 14u; ++i) {
            uint32_t seed = hash32(frame / 2u + i * 101u +
                                   (unsigned)(note + 1) * 43u);
            int y = 6 + (int)i * 10;
            int x = (int)((seed >> 8) % 176u);
            int width = 44 + (int)((seed >> 20) % 56u) + (int)(energy / 6u);
            if (width > 220) width = 220;
            add(out, x, y, width, 3, i & 1u ? C_VIOLET : C_CYAN);
        }
        for (i = 0; i < 9u; ++i) {
            uint32_t seed = hash32(frame / 3u + i * 173u);
            int x = 8 + (int)(seed % 224u);
            add(out, x, 12 + (int)i * 14, 2, 14, i & 1u ? C_MINT : C_GOLD);
        }
        add(out, 8, 142, (int)(energy * 224u / 127u), 2, C_LIME);
        break;
    default:
        break;
    }
}

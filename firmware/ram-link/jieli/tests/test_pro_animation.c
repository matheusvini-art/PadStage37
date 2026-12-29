#include "pro_animation.h"

#include <assert.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>

static unsigned calls;
static unsigned bad_frames;

int screen_blit(unsigned x, unsigned y, unsigned width, unsigned height,
                const uint16_t *pixels, size_t count)
{
    calls++;
    if (x != 0U || y >= 240U || width != 240U || height != 16U ||
        pixels == NULL || count != 240U * 16U || (y % 16U) != 0U) {
        bad_frames++;
        return -1;
    }
    return 0;
}

int main(void)
{
    viz_init();

    for (int frame = 0; frame < 60; ++frame) viz_intro(frame);
    assert(calls == 60U * 15U);
    assert(bad_frames == 0U);

    calls = 0;
    viz_note(60U, 1U);
    viz_frame(PADSTAGE37_THEME_PADS);
    assert(calls == 15U && bad_frames == 0U);

    calls = 0;
    viz_note(60U, 0U);
    viz_note(64U, 1U);
    viz_frame(PADSTAGE37_THEME_NEON);
    assert(calls == 15U && bad_frames == 0U);

    calls = 0;
    viz_frame(999); /* must safely fall back to PADS */
    assert(calls == 15U && bad_frames == 0U);

    puts("PadStage37 pro animation renderer tests passed.");
    return 0;
}

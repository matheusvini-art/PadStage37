#include "st7789.h"

#include <assert.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

#define TEST_PIXELS (240U * 16U)

static struct {
    uint16_t x0, y0, x1, y1;
    unsigned windows;
    unsigned writes;
    uint32_t count;
    uint16_t pixels[TEST_PIXELS];
} capture;

void st7789_set_window(uint16_t x0, uint16_t y0, uint16_t x1, uint16_t y1)
{
    capture.x0 = x0;
    capture.y0 = y0;
    capture.x1 = x1;
    capture.y1 = y1;
    capture.windows++;
}

void st7789_write_pixels(const uint16_t *pixels, uint32_t count)
{
    assert(pixels != NULL);
    assert(count <= TEST_PIXELS);
    memcpy(capture.pixels, pixels, count * sizeof(uint16_t));
    capture.count = count;
    capture.writes++;
}

extern int screen_blit(unsigned x, unsigned y, unsigned width, unsigned height,
                       const uint16_t *pixels, size_t count);

static void test_full_band_and_byte_order(void)
{
    uint16_t source[TEST_PIXELS];
    for (unsigned i = 0; i < TEST_PIXELS; ++i) {
        source[i] = (uint16_t)(0x1200U + i);
    }
    memset(&capture, 0, sizeof(capture));

    assert(screen_blit(0, 16, 240, 16, source, TEST_PIXELS) == 0);
    assert(capture.windows == 1 && capture.writes == 1);
    assert(capture.x0 == 0 && capture.y0 == 16);
    assert(capture.x1 == 239 && capture.y1 == 31);
    assert(capture.count == TEST_PIXELS);
    assert(capture.pixels[0] == 0x0012);
    assert(capture.pixels[1] == 0x0112);
    assert(capture.pixels[TEST_PIXELS - 1] ==
           (uint16_t)((source[TEST_PIXELS - 1] << 8) |
                      (source[TEST_PIXELS - 1] >> 8)));
}

static void test_partial_band(void)
{
    const uint16_t source[] = {0x1234, 0xABCD, 0x00FF, 0xF00F, 0x55AA, 0x8001};
    memset(&capture, 0, sizeof(capture));

    assert(screen_blit(20, 30, 2, 3, source, 6) == 0);
    assert(capture.x0 == 20 && capture.y0 == 30);
    assert(capture.x1 == 21 && capture.y1 == 32);
    assert(capture.count == 6);
    assert(capture.pixels[0] == 0x3412);
    assert(capture.pixels[1] == 0xCDAB);
    assert(capture.pixels[5] == 0x0180);
}

static void test_reject_invalid_bounds_and_sizes(void)
{
    uint16_t source[TEST_PIXELS] = {0};
    memset(&capture, 0, sizeof(capture));

    assert(screen_blit(240, 0, 1, 1, source, 1) == -1);
    assert(screen_blit(0, 240, 1, 1, source, 1) == -1);
    assert(screen_blit(0, 0, 241, 1, source, 241) == -1);
    assert(screen_blit(0, 0, 1, 17, source, 17) == -1);
    assert(screen_blit(0, 0, 2, 2, source, 3) == -1);
    assert(screen_blit(0, 0, 1, 1, NULL, 1) == -1);
    assert(screen_blit(0, 0, 0, 1, source, 0) == -1);
    assert(capture.windows == 0 && capture.writes == 0);
}

int main(void)
{
    test_full_band_and_byte_order();
    test_partial_band();
    test_reject_invalid_bounds_and_sizes();
    puts("PadStage37 screen-blit adapter tests passed.");
    return 0;
}

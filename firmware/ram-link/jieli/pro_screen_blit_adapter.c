/*
 * Adapter for the user-provided pro.c renderer on the Jellybean-37 SMK target.
 *
 * pro.c renders native RGB565 pixels in 240x16 bands. Jellybean's ST7789
 * driver streams the high byte first, so this adapter byte-swaps into one
 * bounded, aligned DMA buffer before flushing a band.
 */
#include "st7789.h"

#include <stddef.h>
#include <stdint.h>

#define PS37_LCD_WIDTH 240U
#define PS37_LCD_HEIGHT 240U
#define PS37_BAND_ROWS 16U
#define PS37_BAND_PIXELS (PS37_LCD_WIDTH * PS37_BAND_ROWS)

static uint16_t swapped_band[PS37_BAND_PIXELS] __attribute__((aligned(32)));

int screen_blit(unsigned x, unsigned y, unsigned width, unsigned height,
                const uint16_t *pixels, size_t count)
{
    if (pixels == NULL || width == 0U || height == 0U ||
        x >= PS37_LCD_WIDTH || y >= PS37_LCD_HEIGHT ||
        width > PS37_LCD_WIDTH - x || height > PS37_LCD_HEIGHT - y ||
        height > PS37_BAND_ROWS || count < (size_t)width * height ||
        (size_t)width * height > PS37_BAND_PIXELS) {
        return -1;
    }

    const size_t total = (size_t)width * height;
    for (size_t i = 0; i < total; ++i) {
        const uint16_t value = pixels[i];
        swapped_band[i] = (uint16_t)((value << 8) | (value >> 8));
    }

#if !defined(PS37_HOST_TEST)
    __asm__ volatile("ssync; csync" ::: "memory");
#endif
    st7789_set_window((uint16_t)x, (uint16_t)y,
                      (uint16_t)(x + width - 1U),
                      (uint16_t)(y + height - 1U));
    st7789_write_pixels(swapped_band, (uint32_t)total);
    return 0;
}

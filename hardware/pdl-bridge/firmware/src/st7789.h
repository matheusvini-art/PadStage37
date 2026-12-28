#ifndef PADSTAGE_ST7789_H
#define PADSTAGE_ST7789_H

#include <stddef.h>
#include <stdint.h>

#define PDL_LCD_WIDTH 240u
#define PDL_LCD_HEIGHT 240u
#define PDL_LCD_FRAME_BYTES (PDL_LCD_WIDTH * PDL_LCD_HEIGHT * 2u)

void st7789_init(void);
void st7789_blit_rgb565_be(const uint8_t *pixels, size_t length);

#endif

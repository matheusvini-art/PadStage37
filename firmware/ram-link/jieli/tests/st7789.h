#ifndef PS37_TEST_ST7789_H
#define PS37_TEST_ST7789_H

#include <stdint.h>

void st7789_set_window(uint16_t x0, uint16_t y0, uint16_t x1, uint16_t y1);
void st7789_write_pixels(const uint16_t *pixels, uint32_t count);

#endif

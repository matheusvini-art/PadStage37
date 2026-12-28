#include "st7789.h"

#include "hardware/gpio.h"
#include "hardware/spi.h"
#include "pico/stdlib.h"

#define LCD_SPI spi0
#define LCD_PIN_SCK 18u
#define LCD_PIN_MOSI 19u
#define LCD_PIN_CS 17u
#define LCD_PIN_DC 16u
#define LCD_PIN_RESET 20u
#define LCD_X_OFFSET 0u
#define LCD_Y_OFFSET 80u
#define LCD_SPI_HZ 20000000u

static void lcd_command(uint8_t command, const uint8_t *data, size_t length) {
    gpio_put(LCD_PIN_CS, 0);
    gpio_put(LCD_PIN_DC, 0);
    spi_write_blocking(LCD_SPI, &command, 1);

    if (data != NULL && length > 0u) {
        gpio_put(LCD_PIN_DC, 1);
        spi_write_blocking(LCD_SPI, data, (size_t)length);
    }

    gpio_put(LCD_PIN_CS, 1);
}

static void lcd_set_window(uint16_t x0, uint16_t y0, uint16_t x1, uint16_t y1) {
    const uint16_t xa0 = (uint16_t)(x0 + LCD_X_OFFSET);
    const uint16_t xa1 = (uint16_t)(x1 + LCD_X_OFFSET);
    const uint16_t ya0 = (uint16_t)(y0 + LCD_Y_OFFSET);
    const uint16_t ya1 = (uint16_t)(y1 + LCD_Y_OFFSET);

    const uint8_t col[4] = {
        (uint8_t)(xa0 >> 8), (uint8_t)xa0,
        (uint8_t)(xa1 >> 8), (uint8_t)xa1
    };
    const uint8_t row[4] = {
        (uint8_t)(ya0 >> 8), (uint8_t)ya0,
        (uint8_t)(ya1 >> 8), (uint8_t)ya1
    };

    lcd_command(0x2au, col, sizeof(col));
    lcd_command(0x2bu, row, sizeof(row));
    lcd_command(0x2cu, NULL, 0u);
}

void st7789_init(void) {
    spi_init(LCD_SPI, LCD_SPI_HZ);
    spi_set_format(LCD_SPI, 8u, SPI_CPOL_0, SPI_CPHA_0, SPI_MSB_FIRST);

    gpio_set_function(LCD_PIN_SCK, GPIO_FUNC_SPI);
    gpio_set_function(LCD_PIN_MOSI, GPIO_FUNC_SPI);

    const uint pins[] = {LCD_PIN_CS, LCD_PIN_DC, LCD_PIN_RESET};
    for (size_t i = 0; i < sizeof(pins) / sizeof(pins[0]); ++i) {
        gpio_init(pins[i]);
        gpio_set_dir(pins[i], GPIO_OUT);
        gpio_put(pins[i], 1);
    }

    gpio_put(LCD_PIN_RESET, 0);
    sleep_ms(20u);
    gpio_put(LCD_PIN_RESET, 1);
    sleep_ms(120u);

    lcd_command(0x01u, NULL, 0u);          // Software reset
    sleep_ms(150u);
    lcd_command(0x11u, NULL, 0u);          // Sleep out
    sleep_ms(120u);

    const uint8_t pixel_format = 0x55u;     // RGB565
    const uint8_t madctl = 0x00u;
    lcd_command(0x3au, &pixel_format, 1u);
    lcd_command(0x36u, &madctl, 1u);
    lcd_command(0x21u, NULL, 0u);          // Display inversion on (module-dependent)
    lcd_command(0x13u, NULL, 0u);          // Normal display mode
    lcd_command(0x29u, NULL, 0u);          // Display on
    sleep_ms(20u);
}

void st7789_blit_rgb565_be(const uint8_t *pixels, size_t length) {
    if (pixels == NULL || length != PDL_LCD_FRAME_BYTES) {
        return;
    }

    lcd_set_window(0u, 0u, (uint16_t)(PDL_LCD_WIDTH - 1u),
                   (uint16_t)(PDL_LCD_HEIGHT - 1u));

    gpio_put(LCD_PIN_CS, 0);
    gpio_put(LCD_PIN_DC, 1);
    spi_write_blocking(LCD_SPI, pixels, length);
    gpio_put(LCD_PIN_CS, 1);
}

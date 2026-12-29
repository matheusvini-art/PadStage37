/*
 * SMK-37 Pro V016 RAM-session exit.
 *
 * This deliberately performs a NORMAL P33 reset. It does not write the
 * retained-RAM usb_update_mode tag, because that tag requests MaskROM download
 * mode rather than booting the installed application.
 */
#include "asm/WL82.h"
#include "asm/cpu.h"
#include "asm/p33.h"

#include <stdint.h>

extern void p33_soft_reset(void);

#define PS37_REG32(address) (*(volatile uint32_t *)(uintptr_t)(address))
#define PS37_TIMER4_COUNT PS37_REG32(0x10804U)
#define PS37_CLOCK_HSB PS37_REG32(0x10008U)
#define PS37_CLOCK_MUX PS37_REG32(0x1000CU)
#define PS37_CLOCK_SYS PS37_REG32(0x10014U)
#define PS37_PLL1_CON0 PS37_REG32(0x119A8U)
#define PS37_PLL1_CON1 PS37_REG32(0x119ACU)
#define PS37_SPI1_CON PS37_REG32(0x11D00U)

#define PS37_CLOCK_STOCK_SYS 6U
#define PS37_CLOCK_STOCK_PLL0 0x0940022BU
#define PS37_CLOCK_STOCK_PLL1 0x0750310CU
#define PS37_CLOCK_STOCK_HSB 0x00010200U
#define PS37_LCD_CS_BIT (1U << 8)

static void ps37_wait_us(uint32_t microseconds)
{
    const uint32_t start = PS37_TIMER4_COUNT;
    while ((uint32_t)(PS37_TIMER4_COUNT - start) < microseconds * 24U) {
        /* TIMER4 is driven by the 24 MHz crystal. */
    }
}

static void ps37_wait_lcd_idle(void)
{
    /* The RAM visual application owns SPI1. Wait for a transfer to finish,
     * acknowledge it, and release the active-low LCD chip select. */
    uint32_t guard = 4000000U;
    while ((PS37_SPI1_CON & (1U << 15)) == 0U && guard != 0U) {
        --guard;
    }
    PS37_SPI1_CON |= (1U << 14);
    JL_PORTC->OUT |= PS37_LCD_CS_BIT;
}

/* Match the 360 MHz clock configuration used by the SMK-37 Pro V016 boot area.
 * All code is resident in SRAM while this sequence changes the PLL. */
static void ps37_restore_stock_clock_360(void)
{
    P33_CON_SET(0x09, 0, 4, 14); /* SYSVDD for 360 MHz */
    P33_CON_SET(0x06, 0, 3, 5);  /* VDC14 for 360 MHz */
    P33_CON_SET(0x05, 0, 3, 3);  /* VDDIOM */
    P33_CON_SET(0x05, 4, 2, 3);  /* VDDIOW */

    for (volatile unsigned i = 0; i < 1000U; ++i) {
        __asm__ volatile("nop");
    }

    PS37_CLOCK_MUX &= ~(1U << 8); /* Run from the crystal while PLL1 starts. */
    __asm__ volatile("csync" ::: "memory");
    ps37_wait_us(20U);

    PS37_PLL1_CON0 = PS37_CLOCK_STOCK_PLL0 & ~3U;
    PS37_PLL1_CON1 = PS37_CLOCK_STOCK_PLL1;
    PS37_PLL1_CON0 |= 1U;
    ps37_wait_us(100U);
    PS37_PLL1_CON0 |= 2U;
    ps37_wait_us(900U);

    PS37_CLOCK_SYS = (PS37_CLOCK_SYS & ~0xFFU) | PS37_CLOCK_STOCK_SYS;
    PS37_CLOCK_HSB = (PS37_CLOCK_HSB & ~0x30700U) | PS37_CLOCK_STOCK_HSB;
    PS37_CLOCK_MUX |= (1U << 6) | (1U << 7);
    PS37_CLOCK_MUX |= (1U << 8);
    __asm__ volatile("csync" ::: "memory");
    ps37_wait_us(20U);
}

void ps37_jieli_factory_reset(void)
{
    /* The RAM visual firmware must not start a local synth/audio DMA. If that
     * changes, stop the audio core and all audio DMA before proceeding. */
    __asm__ volatile("cli" ::: "memory");
    ps37_wait_lcd_idle();

    /* Match the warm-boot cleanup used by the SMK-37 RAM reference firmware:
     * stop the secondary DSP core and its audio DMA before returning to stock.
     * The PadStage37 screen-only RAM build must not rely on this for audio;
     * its audio is generated on the Android device. */
    corex2(0)->C1_CON |= 0x2;
    corex2(0)->C1_CON &= ~0x8;
    JL_ALNK0->CON0 = 0;
    JL_ALNK0->CON2 = 0x0F;
    JL_SPI2->CON = 0;
    JL_TIMER5->CON = 0;
    __asm__ volatile("ssync; csync" ::: "memory");

    ps37_restore_stock_clock_360();

    /* No usb_update_mode tag is written. A normal reset lets the installed
     * factory boot area start the unmodified V016 app from SPI NOR. */
    __asm__ volatile("ssync; csync" ::: "memory");
    p33_soft_reset();

    for (;;) {
        __asm__ volatile("nop");
    }
}

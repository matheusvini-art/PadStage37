/*
 * SMK-37 Pro RAM-session exit.
 *
 * The RAM app must stop its active DMA, then perform the documented normal
 * P33 software reset. This does not write the retained usb_update_mode tag:
 * that tag requests entry into the ROM USB download mode.
 */
#include "asm/WL82.h"

#include <stdint.h>

#define PS37_REG32(address) (*(volatile uint32_t *)(uintptr_t)(address))
#define PS37_SPI1_CON PS37_REG32(0x11D00U)
#define PS37_POWER PS37_REG32(0x10000U)
#define PS37_LCD_CS_BIT (1U << 8)
#define PS37_SOFT_RESET_BIT (1U << 4)

static void ps37_wait_lcd_idle(void)
{
    /* The RAM visual application owns SPI1. Wait for a transfer to finish
     * before changing the processor state. A timeout is bounded: reset still
     * proceeds so the original firmware can reinitialize the LCD. */
    uint32_t guard = 4000000U;
    while ((PS37_SPI1_CON & (1U << 15)) == 0U && guard != 0U) {
        --guard;
    }
    PS37_SPI1_CON |= (1U << 14); /* acknowledge the SPI1 completion flag */
    JL_PORTC->OUT |= PS37_LCD_CS_BIT; /* release active-low LCD CS */
}

void ps37_jieli_factory_reset(void)
{
    /* This routine is called once, from the RAM app's control task, after
     * the heartbeat watchdog expires. No Flash operation is permitted here. */
    __asm__ volatile("cli" ::: "memory");
    ps37_wait_lcd_idle();

    /* Match the warm-boot peripheral cleanup used by the SMK-37 RAM reference.
     * PadStage37 generates audio on Android; the RAM image is screen-only. */
    corex2(0)->C1_CON |= 0x2;
    corex2(0)->C1_CON &= ~0x8;
    JL_ALNK0->CON0 = 0;
    JL_ALNK0->CON2 = 0x0F;
    JL_SPI2->CON = 0;
    JL_TIMER4->CON = 0;
    JL_TIMER5->CON = 0;
    __asm__ volatile("ssync; csync" ::: "memory");

    /* P33 POWER register bit 4 is the documented core software-reset request.
     * Do not write usb_update_mode into retained RAM here. */
    PS37_POWER |= PS37_SOFT_RESET_BIT;
    __asm__ volatile("ssync; csync" ::: "memory");

    for (;;) {
        __asm__ volatile("idle" ::: "memory");
    }
}

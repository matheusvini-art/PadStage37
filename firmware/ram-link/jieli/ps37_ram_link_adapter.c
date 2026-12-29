#include "../padstage_link.h"

#include "hal_midi.h"
#include "hal_time.h"

#include <stdint.h>

void ps37_jieli_factory_reset(void);

static struct ps37_link link_state;
static uint8_t link_started;

static int send_link_sysex(const uint8_t *message, size_t length, void *context)
{
    (void)context;
    hal_midi_send_raw(message, length);
    return 0;
}

static void reset_to_factory(void *context)
{
    (void)context;
    ps37_jieli_factory_reset();
}

void ps37_ram_link_start(void)
{
    const uint32_t now = hal_get_ms();
    const uint16_t nonce = (uint16_t)((now ^ 0x2A5BU) & 0x3FFFU);
    ps37_link_init(&link_state, now, nonce);
    link_started = 1U;
}

/* Call from the serialized USB-MIDI control/SysEx task with a complete F0..F7 frame. */
int ps37_ram_link_receive_sysex(const uint8_t *message, size_t length)
{
    if (!link_started) return 0;
    return ps37_link_receive_sysex(&link_state, message, length, hal_get_ms());
}

/* Call from the RAM application's main/UI control task at least every 50 ms. */
void ps37_ram_link_poll(void)
{
    if (!link_started) return;
    ps37_link_poll(&link_state, hal_get_ms(), send_link_sysex, reset_to_factory, NULL);
}

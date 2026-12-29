#include "padstage_link.h"

#include <string.h>

#define PS37_SYSEX_START 0xF0U
#define PS37_NON_COMMERCIAL_ID 0x7DU
#define PS37_MAGIC_P 'P'
#define PS37_MAGIC_S 'S'
#define PS37_MAGIC_3 '3'
#define PS37_MAGIC_7 '7'
#define PS37_PROTOCOL_VERSION 1U
#define PS37_COMMAND_HELLO 1U
#define PS37_COMMAND_HEARTBEAT 2U
#define PS37_SYSEX_END 0xF7U
#define PS37_SEQUENCE_MASK 0x3FFFU
#define PS37_SEQUENCE_HALF_RANGE 0x2000U

static void put14(uint8_t *destination, uint16_t value)
{
    value &= PS37_SEQUENCE_MASK;
    destination[0] = (uint8_t)((value >> 7) & 0x7FU);
    destination[1] = (uint8_t)(value & 0x7FU);
}

static uint16_t get14(const uint8_t *source)
{
    return (uint16_t)(((uint16_t)(source[0] & 0x7FU) << 7) |
                      (uint16_t)(source[1] & 0x7FU));
}

static int has_header(const uint8_t *message, size_t length, uint8_t command)
{
    return message != NULL && length >= 9U &&
           message[0] == PS37_SYSEX_START &&
           message[1] == PS37_NON_COMMERCIAL_ID &&
           message[2] == PS37_MAGIC_P &&
           message[3] == PS37_MAGIC_S &&
           message[4] == PS37_MAGIC_3 &&
           message[5] == PS37_MAGIC_7 &&
           message[6] == PS37_PROTOCOL_VERSION &&
           message[7] == command;
}

size_t ps37_link_make_hello(uint16_t nonce, uint8_t output[PS37_HELLO_BYTES])
{
    if (output == NULL) return 0U;
    output[0] = PS37_SYSEX_START;
    output[1] = PS37_NON_COMMERCIAL_ID;
    output[2] = PS37_MAGIC_P;
    output[3] = PS37_MAGIC_S;
    output[4] = PS37_MAGIC_3;
    output[5] = PS37_MAGIC_7;
    output[6] = PS37_PROTOCOL_VERSION;
    output[7] = PS37_COMMAND_HELLO;
    put14(output + 8, nonce);
    output[10] = PS37_SYSEX_END;
    return PS37_HELLO_BYTES;
}

size_t ps37_link_make_heartbeat(uint16_t nonce, uint16_t sequence,
                                uint8_t output[PS37_HEARTBEAT_BYTES])
{
    if (output == NULL) return 0U;
    output[0] = PS37_SYSEX_START;
    output[1] = PS37_NON_COMMERCIAL_ID;
    output[2] = PS37_MAGIC_P;
    output[3] = PS37_MAGIC_S;
    output[4] = PS37_MAGIC_3;
    output[5] = PS37_MAGIC_7;
    output[6] = PS37_PROTOCOL_VERSION;
    output[7] = PS37_COMMAND_HEARTBEAT;
    put14(output + 8, nonce);
    put14(output + 10, sequence);
    output[12] = PS37_SYSEX_END;
    return PS37_HEARTBEAT_BYTES;
}

void ps37_link_init(struct ps37_link *link, uint32_t now_ms, uint16_t nonce)
{
    if (link == NULL) return;
    memset(link, 0, sizeof(*link));
    link->started_ms = now_ms;
    link->last_hello_ms = now_ms - PS37_HELLO_INTERVAL_MS;
    link->nonce = (uint16_t)(nonce & PS37_SEQUENCE_MASK);
}

int ps37_link_receive_sysex(struct ps37_link *link,
                            const uint8_t *message,
                            size_t length,
                            uint32_t now_ms)
{
    uint16_t nonce, sequence, advance;
    if (link == NULL || link->reboot_requested || length != PS37_HEARTBEAT_BYTES ||
        !has_header(message, length, PS37_COMMAND_HEARTBEAT) ||
        message[12] != PS37_SYSEX_END) {
        return 0;
    }

    for (size_t i = 1U; i + 1U < length; ++i) {
        if (message[i] >= 0x80U) return 0;
    }

    nonce = get14(message + 8);
    sequence = get14(message + 10);
    if (nonce != link->nonce) return 0;

    /* A repeated or old sequence must not keep a detached session alive. */
    if (link->has_sequence) {
        advance = (uint16_t)((sequence - link->last_sequence) & PS37_SEQUENCE_MASK);
        if (advance == 0U || advance >= PS37_SEQUENCE_HALF_RANGE) return 0;
    }

    link->last_sequence = sequence;
    link->has_sequence = 1U;
    link->has_heartbeat = 1U;
    link->last_heartbeat_ms = now_ms;
    return 1;
}

void ps37_link_poll(struct ps37_link *link,
                    uint32_t now_ms,
                    ps37_sysex_send_fn send_sysex,
                    ps37_factory_reset_fn factory_reset,
                    void *context)
{
    uint8_t hello[PS37_HELLO_BYTES];
    if (link == NULL || link->reboot_requested) return;

    if (link->has_heartbeat) {
        if ((uint32_t)(now_ms - link->last_heartbeat_ms) >= PS37_HEARTBEAT_TIMEOUT_MS) {
            link->reboot_requested = 1U;
            if (factory_reset != NULL) factory_reset(context);
        }
        return;
    }

    if ((uint32_t)(now_ms - link->started_ms) >= PS37_STARTUP_GRACE_MS) {
        link->reboot_requested = 1U;
        if (factory_reset != NULL) factory_reset(context);
        return;
    }

    if (send_sysex != NULL &&
        (uint32_t)(now_ms - link->last_hello_ms) >= PS37_HELLO_INTERVAL_MS) {
        const size_t length = ps37_link_make_hello(link->nonce, hello);
        (void)send_sysex(hello, length, context);
        link->last_hello_ms = now_ms;
    }
}

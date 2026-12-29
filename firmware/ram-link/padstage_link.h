#ifndef PADSTAGE_LINK_H
#define PADSTAGE_LINK_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

/* PadStage37 <-> temporary SMK-37 Pro RAM application protocol. */
#define PS37_HELLO_BYTES 11U
#define PS37_HEARTBEAT_BYTES 13U
#define PS37_HELLO_INTERVAL_MS 500U
#define PS37_STARTUP_GRACE_MS 8000U
#define PS37_HEARTBEAT_TIMEOUT_MS 4500U

struct ps37_link {
    uint32_t started_ms;
    uint32_t last_hello_ms;
    uint32_t last_heartbeat_ms;
    uint16_t nonce;
    uint16_t last_sequence;
    uint8_t has_heartbeat;
    uint8_t has_sequence;
    uint8_t reboot_requested;
};

typedef int (*ps37_sysex_send_fn)(const uint8_t *message, size_t length, void *context);
typedef void (*ps37_factory_reset_fn)(void *context);

void ps37_link_init(struct ps37_link *link, uint32_t now_ms, uint16_t nonce);
int ps37_link_receive_sysex(struct ps37_link *link,
                            const uint8_t *message,
                            size_t length,
                            uint32_t now_ms);

/* Call from the RAM application's main/control task, never from an ISR.
 * The reset callback must stop/wait for active DMA, then perform a normal
 * P33 soft reset WITHOUT writing the retained usb_update_mode tag. The exact
 * return to the stock V016 screen remains a required hardware validation. */
void ps37_link_poll(struct ps37_link *link,
                    uint32_t now_ms,
                    ps37_sysex_send_fn send_sysex,
                    ps37_factory_reset_fn factory_reset,
                    void *context);

size_t ps37_link_make_hello(uint16_t nonce, uint8_t output[PS37_HELLO_BYTES]);
size_t ps37_link_make_heartbeat(uint16_t nonce, uint16_t sequence,
                                uint8_t output[PS37_HEARTBEAT_BYTES]);

#ifdef __cplusplus
}
#endif
#endif

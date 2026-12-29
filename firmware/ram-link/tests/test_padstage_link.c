#include "../padstage_link.h"

#include <assert.h>
#include <stdio.h>
#include <string.h>

struct fixture {
    unsigned hello_count;
    unsigned reset_count;
    uint8_t last_message[PS37_HELLO_BYTES];
    size_t last_length;
};

static int send_sysex(const uint8_t *message, size_t length, void *context)
{
    struct fixture *f = (struct fixture *)context;
    assert(length <= sizeof(f->last_message));
    memcpy(f->last_message, message, length);
    f->last_length = length;
    f->hello_count++;
    return 0;
}

static void factory_reset(void *context)
{
    struct fixture *f = (struct fixture *)context;
    f->reset_count++;
}

static void test_hello_and_startup_timeout(void)
{
    struct ps37_link link;
    struct fixture f = {0};
    ps37_link_init(&link, 100U, 0x1234U);
    ps37_link_poll(&link, 100U, send_sysex, factory_reset, &f);
    assert(f.hello_count == 1U);
    assert(f.last_length == PS37_HELLO_BYTES);
    assert(f.last_message[0] == 0xF0 && f.last_message[1] == 0x7D);
    assert(f.last_message[7] == 1U && f.last_message[10] == 0xF7);
    ps37_link_poll(&link, 599U, send_sysex, factory_reset, &f);
    assert(f.hello_count == 1U);
    ps37_link_poll(&link, 600U, send_sysex, factory_reset, &f);
    assert(f.hello_count == 2U);
    ps37_link_poll(&link, 8100U, send_sysex, factory_reset, &f);
    assert(f.reset_count == 1U);
    ps37_link_poll(&link, 9000U, send_sysex, factory_reset, &f);
    assert(f.reset_count == 1U);
}

static void test_heartbeat_timeout_and_nonce(void)
{
    struct ps37_link link;
    struct fixture f = {0};
    uint8_t frame[PS37_HEARTBEAT_BYTES];
    ps37_link_init(&link, 0U, 0x1234U);
    ps37_link_make_heartbeat(0x1111U, 1U, frame);
    assert(ps37_link_receive_sysex(&link, frame, sizeof(frame), 100U) == 0);
    ps37_link_make_heartbeat(0x1234U, 1U, frame);
    assert(ps37_link_receive_sysex(&link, frame, sizeof(frame), 100U) == 1);
    ps37_link_poll(&link, 4599U, send_sysex, factory_reset, &f);
    assert(f.reset_count == 0U);
    ps37_link_poll(&link, 4600U, send_sysex, factory_reset, &f);
    assert(f.reset_count == 1U);
}

static void test_duplicate_and_old_heartbeats_do_not_refresh(void)
{
    struct ps37_link link;
    struct fixture f = {0};
    uint8_t frame[PS37_HEARTBEAT_BYTES];
    ps37_link_init(&link, 0U, 0x2222U);
    ps37_link_make_heartbeat(0x2222U, 10U, frame);
    assert(ps37_link_receive_sysex(&link, frame, sizeof(frame), 100U) == 1);
    assert(ps37_link_receive_sysex(&link, frame, sizeof(frame), 4000U) == 0);
    ps37_link_make_heartbeat(0x2222U, 9U, frame);
    assert(ps37_link_receive_sysex(&link, frame, sizeof(frame), 4100U) == 0);
    ps37_link_poll(&link, 4600U, send_sysex, factory_reset, &f);
    assert(f.reset_count == 1U);
}

static void test_sequence_wrap(void)
{
    struct ps37_link link;
    uint8_t frame[PS37_HEARTBEAT_BYTES];
    ps37_link_init(&link, 0U, 0x0033U);
    ps37_link_make_heartbeat(0x0033U, 0x3FFFU, frame);
    assert(ps37_link_receive_sysex(&link, frame, sizeof(frame), 10U) == 1);
    ps37_link_make_heartbeat(0x0033U, 0U, frame);
    assert(ps37_link_receive_sysex(&link, frame, sizeof(frame), 1010U) == 1);
}

static void test_millis_wrap(void)
{
    struct ps37_link link;
    struct fixture f = {0};
    const uint32_t start = 0xFFFFFF00U;
    ps37_link_init(&link, start, 0x0033U);
    ps37_link_poll(&link, start + 100U, send_sysex, factory_reset, &f);
    assert(f.hello_count == 1U);
    ps37_link_poll(&link, start + 8001U, send_sysex, factory_reset, &f);
    assert(f.reset_count == 1U);
}

static void test_bad_frame_is_ignored(void)
{
    struct ps37_link link;
    uint8_t frame[PS37_HEARTBEAT_BYTES];
    ps37_link_init(&link, 0U, 1U);
    ps37_link_make_heartbeat(1U, 1U, frame);
    frame[4] = 0x80U;
    assert(ps37_link_receive_sysex(&link, frame, sizeof(frame), 1U) == 0);
    ps37_link_make_heartbeat(1U, 1U, frame);
    frame[12] = 0U;
    assert(ps37_link_receive_sysex(&link, frame, sizeof(frame), 1U) == 0);
}

int main(void)
{
    test_hello_and_startup_timeout();
    test_heartbeat_timeout_and_nonce();
    test_duplicate_and_old_heartbeats_do_not_refresh();
    test_sequence_wrap();
    test_millis_wrap();
    test_bad_frame_is_ignored();
    puts("PadStage37 RAM-link tests passed.");
    return 0;
}

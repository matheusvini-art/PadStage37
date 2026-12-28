#include "pdl_protocol.h"
#include "st7789.h"

#include "pico/error.h"
#include "pico/stdio.h"
#include "pico/stdlib.h"

#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <string.h>

#define PDL_FRAME_BYTES (240u * 240u * 2u)
#define PDL_HEARTBEAT_TIMEOUT_MS 1500u
#define PDL_RENDER_INTERVAL_MS 60u

typedef enum {
    ANIM_PULSE = 0,
    ANIM_WAVE = 1,
    ANIM_PARTICLES = 2,
    ANIM_SPECTRUM = 3,
    ANIM_AURORA = 4
} animation_t;

static uint8_t framebuffer[PDL_FRAME_BYTES];
static int16_t sine_lut[256];

static uint8_t rx_buffer[PDL_MAX_FRAME_SIZE];
static size_t rx_length;
static uint32_t tx_sequence = 0x80000000u;
static uint32_t active_session_id;
static uint32_t last_heartbeat_ms;
static uint32_t last_render_ms;
static uint32_t frame_counter;
static uint32_t last_rx_sequence;
static bool have_rx_sequence;
static bool session_active;
static animation_t selected_animation = ANIM_AURORA;

static uint32_t now_ms(void) {
    return to_ms_since_boot(get_absolute_time());
}

static uint16_t rgb565(uint8_t r, uint8_t g, uint8_t b) {
    return (uint16_t)(((uint16_t)(r & 0xf8u) << 8) |
                      ((uint16_t)(g & 0xfcu) << 3) |
                      ((uint16_t)b >> 3));
}

static void set_pixel(int x, int y, uint16_t color) {
    if (x < 0 || x >= 240 || y < 0 || y >= 240) {
        return;
    }
    const size_t offset = ((size_t)y * 240u + (size_t)x) * 2u;
    framebuffer[offset] = (uint8_t)(color >> 8);
    framebuffer[offset + 1u] = (uint8_t)color;
}

static void fill_frame(uint16_t color) {
    const uint8_t hi = (uint8_t)(color >> 8);
    const uint8_t lo = (uint8_t)color;
    for (size_t i = 0; i < PDL_FRAME_BYTES; i += 2u) {
        framebuffer[i] = hi;
        framebuffer[i + 1u] = lo;
    }
}

static void fill_rect(int x, int y, int width, int height, uint16_t color) {
    for (int yy = y; yy < y + height; ++yy) {
        for (int xx = x; xx < x + width; ++xx) {
            set_pixel(xx, yy, color);
        }
    }
}

static void draw_disc(int cx, int cy, int radius, uint16_t color) {
    const int r2 = radius * radius;
    for (int y = -radius; y <= radius; ++y) {
        for (int x = -radius; x <= radius; ++x) {
            if ((x * x + y * y) <= r2) {
                set_pixel(cx + x, cy + y, color);
            }
        }
    }
}

static int sine_value(uint32_t phase) {
    return (int)sine_lut[phase & 255u];
}

static void build_sine_table(void) {
    for (unsigned i = 0; i < 256u; ++i) {
        const float angle = ((float)i * 6.28318530718f) / 256.0f;
        sine_lut[i] = (int16_t)(sinf(angle) * 32767.0f);
    }
}

static void draw_test_pattern(void) {
    static const uint16_t colors[8] = {
        0x0000u, 0xffffu, 0xf800u, 0x07e0u,
        0x001fu, 0x07ffu, 0xf81fu, 0xffe0u
    };
    for (int i = 0; i < 8; ++i) {
        fill_rect(i * 30, 0, 30, 240, colors[i]);
    }
    st7789_blit_rgb565_be(framebuffer, sizeof(framebuffer));
}

static void render_pulse(uint32_t tick) {
    fill_frame(rgb565(3u, 12u, 25u));
    const int radius = 28 + (int)((tick * 2u) % 78u);
    const int radius2 = radius * radius;
    const uint16_t outer = rgb565(20u, 120u, 230u);
    const uint16_t inner = rgb565(80u, 225u, 255u);

    for (int y = 0; y < 240; ++y) {
        for (int x = 0; x < 240; ++x) {
            const int dx = x - 120;
            const int dy = y - 120;
            const int d2 = dx * dx + dy * dy;
            const int delta = d2 > radius2 ? d2 - radius2 : radius2 - d2;
            if (delta < radius * 8) {
                set_pixel(x, y, delta < radius * 3 ? inner : outer);
            }
        }
    }
}

static void render_wave(uint32_t tick) {
    fill_frame(rgb565(4u, 11u, 24u));
    for (int x = 0; x < 240; ++x) {
        const int wave = sine_value((uint32_t)x * 2u + tick * 3u);
        const int center = 120 + (wave * 34) / 32767;
        for (int line = -2; line <= 2; ++line) {
            const int y = center + line;
            const uint8_t green = (uint8_t)(165u + (unsigned)(line + 2) * 15u);
            for (int yy = y - 1; yy <= y + 1; ++yy) {
                set_pixel(x, yy, rgb565(35u, green, 245u));
            }
        }
        const int second = 120 + (sine_value((uint32_t)x + tick * 2u + 64u) * 52) / 32767;
        set_pixel(x, second, rgb565(155u, 80u, 245u));
    }
}

static void render_particles(uint32_t tick) {
    fill_frame(rgb565(2u, 9u, 22u));
    for (unsigned i = 0; i < 30u; ++i) {
        const uint32_t phase = tick * 2u + i * 23u;
        const int x = 120 + (sine_value(phase) * 92) / 32767;
        const int y = 120 + (sine_value(phase * 3u + 47u) * 92) / 32767;
        const int radius = 2 + (int)(i % 3u);
        const uint8_t r = (uint8_t)(45u + (i * 17u) % 150u);
        const uint8_t g = (uint8_t)(155u + (i * 7u) % 90u);
        const uint8_t b = (uint8_t)(190u + (i * 11u) % 65u);
        draw_disc(x, y, radius, rgb565(r, g, b));
    }
}

static void render_spectrum(uint32_t tick) {
    fill_frame(rgb565(3u, 10u, 20u));
    for (int i = 0; i < 18; ++i) {
        const int amplitude = sine_value(tick * 3u + (uint32_t)i * 13u);
        const int height = 12 + ((amplitude < 0 ? -amplitude : amplitude) * 150) / 32767;
        const int x = 5 + i * 13;
        const uint8_t red = (uint8_t)(25u + (unsigned)i * 8u);
        const uint8_t green = (uint8_t)(205u - (unsigned)i * 4u);
        const uint8_t blue = (uint8_t)(130u + (unsigned)i * 6u);
        fill_rect(x, 220 - height, 8, height, rgb565(red, green, blue));
    }
    fill_rect(5, 222, 230, 2, rgb565(40u, 110u, 145u));
}

static void render_aurora(uint32_t tick) {
    fill_frame(rgb565(2u, 7u, 19u));
    for (int y = 0; y < 240; ++y) {
        for (int x = 0; x < 240; ++x) {
            const int a = sine_value((uint32_t)x + (uint32_t)y * 2u + tick * 2u);
            const int b = sine_value((uint32_t)x * 2u - (uint32_t)y + tick * 3u + 71u);
            int glow = (a + b / 2) / 3;
            if (glow > 0) {
                const uint8_t r = (uint8_t)(12 + (glow * 35) / 32767);
                const uint8_t g = (uint8_t)(35 + (glow * 175) / 32767);
                const uint8_t blue = (uint8_t)(95 + (glow * 150) / 32767);
                set_pixel(x, y, rgb565(r, g, blue));
            }
        }
    }
}

static void render_animation(void) {
    switch (selected_animation) {
        case ANIM_PULSE: render_pulse(frame_counter); break;
        case ANIM_WAVE: render_wave(frame_counter); break;
        case ANIM_PARTICLES: render_particles(frame_counter); break;
        case ANIM_SPECTRUM: render_spectrum(frame_counter); break;
        case ANIM_AURORA:
        default: render_aurora(frame_counter); break;
    }

    st7789_blit_rgb565_be(framebuffer, sizeof(framebuffer));
    ++frame_counter;
}

static void send_frame(uint8_t type, uint32_t session_id,
                       const uint8_t *payload, uint16_t payload_length) {
    uint8_t packet[PDL_MAX_FRAME_SIZE];
    const size_t packet_length = pdl_encode_frame(
        packet, sizeof(packet), type, tx_sequence++, session_id,
        payload, payload_length);

    if (packet_length != 0u) {
        (void)stdio_put_string((const char *)packet, (int)packet_length, false, false);
        stdio_flush();
    }
}

static void send_status(uint8_t state) {
    uint8_t payload[7] = {
        state,
        (uint8_t)selected_animation,
        240u, 0u,
        240u, 0u,
        1u // 1 = painel de bancada independente; não é a LCD do SMK
    };
    send_frame(PDL_TYPE_STATUS, active_session_id, payload, sizeof(payload));
}

static void send_error(uint8_t error_code) {
    send_frame(PDL_TYPE_ERROR, active_session_id, &error_code, 1u);
}

static bool sequence_is_new(uint32_t sequence) {
    if (!have_rx_sequence) {
        last_rx_sequence = sequence;
        have_rx_sequence = true;
        return true;
    }

    if ((int32_t)(sequence - last_rx_sequence) <= 0) {
        return false;
    }

    last_rx_sequence = sequence;
    return true;
}

static void handle_frame(const pdl_frame_t *frame) {
    if (frame->type == PDL_TYPE_HELLO) {
        have_rx_sequence = false;
        (void)sequence_is_new(frame->sequence);
        const uint8_t capabilities[8] = {
            1u, 0u,       // PDL major/minor
            240u, 0u,     // width
            240u, 0u,     // height
            1u,           // pixel format: RGB565
            1u            // device mode: bench panel
        };
        send_frame(PDL_TYPE_HELLO_ACK, frame->session_id,
                   capabilities, sizeof(capabilities));
        return;
    }

    if (!sequence_is_new(frame->sequence)) {
        send_error(1u); // stale or repeated sequence
        return;
    }

    switch (frame->type) {
        case PDL_TYPE_SESSION_BEGIN:
            if (frame->session_id == 0u) {
                send_error(2u);
                return;
            }
            active_session_id = frame->session_id;
            session_active = true;
            last_heartbeat_ms = now_ms();
            selected_animation = ANIM_AURORA;
            send_status(1u);
            break;

        case PDL_TYPE_SESSION_END:
            if (session_active && frame->session_id == active_session_id) {
                session_active = false;
                selected_animation = ANIM_AURORA;
                draw_test_pattern();
                send_status(0u);
            }
            break;

        case PDL_TYPE_HEARTBEAT:
            if (session_active && frame->session_id == active_session_id) {
                last_heartbeat_ms = now_ms();
                send_status(1u);
            }
            break;

        case PDL_TYPE_ANIMATION_SELECT:
            if (!session_active || frame->session_id != active_session_id ||
                frame->payload_length < 1u || frame->payload[0] > 4u) {
                send_error(3u);
                return;
            }
            selected_animation = (animation_t)frame->payload[0];
            last_heartbeat_ms = now_ms();
            last_render_ms = 0u;
            send_status(1u);
            break;

        default:
            send_error(4u); // command not implemented in bench firmware
            break;
    }
}

static void parser_resync(void) {
    static const uint8_t magic[4] = {0x50u, 0x44u, 0x4cu, 0x31u};

    for (size_t start = 1u; start < rx_length; ++start) {
        const size_t remaining = rx_length - start;
        const size_t compare = remaining < sizeof(magic) ? remaining : sizeof(magic);
        if (memcmp(&rx_buffer[start], magic, compare) == 0) {
            memmove(rx_buffer, &rx_buffer[start], remaining);
            rx_length = remaining;
            return;
        }
    }
    rx_length = 0u;
}

static void parser_feed(uint8_t byte) {
    if (rx_length >= sizeof(rx_buffer)) {
        rx_length = 0u;
    }
    rx_buffer[rx_length++] = byte;

    for (;;) {
        if (rx_length == 0u) {
            return;
        }

        static const uint8_t magic[4] = {0x50u, 0x44u, 0x4cu, 0x31u};
        if (rx_length < sizeof(magic)) {
            if (memcmp(rx_buffer, magic, rx_length) != 0) {
                parser_resync();
                continue;
            }
            return;
        }

        if (memcmp(rx_buffer, magic, sizeof(magic)) != 0) {
            parser_resync();
            continue;
        }

        if (rx_length < PDL_HEADER_SIZE) {
            return;
        }

        const uint16_t payload_length =
            (uint16_t)((uint16_t)rx_buffer[14] |
                       ((uint16_t)rx_buffer[15] << 8));
        if (payload_length > PDL_MAX_PAYLOAD) {
            parser_resync();
            continue;
        }

        const size_t expected = PDL_HEADER_SIZE +
                                (size_t)payload_length + PDL_CRC_SIZE;
        if (rx_length < expected) {
            return;
        }

        pdl_frame_t frame;
        const pdl_decode_result_t result =
            pdl_decode_frame(rx_buffer, expected, &frame);
        if (result == PDL_DECODE_OK) {
            handle_frame(&frame);
            rx_length = 0u;
        } else {
            parser_resync();
        }
        return;
    }
}

int main(void) {
    stdio_init_all();
    build_sine_table();
    st7789_init();
    draw_test_pattern();

    for (;;) {
        const int incoming = getchar_timeout_us(0u);
        if (incoming != PICO_ERROR_TIMEOUT && incoming >= 0) {
            parser_feed((uint8_t)incoming);
        }

        const uint32_t now = now_ms();
        if (session_active &&
            (uint32_t)(now - last_heartbeat_ms) > PDL_HEARTBEAT_TIMEOUT_MS) {
            session_active = false;
            draw_test_pattern();
            send_status(0u);
        }

        if (session_active &&
            (uint32_t)(now - last_render_ms) >= PDL_RENDER_INTERVAL_MS) {
            render_animation();
            last_render_ms = now;
        }

        tight_loop_contents();
    }
}

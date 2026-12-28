#include "pdl_protocol.h"

#include <string.h>

static const uint8_t PDL_MAGIC[4] = {0x50u, 0x44u, 0x4cu, 0x31u};

static uint16_t read_u16_le(const uint8_t *p) {
    return (uint16_t)((uint16_t)p[0] | ((uint16_t)p[1] << 8));
}

static uint32_t read_u32_le(const uint8_t *p) {
    return (uint32_t)p[0] |
           ((uint32_t)p[1] << 8) |
           ((uint32_t)p[2] << 16) |
           ((uint32_t)p[3] << 24);
}

static void write_u16_le(uint8_t *p, uint16_t value) {
    p[0] = (uint8_t)(value & 0xffu);
    p[1] = (uint8_t)(value >> 8);
}

static void write_u32_le(uint8_t *p, uint32_t value) {
    p[0] = (uint8_t)(value & 0xffu);
    p[1] = (uint8_t)((value >> 8) & 0xffu);
    p[2] = (uint8_t)((value >> 16) & 0xffu);
    p[3] = (uint8_t)((value >> 24) & 0xffu);
}

uint32_t pdl_crc32(const uint8_t *data, size_t length) {
    uint32_t crc = 0xffffffffu;
    if (data == NULL && length != 0u) {
        return 0u;
    }

    for (size_t i = 0; i < length; ++i) {
        crc ^= data[i];
        for (unsigned bit = 0; bit < 8u; ++bit) {
            const uint32_t mask = (uint32_t)-(int32_t)(crc & 1u);
            crc = (crc >> 1) ^ (0xedb88320u & mask);
        }
    }

    return crc ^ 0xffffffffu;
}

pdl_decode_result_t pdl_decode_frame(const uint8_t *data, size_t length,
                                     pdl_frame_t *out) {
    if (data == NULL || out == NULL) {
        return PDL_DECODE_NULL;
    }
    if (length < (PDL_HEADER_SIZE + PDL_CRC_SIZE)) {
        return PDL_DECODE_TOO_SHORT;
    }
    if (memcmp(data, PDL_MAGIC, sizeof(PDL_MAGIC)) != 0) {
        return PDL_DECODE_MAGIC;
    }
    if (data[4] != PDL_VERSION) {
        return PDL_DECODE_VERSION;
    }

    const uint16_t payload_length = read_u16_le(&data[14]);
    if (payload_length > PDL_MAX_PAYLOAD ||
        length != (PDL_HEADER_SIZE + (size_t)payload_length + PDL_CRC_SIZE)) {
        return PDL_DECODE_LENGTH;
    }

    const uint32_t expected_crc = read_u32_le(&data[PDL_HEADER_SIZE + payload_length]);
    const uint32_t actual_crc = pdl_crc32(data, PDL_HEADER_SIZE + payload_length);
    if (expected_crc != actual_crc) {
        return PDL_DECODE_CRC;
    }

    out->type = data[5];
    out->sequence = read_u32_le(&data[6]);
    out->session_id = read_u32_le(&data[10]);
    out->payload_length = payload_length;
    out->payload = &data[PDL_HEADER_SIZE];
    return PDL_DECODE_OK;
}

size_t pdl_encode_frame(uint8_t *out, size_t capacity, uint8_t type,
                        uint32_t sequence, uint32_t session_id,
                        const uint8_t *payload, uint16_t payload_length) {
    const size_t total = PDL_HEADER_SIZE + (size_t)payload_length + PDL_CRC_SIZE;
    if (out == NULL || payload_length > PDL_MAX_PAYLOAD || capacity < total ||
        (payload == NULL && payload_length != 0u)) {
        return 0u;
    }

    memcpy(out, PDL_MAGIC, sizeof(PDL_MAGIC));
    out[4] = PDL_VERSION;
    out[5] = type;
    write_u32_le(&out[6], sequence);
    write_u32_le(&out[10], session_id);
    write_u16_le(&out[14], payload_length);

    if (payload_length != 0u) {
        memcpy(&out[PDL_HEADER_SIZE], payload, payload_length);
    }

    const uint32_t crc = pdl_crc32(out, PDL_HEADER_SIZE + payload_length);
    write_u32_le(&out[PDL_HEADER_SIZE + payload_length], crc);
    return total;
}

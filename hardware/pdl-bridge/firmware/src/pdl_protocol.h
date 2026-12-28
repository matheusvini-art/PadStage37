#ifndef PADSTAGE_PDL_PROTOCOL_H
#define PADSTAGE_PDL_PROTOCOL_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define PDL_VERSION 1u
#define PDL_HEADER_SIZE 16u
#define PDL_CRC_SIZE 4u
#define PDL_MAX_PAYLOAD 4096u
#define PDL_MAX_FRAME_SIZE (PDL_HEADER_SIZE + PDL_MAX_PAYLOAD + PDL_CRC_SIZE)

typedef enum {
    PDL_TYPE_HELLO = 0x01,
    PDL_TYPE_HELLO_ACK = 0x02,
    PDL_TYPE_SESSION_BEGIN = 0x10,
    PDL_TYPE_SESSION_END = 0x11,
    PDL_TYPE_HEARTBEAT = 0x12,
    PDL_TYPE_FRAME_BEGIN = 0x20,
    PDL_TYPE_FRAME_CHUNK = 0x21,
    PDL_TYPE_FRAME_COMMIT = 0x22,
    PDL_TYPE_ANIMATION_SELECT = 0x30,
    PDL_TYPE_STATUS = 0x40,
    PDL_TYPE_ERROR = 0x7f
} pdl_type_t;

typedef struct {
    uint8_t type;
    uint32_t sequence;
    uint32_t session_id;
    uint16_t payload_length;
    const uint8_t *payload;
} pdl_frame_t;

typedef enum {
    PDL_DECODE_OK = 0,
    PDL_DECODE_NULL,
    PDL_DECODE_TOO_SHORT,
    PDL_DECODE_MAGIC,
    PDL_DECODE_VERSION,
    PDL_DECODE_LENGTH,
    PDL_DECODE_CRC
} pdl_decode_result_t;

uint32_t pdl_crc32(const uint8_t *data, size_t length);
pdl_decode_result_t pdl_decode_frame(const uint8_t *data, size_t length,
                                     pdl_frame_t *out);
size_t pdl_encode_frame(uint8_t *out, size_t capacity, uint8_t type,
                        uint32_t sequence, uint32_t session_id,
                        const uint8_t *payload, uint16_t payload_length);

#endif

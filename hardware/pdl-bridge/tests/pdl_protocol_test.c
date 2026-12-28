#include "pdl_protocol.h"

#include <assert.h>
#include <stdio.h>
#include <string.h>

int main(void) {
    static const uint8_t vector[] = "123456789";
    assert(pdl_crc32(vector, 9u) == 0xcbf43926u);

    const uint8_t payload[] = {4u, 0u};
    uint8_t encoded[PDL_MAX_FRAME_SIZE];
    const size_t length = pdl_encode_frame(
        encoded, sizeof(encoded), PDL_TYPE_ANIMATION_SELECT,
        7u, 0x50444731u, payload, sizeof(payload));
    assert(length == PDL_HEADER_SIZE + sizeof(payload) + PDL_CRC_SIZE);

    pdl_frame_t decoded;
    assert(pdl_decode_frame(encoded, length, &decoded) == PDL_DECODE_OK);
    assert(decoded.type == PDL_TYPE_ANIMATION_SELECT);
    assert(decoded.sequence == 7u);
    assert(decoded.session_id == 0x50444731u);
    assert(decoded.payload_length == sizeof(payload));
    assert(memcmp(decoded.payload, payload, sizeof(payload)) == 0);

    assert(pdl_decode_frame(encoded, length - 1u, &decoded) == PDL_DECODE_LENGTH);
    assert(pdl_decode_frame(encoded, 3u, &decoded) == PDL_DECODE_TOO_SHORT);

    uint8_t damaged[PDL_MAX_FRAME_SIZE];
    memcpy(damaged, encoded, length);
    damaged[length - 5u] ^= 0x01u;
    assert(pdl_decode_frame(damaged, length, &decoded) == PDL_DECODE_CRC);

    damaged[0] = 0u;
    assert(pdl_decode_frame(damaged, length, &decoded) == PDL_DECODE_MAGIC);

    assert(pdl_encode_frame(encoded, 8u, PDL_TYPE_HELLO, 1u, 1u,
                            NULL, 0u) == 0u);
    assert(pdl_encode_frame(encoded, sizeof(encoded), PDL_TYPE_HELLO, 1u, 1u,
                            payload, (uint16_t)(PDL_MAX_PAYLOAD + 1u)) == 0u);

    puts("PDL C tests passed: CRC32, framing, sequence fields, bounds and corruption.");
    return 0;
}

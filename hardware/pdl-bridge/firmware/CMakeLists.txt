cmake_minimum_required(VERSION 3.13)

include($ENV{PICO_SDK_PATH}/external/pico_sdk_import.cmake)

project(pdl_bridge_bench C CXX ASM)
set(CMAKE_C_STANDARD 11)
set(CMAKE_CXX_STANDARD 17)

pico_sdk_init()

add_executable(pdl_bridge_bench
    src/main.c
    src/pdl_protocol.c
    src/st7789.c
)

target_include_directories(pdl_bridge_bench PRIVATE
    src
)

target_link_libraries(pdl_bridge_bench
    pico_stdlib
    hardware_spi
    m
)

target_compile_definitions(pdl_bridge_bench PRIVATE
    PICO_STDIO_USB_CONNECT_WAIT_TIMEOUT_MS=0
)

pico_enable_stdio_usb(pdl_bridge_bench 1)
pico_enable_stdio_uart(pdl_bridge_bench 0)

pico_add_extra_outputs(pdl_bridge_bench)

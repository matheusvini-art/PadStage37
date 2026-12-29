cmake_minimum_required(VERSION 3.22.1)
project(padstage_audio LANGUAGES C CXX)

include(FetchContent)
find_package(oboe REQUIRED CONFIG)

# sfizz: BSD-2-Clause SFZ sampler with demand-loaded sample streaming.
set(SFIZZ_JACK OFF CACHE BOOL "" FORCE)
set(SFIZZ_RENDER OFF CACHE BOOL "" FORCE)
set(SFIZZ_BENCHMARKS OFF CACHE BOOL "" FORCE)
set(SFIZZ_TESTS OFF CACHE BOOL "" FORCE)
set(SFIZZ_DEMOS OFF CACHE BOOL "" FORCE)
set(SFIZZ_DEVTOOLS OFF CACHE BOOL "" FORCE)
set(SFIZZ_SHARED ON CACHE BOOL "" FORCE)
set(SFIZZ_USE_SNDFILE OFF CACHE BOOL "" FORCE)
set(SFIZZ_GIT_SUBMODULE_CHECK OFF CACHE BOOL "" FORCE)
set(SFIZZ_RECOMPILE_FAUST OFF CACHE BOOL "" FORCE)
FetchContent_Declare(sfizz
    GIT_REPOSITORY https://github.com/sfztools/sfizz.git
    GIT_TAG 4e70dc0bef53b41f2853ed46e26f5911114c92d0
    GIT_SHALLOW FALSE
    GIT_SUBMODULES_RECURSE TRUE
)
FetchContent_MakeAvailable(sfizz)

# FluidSynth: LGPL-2.1 dynamic library for SoundFont 2/3 support.
# Keep it dynamically linked so users can replace a modified LGPL library.
set(BUILD_SHARED_LIBS ON CACHE BOOL "" FORCE)
set(osal cpp11 CACHE STRING "" FORCE)
foreach(option_name
    enable-alsa enable-aufile enable-dbus enable-jack enable-ladspa
    enable-libsndfile enable-midishare enable-opensles enable-oboe
    enable-network enable-oss enable-dsound enable-wasapi enable-waveout
    enable-portaudio enable-pulseaudio enable-pipewire enable-readline
    enable-sdl3 enable-systemd enable-openmp enable-native-dls enable-signalsmith)
    set(\${option_name} OFF CACHE BOOL "" FORCE)
endforeach()
FetchContent_Declare(fluidsynth
    GIT_REPOSITORY https://github.com/FluidSynth/fluidsynth.git
    GIT_TAG 60f610be7eac80b1c44b2b95d13ccacdddf2ed7f
    GIT_SHALLOW FALSE
    GIT_SUBMODULES_RECURSE TRUE
)
FetchContent_MakeAvailable(fluidsynth)

add_library(padstage_audio SHARED
    native_audio_output.cpp
    padstage_audio_engine.cpp
)
target_compile_features(padstage_audio PRIVATE cxx_std_17)
target_compile_options(padstage_audio PRIVATE
    -Wall -Wextra -Werror=return-type -fvisibility=hidden
)
target_link_libraries(padstage_audio PRIVATE
    oboe::oboe
    sfizz::shared
    libfluidsynth
    log android
)

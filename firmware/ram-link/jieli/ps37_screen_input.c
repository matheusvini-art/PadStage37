/*
 * Physical control forwarding for the PadStage37 screen-only RAM image.
 * Audio stays on Android; this target forwards the SMK controls as USB MIDI.
 */
#include "hal_input.h"
#include "hal_midi.h"
#include "pro_animation.h"

#include <stdint.h>

static uint8_t encoder_value[SMK_NUM_ENCODERS] = {64,64,64,64,64,64,64,64};

static uint8_t clamp7(int value)
{
    if (value < 0) return 0;
    if (value > 127) return 127;
    return (uint8_t)value;
}

static uint8_t key_note(uint8_t index)
{
    return clamp7(48 + (int)index);
}

static uint8_t pad_note(uint8_t index)
{
    return clamp7(36 + (int)index);
}

/* Fast scan-task callbacks: no UI and no local synth. */
static void key_audio(uint8_t index, bool pressed, uint8_t velocity)
{
    uint8_t note = key_note(index);
    if (pressed) hal_midi_send_note_on(0, note, velocity ? velocity : 100);
    else hal_midi_send_note_off(0, note, 0);
}

static void pad_audio(uint8_t index, bool pressed, uint8_t velocity)
{
    uint8_t note = pad_note(index);
    if (pressed) hal_midi_send_note_on(9, note, velocity ? velocity : 115);
    else hal_midi_send_note_off(9, note, 0);
}

/* GUI/control-task callbacks: animation state and non-audio controls. */
static void key_visual(uint8_t index, bool pressed, uint8_t velocity)
{
    (void)velocity;
    viz_note(key_note(index), pressed ? 1U : 0U);
}

static void pad_visual(uint8_t index, bool pressed, uint8_t velocity)
{
    (void)velocity;
    viz_note(pad_note(index), pressed ? 1U : 0U);
}

static void pad_pressure(uint8_t index, uint8_t pressure)
{
    hal_midi_send_poly_pressure(9, pad_note(index), pressure);
}

static void encoder(uint8_t index, int8_t delta)
{
    if (index >= SMK_NUM_ENCODERS || delta == 0) return;
    encoder_value[index] = clamp7((int)encoder_value[index] + (int)delta);
    hal_midi_send_cc(0, (uint8_t)(16U + index), encoder_value[index]);
}

static void wheel(SmkWheel which, int16_t value)
{
    if (which == SMK_WHEEL_PITCH) {
        int32_t bend = (int32_t)value + 8192;
        if (bend < 0) bend = 0;
        if (bend > 16383) bend = 16383;
        hal_midi_send_pitch_bend(0, (uint16_t)bend);
    } else {
        hal_midi_send_cc(0, MIDI_CC_MOD_WHEEL, clamp7(value));
    }
}

static void fader(uint8_t index, uint8_t value)
{
    if (index >= SMK_NUM_FADERS) return;
    if (index == 2) hal_midi_send_cc(0, MIDI_CC_VOLUME, value);
    else hal_midi_send_cc(0, (uint8_t)(11U + index), value);
}

static void button(SmkButton index, bool pressed)
{
    if (index >= SMK_BTN_COUNT) return;
    hal_midi_send_cc(0, (uint8_t)(32U + (uint8_t)index), pressed ? 127 : 0);
}

void ps37_screen_input_init(void)
{
    const HalInputListener queued = {
        .on_key = key_visual,
        .on_pad = pad_visual,
        .on_pad_pressure = pad_pressure,
        .on_encoder = encoder,
        .on_wheel = wheel,
        .on_fader = fader,
        .on_button = button
    };
    const HalInputAudioListener fast = {
        .on_key_audio = key_audio,
        .on_pad_audio = pad_audio,
        .on_pad_pressure_audio = NULL
    };
    hal_input_init(&queued);
    hal_input_init_audio(&fast);
}

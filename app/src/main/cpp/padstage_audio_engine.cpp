#include "padstage_audio_engine.h"

#include <sfizz.h>
#include <fluidsynth.h>

#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <chrono>
#include <cstdio>
#include <cstring>
#include <limits>
#include <new>
#include <string>
#include <thread>

namespace padstage {
namespace {
constexpr size_t kQueueSize = 1024;
constexpr size_t kMirrorCapacity = 32768;
constexpr int kMaxSamples = 128;
constexpr size_t kMaxSampleBytes = 128u * 1024u * 1024u;
constexpr int kMaxZones = 128;
constexpr float kPi = 3.14159265358979323846f;

uint64_t nowNs() noexcept {
    return static_cast<uint64_t>(
            std::chrono::duration_cast<std::chrono::nanoseconds>(
                    std::chrono::steady_clock::now().time_since_epoch()).count());
}
float clampf(float x, float lo, float hi) noexcept { return std::max(lo, std::min(hi, x)); }
int clampi(int x, int lo, int hi) noexcept { return std::max(lo, std::min(hi, x)); }
float dbToGain(float db) noexcept { return std::pow(10.0f, db / 20.0f); }

enum class EventType : uint8_t {
    MidiOn, MidiOff, MidiCc, MidiPitch, MidiPressure, MidiPolyPressure, DeviceRelease,
    VoiceOn, VoiceOff, Pad, Tone, Noise, SetPerformance, SetMix, SetLayerVolume,
    SetFocus, StopAll, LoadSample, LoadZone, PlaySample
};
enum class VoiceType : uint8_t { Instrument, Pad, Tone, Noise, Sample };
enum class SamplerKind : int { None = 0, Sfz = 1, Sf2 = 2 };

struct PadConfig {
    int note = -1, sound = 0, sampleHash = 0;
    float volume = 1.0f, pitch = 1.0f, pan = 0.0f, low = 0.0f, high = 0.0f;
};
struct PerformanceConfig {
    int timbres[4]{};
    float volumes[4]{1.0f, 0.0f, 0.0f, 0.0f};
    float brightness = 1.0f, velocityCurve = 1.0f;
    int transpose = 0, octave = 0, splitNote = 48;
    bool split = true, channel10 = false, fixedPads = false;
    int padCount = 0;
    PadConfig pads[AudioEngine::kMaxPads]{};
};
struct MixConfig {
    float master = 0.8f, drums = 0.9f, keys = 0.5f;
    float delayMix = 0.15f, reverbMix = 0.25f, ambienceMix = 0.2f, chorusMix = 0.0f;
    float feedback = 0.35f, delaySeconds = 0.45f, reverbSize = 2.0f;
    float lowDb = 0.0f, midDb = 0.0f, highDb = 0.0f;
    bool muteDrums = false, muteKeys = false, mono = false;
    int soloBus = 0;
    float faders[4]{1.0f, 0.0f, 0.0f, 0.0f};
    float layerReverb[4]{0.2f, 0.2f, 0.2f, 0.2f};
};
struct SampleData {
    int keyHash = 0;
    int sampleRate = AudioEngine::kSampleRate;
    std::vector<float> mono;
};
struct SampleZone {
    SampleData* sample = nullptr;
    int timbre = 0, root = 60, low = 0, high = 127, minVelocity = 1, maxVelocity = 127;
    int loopStart = -1, loopEnd = -1;
    float gain = 1.0f;
};
struct Event {
    EventType type = EventType::StopAll;
    int device = -1, channel = 0, a = 0, b = 0, c = 0, d = 0;
    float f0 = 0, f1 = 0, f2 = 0, f3 = 0, f4 = 0, f5 = 0;
    uint64_t queuedAt = 0;
    PerformanceConfig performance{};
    MixConfig mix{};
    SampleData* sample = nullptr;
    SampleZone zone{};
};
struct QueueCell {
    std::atomic<size_t> sequence{0};
    Event event{};
};

class EventQueue {
public:
    EventQueue() {
        for (size_t i = 0; i < kQueueSize; ++i) cells_[i].sequence.store(i, std::memory_order_relaxed);
    }
    bool push(const Event& event) noexcept {
        size_t pos = enqueue_.load(std::memory_order_relaxed);
        for (;;) {
            QueueCell& cell = cells_[pos & (kQueueSize - 1)];
            size_t seq = cell.sequence.load(std::memory_order_acquire);
            intptr_t diff = static_cast<intptr_t>(seq) - static_cast<intptr_t>(pos);
            if (diff == 0) {
                if (enqueue_.compare_exchange_weak(pos, pos + 1, std::memory_order_relaxed)) {
                    cell.event = event;
                    cell.sequence.store(pos + 1, std::memory_order_release);
                    return true;
                }
            } else if (diff < 0) {
                return false;
            } else {
                pos = enqueue_.load(std::memory_order_relaxed);
            }
        }
    }
    bool pop(Event& event) noexcept {
        size_t pos = dequeue_.load(std::memory_order_relaxed);
        QueueCell& cell = cells_[pos & (kQueueSize - 1)];
        size_t seq = cell.sequence.load(std::memory_order_acquire);
        intptr_t diff = static_cast<intptr_t>(seq) - static_cast<intptr_t>(pos + 1);
        if (diff != 0) return false;
        if (!dequeue_.compare_exchange_strong(pos, pos + 1, std::memory_order_relaxed)) return false;
        event = cell.event;
        cell.sequence.store(pos + kQueueSize, std::memory_order_release);
        return true;
    }
    uint64_t depth() const noexcept {
        return static_cast<uint64_t>(enqueue_.load(std::memory_order_relaxed)
                - dequeue_.load(std::memory_order_relaxed));
    }
private:
    alignas(64) std::array<QueueCell, kQueueSize> cells_{};
    alignas(64) std::atomic<size_t> enqueue_{0};
    alignas(64) std::atomic<size_t> dequeue_{0};
};

struct SamplerState {
    SamplerKind kind = SamplerKind::None;
    sfizz_synth_t* sfz = nullptr;
    fluid_settings_t* settings = nullptr;
    fluid_synth_t* fluid = nullptr;
    int soundFontId = -1;
    ~SamplerState() {
        if (sfz) sfizz_free(sfz);
        if (fluid) delete_fluid_synth(fluid);
        if (settings) delete_fluid_settings(settings);
    }
};

struct ChannelState {
    int device = -1, channel = -1;
    bool sustain = false;
    float volume = 1.0f, expression = 1.0f, pan = 0.0f, bend = 0.0f;
    float pressure = 1.0f, modulation = 0.0f, brightness = 1.0f;
    float reverbSend = 1.0f, chorusSend = 1.0f;
    int bendRange = 2, bendCents = 0;
    int rpnMsb = 127, rpnLsb = 127;
    bool used = false;
};

struct Voice {
    bool active = false, keyDown = true, pad = false, sampleLoop = false, samplerProxy = false;
    int layer = -1;
    uint64_t pressId = 0;
    VoiceType type = VoiceType::Instrument;
    int id = 0, timbre = 0, sound = -1, note = -1, device = -1, channel = 0, delayFrames = 0;
    int noiseFilter = 0, loopStart = -1, loopEnd = -1, sampleRate = AudioEngine::kSampleRate;
    const SampleData* sample = nullptr;
    double samplePosition = 0.0;
    float frequency = 440.0f, endFrequency = 440.0f, phase = 0.0f;
    float age = 0.0f, duration = 1.0f, amplitude = 0.0f, pan = 0.0f;
    float attack = 0.005f, decay = 0.1f, sustain = 0.85f;
    float releaseAt = -1.0f, releaseSeconds = 0.25f;
    float brightness = 1.0f, layerGain = 1.0f, previousNoise = 0.0f;
};

struct MirrorRing {
    alignas(64) std::array<float, kMirrorCapacity * 2> data{};
    alignas(64) std::atomic<uint64_t> writeFrame{0};
    alignas(64) std::atomic<uint64_t> readFrame{0};
    std::atomic<uint64_t> underruns{0}, overruns{0};
    double readPosition = 0.0;
    std::atomic<float> correction{1.0f};
    uint64_t targetFrames = 384;
};
} // namespace

struct AudioEngine::Impl {
    EventQueue events;
    std::atomic<uint64_t> midiOverflows{0}, midiProcessed{0}, renderUnderruns{0};
    std::atomic<float> meterPeak{0.0f}, meterRms{0.0f};
    std::atomic<int> activeVoices{0}, samplerKindPublished{0};
    std::atomic<bool> mirrorOn{false}, recording{false};
    std::atomic<uint64_t> renderActive{0};
    std::atomic<uint64_t> midiLatency[256]{};
    std::atomic<uint64_t> renderLatency[512]{};
    std::atomic<uint64_t> midiLatencyCount{0}, renderLatencyCount{0};
    std::atomic<uint64_t> midiLatencyCursor{0}, renderLatencyCursor{0};
    std::atomic<uint64_t> lastRenderNs{0}, maxRenderNs{0};
    std::atomic<SamplerState*> pendingSampler{nullptr}, retiredSampler{nullptr};
    SamplerState* activeSampler = nullptr; // audio thread only
    std::mutex samplerMutex;
    std::mutex sampleMutex;
    std::vector<std::unique_ptr<SampleData>> sampleOwners; // control thread; freed only after audio stops
    SampleData* samples[kMaxSamples]{};
    int sampleCount = 0;
    size_t sampleBytes = 0;
    SampleZone zones[kMaxZones]{};
    int zoneCount = 0;
    PerformanceConfig performance{};
    MixConfig mix{};
    ChannelState channels[64]{};
    Voice voices[kMaxVoices]{};
    uint64_t nextPressId = 0;
    uint32_t noiseState = 0x1234567u;
    float focusGain = 1.0f, modulationDepth = 0.0f, modulationTarget = 0.0f;
    float dcInputL = 0, dcInputR = 0, dcOutputL = 0, dcOutputR = 0;
    float lowStateL = 0, lowStateR = 0, midStateL = 0, midStateR = 0;
    float compressorEnvelope = 0.0f, limiterGain = 1.0f;
    float compressorThreshold = .72f, compressorRatio = 3.0f;
    float compressorAttack = .0129f, compressorRelease = .000208f;
    float limiterCeiling = .94f, limiterRelease = .001f;
    float delayL[AudioEngine::kSampleRate * 2]{}, delayR[AudioEngine::kSampleRate * 2]{};
    float chorusL[4096]{}, chorusR[4096]{};
    float reverbL1[8191]{}, reverbR1[8191]{}, reverbL2[12289]{}, reverbR2[12289]{};
    int delayIndex = 0, chorusIndex = 0, reverbIndex1 = 0, reverbIndex2 = 0;
    float chorusPhase = 0.0f;
    MirrorRing mirror;
    std::vector<int16_t> recordBuffer; // allocated only by the control thread
    std::atomic<size_t> recordSamplesWritten{0};

    ChannelState& channelState(int device, int channel) noexcept {
        for (auto& state : channels)
            if (state.used && state.device == device && state.channel == channel) return state;
        for (auto& state : channels) if (!state.used) {
            state = ChannelState{};
            state.used = true; state.device = device; state.channel = channel;
            return state;
        }
        ChannelState& state = channels[(static_cast<unsigned>(device) * 17u + channel) % 64u];
        state = ChannelState{};
        state.used = true; state.device = device; state.channel = channel;
        return state;
    }

    bool push(Event event) noexcept {
        event.queuedAt = nowNs();
        if (events.push(event)) return true;
        midiOverflows.fetch_add(1, std::memory_order_relaxed);
        return false;
    }

    void collectRetired() {
        SamplerState* old = retiredSampler.exchange(nullptr, std::memory_order_acq_rel);
        delete old;
    }

    bool publishSampler(SamplerState* state) {
        std::lock_guard<std::mutex> lock(samplerMutex);
        collectRetired();
        SamplerState* replaced = pendingSampler.exchange(state, std::memory_order_acq_rel);
        delete replaced; // never published to the audio thread
        return true;
    }

    void maybeSwapSampler() noexcept {
        SamplerState* next = pendingSampler.exchange(nullptr, std::memory_order_acq_rel);
        if (!next) return;
        SamplerState* old = activeSampler;
        activeSampler = next;
        samplerKindPublished.store(static_cast<int>(next->kind), std::memory_order_release);
        if (old) {
            // Control thread deletes this after the audio thread has stopped using it.
            retiredSampler.store(old, std::memory_order_release);
        }
    }

    void midiOn(const Event& e) noexcept {
        const int note = clampi(e.a, 0, 127);
        const int velocity = clampi(e.b, 1, 127);
        if (e.d >= 0) {
            for (int i = 0; i < performance.padCount; ++i) {
                const PadConfig& p = performance.pads[i];
                if (p.note != note || p.sound < 0) continue;
                Voice v{};
                v.active = true; v.type = VoiceType::Pad; v.pad = true;
                // Worship FX pads are one-shots; the keyboard's Note Off must not cut the tail.
                v.device = -1; v.channel = -1; v.note = -1; v.keyDown = false;
                v.sound = p.sound; v.frequency = (p.sound == 7 ? 62.0f : 145.0f) * p.pitch;
                v.amplitude = clampf(p.volume * (performance.fixedPads ? 1.0f : velocity / 127.0f), 0.0f, 1.5f) * .28f;
                v.pan = p.pan; v.duration = p.sound == 6 ? 1.8f : (p.sound == 4 ? .75f : 1.0f);
                addVoice(v);
                return;
            }
        }
        ChannelState& cs = channelState(e.device, e.channel);
        int transpose = performance.transpose + 12 * performance.octave;
        int transposed = clampi(note + transpose, 0, 127);
        bool splitBass = performance.split && transposed < performance.splitNote;
        if (activeSampler && !splitBass) {
            if (activeSampler->kind == SamplerKind::Sfz)
                sfizz_send_note_on(activeSampler->sfz, 0, transposed, velocity);
            else if (activeSampler->kind == SamplerKind::Sf2)
                fluid_synth_noteon(activeSampler->fluid, e.channel, transposed, velocity);
            return;
        }
        const uint64_t pressId = ++nextPressId;
        float shapedVelocity = std::pow(velocity / 127.0f, performance.velocityCurve);
        float brightness = clampf(performance.brightness * (.58f + .42f * std::sqrt(shapedVelocity)), 0.0f, 1.0f);
        for (int layer = 0; layer < 4; ++layer) {
            const bool enabled = splitBass ? layer == 0 : performance.volumes[layer] > .001f;
            if (!enabled) continue;
            const int timbre = splitBass ? 5 : performance.timbres[layer];
            const float attack = timbre == 3
                    ? std::max(.08f, .32f - .20f * std::sqrt(shapedVelocity))
                    : .0025f + (1.0f - shapedVelocity) * .0085f;
            SampleZone* zone = nullptr;
            if (!splitBass) {
                for (int i = 0; i < zoneCount; ++i) {
                    SampleZone& z = zones[i];
                    if (z.timbre == timbre && transposed >= z.low && transposed <= z.high
                            && velocity >= z.minVelocity && velocity <= z.maxVelocity) {
                        if (!zone || (z.high - z.low) < (zone->high - zone->low)) zone = &z;
                    }
                }
            }
            Voice v{};
            v.active = true; v.type = zone ? VoiceType::Sample : VoiceType::Instrument;
            v.id = static_cast<int>((midiProcessed.fetch_add(1, std::memory_order_relaxed) & 0x3fffffff) + 1);
            v.device = e.device; v.channel = e.channel; v.note = note; v.timbre = timbre; v.layer = layer;
            v.pressId = pressId;
            v.frequency = 440.0f * std::pow(2.0f, (transposed - 69) / 12.0f);
            v.amplitude = shapedVelocity * .24f; v.brightness = brightness;
            v.attack = attack; v.pan = cs.pan; v.layerGain = splitBass ? std::max(performance.volumes[0], .75f) : performance.volumes[layer];
            v.duration = 120.0f;
            if (zone) {
                v.sample = zone->sample; v.samplePosition = 0.0;
                v.sampleRate = zone->sample->sampleRate; v.loopStart = zone->loopStart; v.loopEnd = zone->loopEnd;
                v.sampleLoop = zone->loopStart >= 0 && zone->loopEnd > zone->loopStart;
                v.frequency = 440.0f * std::pow(2.0f, (transposed - zone->root) / 12.0f);
                v.amplitude *= zone->gain; v.pan = 0.0f;
            }
            addVoice(v);
        }
    }

    void midiOff(const Event& e) noexcept {
        const int note = clampi(e.a, 0, 127);
        ChannelState& cs = channelState(e.device, e.channel);
        const int transpose = performance.transpose + 12 * performance.octave;
        const int transposed = clampi(note + transpose, 0, 127);
        bool hasNativePress = false;
        uint64_t latestPress = 0;
        for (const auto& voice : voices) {
            if (!voice.active || !voice.keyDown || voice.device != e.device
                    || voice.channel != e.channel || voice.note != note || voice.pressId == 0) continue;
            hasNativePress = true;
            latestPress = std::max(latestPress, voice.pressId);
        }
        if (!hasNativePress && activeSampler) {
            if (activeSampler->kind == SamplerKind::Sfz)
                sfizz_send_note_off(activeSampler->sfz, 0, transposed, clampi(e.b, 0, 127));
            else if (activeSampler->kind == SamplerKind::Sf2)
                fluid_synth_noteoff(activeSampler->fluid, e.channel, transposed);
        }
        if (latestPress == 0) return;
        // Repeated Note Ons of one key are separate presses. Release only the
        // latest press group (all layers share the same pressId).
        for (auto& voice : voices) {
            if (!voice.active || !voice.keyDown || voice.pressId != latestPress
                    || voice.device != e.device || voice.channel != e.channel || voice.note != note) continue;
            voice.keyDown = false;
            if (!cs.sustain) releaseVoice(voice, .4f);
        }
    }

    void midiCc(const Event& e) noexcept {
        int cc = clampi(e.a, 0, 127), value = clampi(e.b, 0, 127);
        ChannelState& cs = channelState(e.device, e.channel);
        if (cc == 64) {
            bool down = value >= 64;
            if (cs.sustain && !down) for (auto& v : voices)
                if (v.active && v.device == e.device && v.channel == e.channel && !v.keyDown) releaseVoice(v, .4f);
            cs.sustain = down;
        } else if (cc == 7) cs.volume = value / 127.0f;
        else if (cc == 11) cs.expression = value / 127.0f;
        else if (cc == 10) cs.pan = value / 63.5f - 1.0f;
        else if (cc == 1) cs.modulation = value / 127.0f;
        else if (cc == 74) cs.brightness = value / 127.0f;
        else if (cc == 91) cs.reverbSend = value / 127.0f;
        else if (cc == 93) cs.chorusSend = value / 127.0f;
        else if (cc == 101) cs.rpnMsb = value;
        else if (cc == 100) cs.rpnLsb = value;
        else if (cc == 6 && cs.rpnMsb == 0 && cs.rpnLsb == 0)
            cs.bendRange = clampi(value, 0, 24);
        else if (cc == 38 && cs.rpnMsb == 0 && cs.rpnLsb == 0)
            cs.bendCents = clampi(value, 0, 99);
        else if (cc == 96 && cs.rpnMsb == 0 && cs.rpnLsb == 0)
            cs.bendRange = clampi(cs.bendRange + 1, 0, 24);
        else if (cc == 97 && cs.rpnMsb == 0 && cs.rpnLsb == 0)
            cs.bendRange = clampi(cs.bendRange - 1, 0, 24);
        if (activeSampler) {
            if (activeSampler->kind == SamplerKind::Sfz) sfizz_send_cc(activeSampler->sfz, 0, cc, value);
            else if (activeSampler->kind == SamplerKind::Sf2) fluid_synth_cc(activeSampler->fluid, e.channel, cc, value);
        }
        if (cc == 120 || cc == 123) {
            for (auto& v : voices)
                if (v.active && v.device == e.device && v.channel == e.channel) releaseVoice(v, cc == 120 ? .005f : .08f);
        }
        if (cc == 121) {
            cs.sustain = false; cs.volume = cs.expression = cs.brightness = 1.0f;
            cs.pan = cs.modulation = cs.bend = 0.0f;
            cs.pressure = cs.reverbSend = cs.chorusSend = 1.0f;
            cs.bendRange = 2; cs.bendCents = 0; cs.rpnMsb = cs.rpnLsb = 127;
            for (auto& v : voices)
                if (v.active && v.device == e.device && v.channel == e.channel && !v.keyDown) releaseVoice(v, .03f);
        }
    }

    void midiPitch(const Event& e) noexcept {
        ChannelState& cs = channelState(e.device, e.channel);
        cs.bend = e.f0 * (static_cast<float>(cs.bendRange) + static_cast<float>(cs.bendCents) / 100.0f);
        if (activeSampler) {
            int value = clampi(static_cast<int>(e.f0 * 8192.0f) + 8192, 0, 16383);
            if (activeSampler->kind == SamplerKind::Sfz) sfizz_send_pitch_wheel(activeSampler->sfz, 0, value - 8192);
            else if (activeSampler->kind == SamplerKind::Sf2) fluid_synth_pitch_bend(activeSampler->fluid, e.channel, value);
        }
    }

    void addVoice(Voice voice) noexcept {
        Voice* destination = nullptr;
        for (auto& v : voices) if (!v.active) { destination = &v; break; }
        if (!destination) {
            destination = &voices[0];
            for (auto& v : voices) {
                float score = v.releaseAt >= 0.0f ? -1000.0f + v.age : v.amplitude;
                float best = destination->releaseAt >= 0.0f ? -1000.0f + destination->age : destination->amplitude;
                if (score < best) destination = &v;
            }
        }
        *destination = voice;
    }

    void releaseVoice(Voice& v, float seconds) noexcept {
        if (!v.active) return;
        if (v.sampleLoop && v.sample && v.samplePosition >= v.loopEnd) {
            v.samplePosition = v.loopEnd;
            v.sampleLoop = false;
        }
        v.releaseAt = v.age;
        v.releaseSeconds = clampf(seconds, .01f, 4.0f);
    }

    float noise() noexcept {
        noiseState = noiseState * 1664525u + 1013904223u;
        return static_cast<float>((noiseState >> 8) & 0x00ffffffu) / 8388607.5f - 1.0f;
    }

    float cubic(const std::vector<float>& data, int index, float t) const noexcept {
        const int n = static_cast<int>(data.size());
        if (n <= 0) return 0.0f;
        int i0 = clampi(index - 1, 0, n - 1), i1 = clampi(index, 0, n - 1);
        int i2 = clampi(index + 1, 0, n - 1), i3 = clampi(index + 2, 0, n - 1);
        float p0 = data[i0], p1 = data[i1], p2 = data[i2], p3 = data[i3];
        float t2 = t * t, t3 = t2 * t;
        return .5f * ((2*p1) + (-p0+p2)*t + (2*p0-5*p1+4*p2-p3)*t2 + (-p0+3*p1-3*p2+p3)*t3);
    }

    float voiceSample(Voice& v, const ChannelState* channel) noexcept {
        if (v.delayFrames > 0) { --v.delayFrames; return 0.0f; }
        const float t = v.age;
        const float bend = channel ? channel->bend : 0.0f;
        const float modulation = channel ? channel->modulation : 0.0f;
        const float vibrato = modulation * 0.22f * std::sin(2.0f * kPi * 5.2f * t);
        const float pitchRatio = std::pow(2.0f, (bend + vibrato) / 12.0f);
        const float channelBrightness = channel ? channel->brightness : 1.0f;
        float sample = 0.0f;
        if (v.type == VoiceType::Sample && v.sample && !v.sample->mono.empty()) {
            int index = static_cast<int>(v.samplePosition);
            if (index >= static_cast<int>(v.sample->mono.size())) { v.active = false; return 0.0f; }
            float frac = static_cast<float>(v.samplePosition - index);
            sample = cubic(v.sample->mono, index, frac) * v.amplitude;
            if (v.sampleLoop && v.loopEnd > v.loopStart && v.samplePosition >= v.loopEnd) {
                v.samplePosition = v.loopStart + std::fmod(v.samplePosition - v.loopEnd, std::max(1, v.loopEnd - v.loopStart));
            }
            v.samplePosition += static_cast<double>(v.sampleRate) / kSampleRate * (v.frequency / 440.0f) * pitchRatio;
        } else if (v.type == VoiceType::Pad) {
            float osc = 0.0f, env = 0.0f;
            switch (v.sound) {
                case 0: case 7:
                    v.frequency = (v.sound == 7 ? 62.0f : 145.0f) *
                            (1.0f + 4.5f * std::exp(-t * 18.0f));
                    v.phase += 2*kPi*v.frequency*pitchRatio/kSampleRate;
                    env = std::exp(-t * (v.sound == 7 ? 2.6f : 7.8f));
                    osc = std::sin(v.phase); break;
                case 1: case 2:
                    v.phase += 2*kPi*185.0f*pitchRatio/kSampleRate;
                    env = std::exp(-t * (v.sound == 1 ? 10.0f : 16.0f));
                    osc = noise() * (v.sound == 1 ? .72f : 1.0f) + std::sin(v.phase)*.3f; break;
                case 3: case 4: case 6: {
                    float n = noise(), hp = n - v.previousNoise; v.previousNoise = n;
                    env = std::exp(-t * (v.sound == 3 ? 38.0f : (v.sound == 4 ? 5.5f : 2.3f)));
                    float metal = v.sound == 6 ? std::sin(v.phase += 2*kPi*6300.0f*pitchRatio/kSampleRate)*.15f : 0.0f;
                    osc = hp*.72f + metal; break;
                }
                case 5:
                    v.phase += 2*kPi*190.0f*pitchRatio/kSampleRate;
                    env = std::exp(-t*5.3f); osc = std::sin(v.phase); break;
                default: break;
            }
            sample = osc * env * v.amplitude;
        } else if (v.type == VoiceType::Noise) {
            float n = noise(), hp = n - v.previousNoise; v.previousNoise = n;
            float env = std::max(0.0f, 1.0f - t / v.duration);
            sample = (v.noiseFilter == 1 ? hp : (v.noiseFilter == 2 ? (hp+n)*.5f : n)) * env * v.amplitude;
        } else {
            float hz = v.frequency;
            if (v.type == VoiceType::Tone) {
                float progress = std::min(1.0f, t / v.duration);
                hz += (v.endFrequency - v.frequency) * progress;
            }
            v.phase += 2*kPi*hz*pitchRatio/kSampleRate;
            float wave = std::sin(v.phase);
            if (v.type == VoiceType::Instrument) {
                switch (v.timbre) {
                    case 1: wave = std::sin(v.phase)*.72f + std::sin(v.phase*2.01f)*.20f + std::sin(v.phase*3.9f)*.08f; break;
                    case 2: wave = std::sin(v.phase)*.62f + std::sin(v.phase*2.0f)*.25f + std::sin(v.phase*3.0f)*.10f; break;
                    case 3: { float x = std::fmod(v.phase/(2*kPi),1.0f); float saw = 2*x-1; wave = saw*.65f + (2*std::fmod(v.phase*1.003f/(2*kPi),1.0f)-1)*.35f; break; }
                    case 4: wave = std::sin(v.phase)*.20f + std::tanh(std::sin(v.phase)*4.0f)*.65f + std::sin(v.phase*2.0f)*.15f; break;
                    case 5: wave = std::sin(v.phase)*.85f + std::sin(v.phase*.5f)*.15f; break;
                    case 6: wave = std::sin(v.phase)*.7f + std::sin(v.phase*2.756f)*.22f + std::sin(v.phase*5.4f)*.08f; break;
                    default: wave = std::sin(v.phase)*.82f + std::sin(v.phase*2)*.13f + std::sin(v.phase*3)*.05f; break;
                }
            } else if (v.type == VoiceType::Tone && v.timbre == 1) wave = std::tanh(wave*3.5f);
            float env = std::min(1.0f, t / std::max(.001f, v.attack));
            env *= (1.0f - (1.0f-v.sustain) * std::min(1.0f, std::max(0.0f,(t-v.attack)/std::max(.005f,v.decay))));
            sample = wave * v.amplitude * env * (.45f + .55f*clampf(v.brightness * channelBrightness,0,1));
        }
        if (v.releaseAt >= 0.0f) {
            float release = std::max(0.0f, 1.0f - (t - v.releaseAt) / std::max(.01f, v.releaseSeconds));
            sample *= release;
            if (release <= 0.0f) v.active = false;
        }
        v.age += 1.0f / kSampleRate;
        if ((v.type == VoiceType::Pad || v.type == VoiceType::Noise || v.type == VoiceType::Tone)
                && v.age > v.duration + .03f) v.active = false;
        return sample;
    }

    void processEvent(const Event& e) noexcept {
        const uint64_t latency = nowNs() > e.queuedAt ? nowNs() - e.queuedAt : 0;
        uint64_t cursor = midiLatencyCursor.fetch_add(1, std::memory_order_relaxed);
        midiLatency[cursor & 255u].store(latency, std::memory_order_relaxed);
        midiLatencyCount.fetch_add(1, std::memory_order_relaxed);
        midiProcessed.fetch_add(1, std::memory_order_relaxed);

        switch (e.type) {
            case EventType::SetPerformance: performance = e.performance; break;
            case EventType::SetMix: mix = e.mix; break;
            case EventType::SetFocus: focusGain = e.f0; break;
            case EventType::SetLayerVolume:
                if (e.a >= 0 && e.a < 4) mix.faders[e.a] = e.f0;
                break;
            case EventType::MidiOn: midiOn(e); break;
            case EventType::MidiOff: midiOff(e); break;
            case EventType::MidiCc: midiCc(e); break;
            case EventType::MidiPitch: midiPitch(e); break;
            case EventType::MidiPressure:
                channelState(e.device,e.channel).pressure = .75f + clampf(e.f0,0,1)*.25f;
                if (activeSampler) {
                    if (activeSampler->kind == SamplerKind::Sfz) sfizz_send_channel_aftertouch(activeSampler->sfz,0,clampi(static_cast<int>(e.f0*127),0,127));
                    else fluid_synth_channel_pressure(activeSampler->fluid,e.channel,clampi(static_cast<int>(e.f0*127),0,127));
                }
                break;
            case EventType::MidiPolyPressure:
                if (activeSampler && activeSampler->kind == SamplerKind::Sfz)
                    sfizz_send_poly_aftertouch(activeSampler->sfz,0,e.a,clampi(static_cast<int>(e.f0*127),0,127));
                else if (activeSampler && activeSampler->kind == SamplerKind::Sf2)
                    fluid_synth_key_pressure(activeSampler->fluid,e.channel,e.a,clampi(static_cast<int>(e.f0*127),0,127));
                for (auto& v : voices) if (v.active && v.device == e.device && v.channel == e.channel && v.note == e.a)
                    v.brightness = .75f + .25f*clampf(e.f0,0,1);
                break;
            case EventType::DeviceRelease:
                for (auto& v : voices) if (v.active && v.device == e.device) releaseVoice(v,.04f);
                for (auto& cs : channels) if (cs.used && cs.device == e.device) {
                    cs.sustain = false;
                    if (activeSampler) {
                        if (activeSampler->kind == SamplerKind::Sf2) {
                            fluid_synth_cc(activeSampler->fluid,cs.channel,120,0);
                            fluid_synth_cc(activeSampler->fluid,cs.channel,123,0);
                        }
                    }
                    cs.used = false;
                }
                break;
            case EventType::VoiceOn: {
                Voice v{}; v.active = true; v.type = VoiceType::Instrument;
                v.id=e.a; v.note=e.b; v.timbre=e.c; v.layer=e.d; v.frequency=e.f0; v.amplitude=e.f1;
                v.attack=e.f2; v.brightness=e.f3; v.pan=e.f4; v.layerGain=e.f5;
                if (activeSampler && v.timbre == 0) {
                    int velocity = clampi(static_cast<int>(v.amplitude * 127.0f / .24f), 1, 127);
                    if (activeSampler->kind == SamplerKind::Sfz) sfizz_send_note_on(activeSampler->sfz, 0, clampi(v.note,0,127), velocity);
                    else if (activeSampler->kind == SamplerKind::Sf2) fluid_synth_noteon(activeSampler->fluid, 0, clampi(v.note,0,127), velocity);
                    v.samplerProxy = true; v.amplitude = 0.0f; addVoice(v);
                } else addVoice(v);
                break;
            }
            case EventType::VoiceOff:
                for (auto& v : voices) if (v.active && v.id == e.a) {
                    if (v.samplerProxy && activeSampler) {
                        if (activeSampler->kind == SamplerKind::Sfz) sfizz_send_note_off(activeSampler->sfz, 0, clampi(v.note,0,127), 0);
                        else if (activeSampler->kind == SamplerKind::Sf2) fluid_synth_noteoff(activeSampler->fluid, 0, clampi(v.note,0,127));
                        v.active = false;
                    } else releaseVoice(v,e.f0);
                }
                break;
            case EventType::Pad: {
                Voice v{}; v.active=true; v.type=VoiceType::Pad; v.pad=true;
                v.sound=e.a; v.frequency=e.f0; v.amplitude=e.f1; v.pan=e.f2;
                v.duration=e.f3; v.delayFrames=e.b;
                addVoice(v); break;
            }
            case EventType::Tone: {
                Voice v{}; v.active=true; v.type=VoiceType::Tone;
                v.frequency=e.f0; v.endFrequency=e.f1; v.duration=e.f2; v.amplitude=e.f3; v.timbre=e.a; v.delayFrames=e.b;
                addVoice(v); break;
            }
            case EventType::Noise: {
                Voice v{}; v.active=true; v.type=VoiceType::Noise;
                v.frequency=e.f0; v.duration=e.f1; v.amplitude=e.f2; v.noiseFilter=e.a; v.delayFrames=e.b;
                addVoice(v); break;
            }
            case EventType::LoadSample:
                if (e.sample && sampleCount < kMaxSamples) samples[sampleCount++] = e.sample;
                break;
            case EventType::LoadZone:
                if (e.zone.sample && zoneCount < kMaxZones) zones[zoneCount++] = e.zone;
                break;
            case EventType::PlaySample:
                for (int i=0;i<sampleCount;i++) if (samples[i]->keyHash == e.a) {
                    Voice v{}; v.active=true; v.type=VoiceType::Sample; v.sample=samples[i];
                    v.sampleRate=samples[i]->sampleRate; v.frequency=440.0f*e.f1;
                    v.amplitude=e.f0; v.pan=e.f2; v.duration=1000.0f;
                    addVoice(v); break;
                }
                break;
            case EventType::StopAll:
                for (auto& v : voices) if (v.active) releaseVoice(v,.03f);
                if (activeSampler) for (int ch=0;ch<16;ch++) {
                    if (activeSampler->kind == SamplerKind::Sfz) sfizz_send_cc(activeSampler->sfz,0,123,0);
                    else fluid_synth_cc(activeSampler->fluid,ch,123,0);
                }
                break;
        }
    }

    void recordFrame(float l, float r) noexcept {
        if (!recording.load(std::memory_order_relaxed)) return;
        size_t pos = recordSamplesWritten.load(std::memory_order_relaxed);
        if (pos + 2 > recordBuffer.size()) {
            recording.store(false, std::memory_order_release);
            return;
        }
        recordBuffer[pos] = static_cast<int16_t>(clampf(l,-1,1)*32767.0f);
        recordBuffer[pos+1] = static_cast<int16_t>(clampf(r,-1,1)*32767.0f);
        recordSamplesWritten.store(pos+2,std::memory_order_relaxed);
    }

};

AudioEngine::AudioEngine() : impl_(new Impl()) {}
AudioEngine::~AudioEngine() {
    impl_->recording.store(false, std::memory_order_release);
    impl_->collectRetired();
    delete impl_->pendingSampler.exchange(nullptr);
    delete impl_->activeSampler;
    impl_->activeSampler = nullptr;
    impl_->sampleCount=0;
    impl_->sampleBytes=0;
    impl_->sampleOwners.clear();
}

bool AudioEngine::loadSfz(const char* path) {
    if (!path || !*path) return false;
    impl_->collectRetired();
    std::unique_ptr<SamplerState> state(new (std::nothrow) SamplerState());
    if (!state) return false;
    state->kind=SamplerKind::Sfz;
    state->sfz=sfizz_create_synth();
    if (!state->sfz) return false;
    sfizz_set_sample_rate(state->sfz,static_cast<float>(kSampleRate));
    sfizz_set_samples_per_block(state->sfz,kMaxBlockFrames);
    sfizz_set_preload_size(state->sfz,32768);
    sfizz_set_sample_quality(state->sfz,SFIZZ_PROCESS_LIVE,5);
    if (!sfizz_load_file(state->sfz,path)) return false;
    impl_->publishSampler(state.release());
    return true;
}
bool AudioEngine::loadSf2(const char* path,int bank,int preset) {
    if (!path || !*path) return false;
    std::ifstream source(path,std::ios::binary|std::ios::ate);
    if(!source) return false;
    const std::streamoff fileBytes=source.tellg();
    if(fileBytes<=0 || fileBytes>static_cast<std::streamoff>(512u*1024u*1024u)) return false;
    source.close();
    impl_->collectRetired();
    std::unique_ptr<SamplerState> state(new (std::nothrow) SamplerState());
    if (!state) return false;
    state->kind=SamplerKind::Sf2;
    state->settings=new_fluid_settings();
    if (!state->settings) return false;
    fluid_settings_setnum(state->settings,"synth.sample-rate",kSampleRate);
    fluid_settings_setnum(state->settings,"synth.gain",0.5);
    fluid_settings_setint(state->settings,"synth.polyphony",128);
    fluid_settings_setint(state->settings,"synth.reverb.active",0);
    fluid_settings_setint(state->settings,"synth.chorus.active",0);
    state->fluid=new_fluid_synth(state->settings);
    if (!state->fluid) return false;
    state->soundFontId=fluid_synth_sfload(state->fluid,path,1);
    if (state->soundFontId<0) return false;
    (void)fluid_synth_program_select(state->fluid,0,state->soundFontId,
            clampi(bank,0,16383),clampi(preset,0,127));
    impl_->publishSampler(state.release());
    return true;
}
bool AudioEngine::isSamplerLoaded() const noexcept { return impl_->samplerKindPublished.load(std::memory_order_acquire)!=0 || impl_->pendingSampler.load(std::memory_order_acquire)!=nullptr; }

bool AudioEngine::enqueueMidiNoteOn(int device,int channel,int note,int velocity,int padIndex) {
    Event e{}; e.type=EventType::MidiOn; e.device=device; e.channel=clampi(channel,0,15); e.a=note; e.b=velocity; e.d=padIndex; return impl_->push(e);
}
bool AudioEngine::enqueueMidiNoteOff(int device,int channel,int note,int velocity) {
    Event e{}; e.type=EventType::MidiOff; e.device=device; e.channel=clampi(channel,0,15); e.a=note; e.b=velocity; return impl_->push(e);
}
bool AudioEngine::enqueueMidiCc(int device,int channel,int controller,int value) {
    Event e{}; e.type=EventType::MidiCc; e.device=device; e.channel=clampi(channel,0,15); e.a=controller; e.b=value; return impl_->push(e);
}
bool AudioEngine::enqueueMidiPitch(int device,int channel,float normalized) {
    Event e{}; e.type=EventType::MidiPitch; e.device=device; e.channel=clampi(channel,0,15); e.f0=clampf(normalized,-1,1); return impl_->push(e);
}
bool AudioEngine::enqueueMidiChannelPressure(int device,int channel,float pressure) {
    Event e{}; e.type=EventType::MidiPressure; e.device=device; e.channel=clampi(channel,0,15); e.f0=clampf(pressure,0,1); return impl_->push(e);
}
bool AudioEngine::enqueueMidiPolyPressure(int device,int channel,int note,float pressure) {
    Event e{}; e.type=EventType::MidiPolyPressure; e.device=device; e.channel=clampi(channel,0,15); e.a=note; e.f0=clampf(pressure,0,1); return impl_->push(e);
}
bool AudioEngine::enqueueDeviceRelease(int device) { Event e{}; e.type=EventType::DeviceRelease; e.device=device; return impl_->push(e); }

bool AudioEngine::enqueueVoice(int voiceId,int note,float velocity,int timbre,int layer,float brightness,float attack,float gain,float pan) {
    Event e{}; e.type=EventType::VoiceOn; e.a=voiceId; e.b=note; e.c=timbre; e.d=layer;
    e.f0=440.0f*std::pow(2.0f,(note-69)/12.0f); e.f1=clampf(velocity,0,1)*.24f*clampf(gain,0,1.5f);
    e.f2=clampf(attack,.001f,2); e.f3=clampf(brightness,0,1); e.f4=clampf(pan,-1,1); e.f5=clampf(gain,0,1.5f);
    return impl_->push(e);
}
bool AudioEngine::enqueueVoiceOff(int voiceId,float releaseSeconds) {
    Event e{}; e.type=EventType::VoiceOff; e.a=voiceId; e.f0=clampf(releaseSeconds,.01f,4); return impl_->push(e);
}
bool AudioEngine::enqueuePad(int sound,float pitch,float velocity,float volume,float pan,float low,float high,int delayMs) {
    Event e{}; e.type=EventType::Pad; e.a=clampi(sound,0,7); e.b=clampi(delayMs,0,3000)*kSampleRate/1000;
    e.f0=clampf(pitch,.25f,4); e.f1=clampf(velocity*volume,0,1.5f)*.28f; e.f2=clampf(pan,-1,1);
    e.f3=sound==6?1.8f:(sound==4?.75f:1.0f); return impl_->push(e);
}
bool AudioEngine::enqueueTone(float startHz,float endHz,float duration,float amplitude,int waveform,int delayMs) {
    Event e{}; e.type=EventType::Tone; e.a=clampi(waveform,0,3); e.b=clampi(delayMs,0,3000)*kSampleRate/1000;
    e.f0=clampf(startHz,20,12000); e.f1=clampf(endHz,20,12000); e.f2=clampf(duration,.02f,4); e.f3=clampf(amplitude,0,1);
    return impl_->push(e);
}
bool AudioEngine::enqueueNoise(float centerHz,float duration,float amplitude,int filter,int delayMs) {
    Event e{}; e.type=EventType::Noise; e.a=clampi(filter,0,2); e.b=clampi(delayMs,0,3000)*kSampleRate/1000;
    e.f0=clampf(centerHz,80,16000); e.f1=clampf(duration,.02f,4); e.f2=clampf(amplitude,0,1);
    return impl_->push(e);
}

bool AudioEngine::enqueuePerformanceConfig(const int* timbres,const float* volumes,float brightness,float velocityCurve,
        int transpose,int octave,int splitNote,bool split,bool channel10,bool fixedPads,const int* padNotes,
        const int* padSounds,const float* padVolumes,const float* padPitches,const float* padPans,
        const float* padLow,const float* padHigh,int padCount) {
    Event e{}; e.type=EventType::SetPerformance;
    for(int i=0;i<4;i++){ e.performance.timbres[i]=timbres?timbres[i]:0; e.performance.volumes[i]=volumes?clampf(volumes[i],0,1.5f):(i==0?1:0); }
    e.performance.brightness=clampf(brightness,0,1); e.performance.velocityCurve=clampf(velocityCurve,.4f,2.5f);
    e.performance.transpose=clampi(transpose,-24,24); e.performance.octave=clampi(octave,-3,3);
    e.performance.splitNote=clampi(splitNote,24,96); e.performance.split=split;
    e.performance.channel10=channel10; e.performance.fixedPads=fixedPads;
    e.performance.padCount=clampi(padCount,0,kMaxPads);
    for(int i=0;i<e.performance.padCount;i++){
        auto& p=e.performance.pads[i]; p.note=padNotes?padNotes[i]:-1; p.sound=padSounds?padSounds[i]:0;
        p.volume=padVolumes?clampf(padVolumes[i],0,1.5f):1; p.pitch=padPitches?clampf(padPitches[i],.25f,4):1;
        p.pan=padPans?clampf(padPans[i],-1,1):0; p.low=padLow?clampf(padLow[i],-12,12):0; p.high=padHigh?clampf(padHigh[i],-12,12):0;
    }
    return impl_->push(e);
}
bool AudioEngine::enqueueMix(float master,float drums,float keys,float delayMix,float reverbMix,float ambienceMix,float chorusMix,
        float feedback,float delaySeconds,float reverbSize,float lowDb,float midDb,float highDb,bool muteDrums,bool muteKeys,
        bool mono,int soloBus,const float* faders,const float* layerReverb) {
    Event e{}; e.type=EventType::SetMix; auto& m=e.mix;
    m.master=clampf(master,0,1.5f); m.drums=clampf(drums,0,1.5f); m.keys=clampf(keys,0,1.5f);
    m.delayMix=clampf(delayMix,0,1); m.reverbMix=clampf(reverbMix,0,1); m.ambienceMix=clampf(ambienceMix,0,1); m.chorusMix=clampf(chorusMix,0,.5f);
    m.feedback=clampf(feedback,0,.85f); m.delaySeconds=clampf(delaySeconds,.05f,1.8f); m.reverbSize=clampf(reverbSize,1,4);
    m.lowDb=clampf(lowDb,-12,12); m.midDb=clampf(midDb,-12,12); m.highDb=clampf(highDb,-12,12);
    m.muteDrums=muteDrums; m.muteKeys=muteKeys; m.mono=mono; m.soloBus=clampi(soloBus,0,2);
    for(int i=0;i<4;i++){m.faders[i]=faders?clampf(faders[i],0,1.5f):1;m.layerReverb[i]=layerReverb?clampf(layerReverb[i],0,1):.2f;}
    return impl_->push(e);
}
bool AudioEngine::enqueueLayerVolume(int layer,float value) { Event e{}; e.type=EventType::SetLayerVolume; e.a=layer; e.f0=clampf(value,0,1.5f); return impl_->push(e); }
bool AudioEngine::enqueueFocusGain(float value) { Event e{}; e.type=EventType::SetFocus; e.f0=clampf(value,0,1); return impl_->push(e); }
bool AudioEngine::enqueueStopAll() { Event e{}; e.type=EventType::StopAll; return impl_->push(e); }

bool AudioEngine::loadInstrumentSample(const char* timbre,int rootNote,int lowNote,int highNote,int minVelocity,int maxVelocity,
        float gain,int loopStart,int loopEnd,const float* mono,int length,int sampleRate) {
    if(!mono||length<256||sampleRate<8000||sampleRate>192000||length>sampleRate*10) return false;
    std::lock_guard<std::mutex> sampleLock(impl_->sampleMutex);
    const size_t allocationBytes=static_cast<size_t>(length)*sizeof(float);
    if(impl_->sampleOwners.size()>=kMaxSamples || impl_->sampleBytes+allocationBytes>kMaxSampleBytes) return false;
    std::unique_ptr<SampleData> data(new(std::nothrow) SampleData());
    if(!data) return false;
    try{ data->mono.assign(mono,mono+length); }catch(...){ return false; }
    data->sampleRate=sampleRate;
    int timbreId=0;
    if(timbre&&std::strcmp(timbre,"Piano elétrico")==0)timbreId=1;
    else if(timbre&&std::strcmp(timbre,"Órgão")==0)timbreId=2;
    else if(timbre&&std::strcmp(timbre,"Strings")==0)timbreId=3;
    else if(timbre&&std::strcmp(timbre,"Synth lead")==0)timbreId=4;
    else if(timbre&&std::strcmp(timbre,"Baixo")==0)timbreId=5;
    else if(timbre&&std::strcmp(timbre,"Sinos")==0)timbreId=6;
    Event e{}; e.type=EventType::LoadZone;
    e.zone.sample=data.get(); e.zone.timbre=timbreId; e.zone.root=clampi(rootNote,0,127);
    e.zone.low=clampi(lowNote,0,127); e.zone.high=clampi(highNote,0,127);
    e.zone.minVelocity=clampi(minVelocity,1,127); e.zone.maxVelocity=clampi(maxVelocity,1,127);
    e.zone.gain=clampf(gain,0,2); e.zone.loopStart=loopStart; e.zone.loopEnd=loopEnd;
    SampleData* raw=data.get();
    try { impl_->sampleOwners.push_back(std::move(data)); } catch (...) { return false; }
    impl_->sampleBytes+=allocationBytes;
    e.zone.sample=raw;
    if(!impl_->push(e)){impl_->sampleBytes-=allocationBytes;impl_->sampleOwners.pop_back();return false;}
    return true;
}
bool AudioEngine::loadSample(int keyHash,const float* mono,int length,int sampleRate) {
    if(!mono||length<=0||sampleRate<8000||sampleRate>192000||length>sampleRate*10) return false;
    std::lock_guard<std::mutex> sampleLock(impl_->sampleMutex);
    if(impl_->sampleOwners.size()>=kMaxSamples) return false;
    std::unique_ptr<SampleData> data(new(std::nothrow) SampleData());
    if(!data) return false;
    try{ data->mono.assign(mono,mono+length); }catch(...){return false;}
    data->keyHash=keyHash; data->sampleRate=sampleRate;
    Event e{}; e.type=EventType::LoadSample;
    SampleData* raw=data.get();
    try { impl_->sampleOwners.push_back(std::move(data)); } catch (...) { return false; }
    impl_->sampleBytes+=allocationBytes;
    e.sample=raw;
    if(!impl_->push(e)){impl_->sampleBytes-=allocationBytes;impl_->sampleOwners.pop_back();return false;}
    return true;
}
bool AudioEngine::playSample(int keyHash,float volume,float rate,float pan) {
    Event e{}; e.type=EventType::PlaySample; e.a=keyHash; e.f0=clampf(volume,0,1.5f); e.f1=clampf(rate,.25f,4); e.f2=clampf(pan,-1,1);
    return impl_->push(e);
}
void AudioEngine::startRecording() {
    impl_->recording.store(false,std::memory_order_release);
    while(impl_->renderActive.load(std::memory_order_acquire)!=0) std::this_thread::yield();
    try {
        std::vector<int16_t> fresh(static_cast<size_t>(180)*kSampleRate*2u,0);
        impl_->recordBuffer.swap(fresh);
        impl_->recordSamplesWritten.store(0,std::memory_order_relaxed);
        impl_->recording.store(true,std::memory_order_release);
    } catch (...) { impl_->recording.store(false,std::memory_order_release); }
}
std::vector<uint8_t> AudioEngine::stopRecordingWav() {
    impl_->recording.store(false,std::memory_order_release);
    while(impl_->renderActive.load(std::memory_order_acquire)!=0) std::this_thread::yield();
    const size_t samples=std::min(impl_->recordSamplesWritten.load(std::memory_order_acquire),impl_->recordBuffer.size());
    const size_t bytes=samples*sizeof(int16_t);
    std::vector<uint8_t> wav(44+bytes,0);
    auto put32=[&](size_t i,uint32_t v){wav[i]=v;wav[i+1]=v>>8;wav[i+2]=v>>16;wav[i+3]=v>>24;};
    auto put16=[&](size_t i,uint16_t v){wav[i]=v;wav[i+1]=v>>8;};
    std::memcpy(wav.data(),"RIFF",4); put32(4,static_cast<uint32_t>(36+bytes)); std::memcpy(wav.data()+8,"WAVEfmt ",8);
    put32(16,16); put16(20,1); put16(22,2); put32(24,kSampleRate); put32(28,kSampleRate*4); put16(32,4); put16(34,16);
    std::memcpy(wav.data()+36,"data",4); put32(40,static_cast<uint32_t>(bytes));
    if(bytes)std::memcpy(wav.data()+44,impl_->recordBuffer.data(),bytes);
    impl_->recordBuffer.clear(); impl_->recordBuffer.shrink_to_fit();
    impl_->recordSamplesWritten.store(0,std::memory_order_relaxed);
    return wav;
}

void AudioEngine::render(float* out,int frames) noexcept {
    if(!out||frames<=0) return;
    if(frames>kMaxBlockFrames){std::fill(out,out+frames*2,0.0f);impl_->renderUnderruns.fetch_add(1);return;}
    const uint64_t renderStarted=nowNs();
    impl_->renderActive.fetch_add(1,std::memory_order_acq_rel);
    impl_->maybeSwapSampler();
    Event event{};
    while(impl_->events.pop(event)) impl_->processEvent(event);
    float left[kMaxBlockFrames]{},right[kMaxBlockFrames]{};
    if(impl_->activeSampler&&impl_->activeSampler->kind==SamplerKind::Sfz){
        float* channels[2]{left,right};
        sfizz_render_block(impl_->activeSampler->sfz,channels,2,frames);
    }else if(impl_->activeSampler&&impl_->activeSampler->kind==SamplerKind::Sf2){
        fluid_synth_write_float(impl_->activeSampler->fluid,frames,left,0,1,right,0,1);
    }
    float peak=0.0f,rms=0.0f;
    const float lowG=dbToGain(impl_->mix.lowDb),midG=dbToGain(impl_->mix.midDb),highG=dbToGain(impl_->mix.highDb);
    const int delaySamples=clampi(static_cast<int>(impl_->mix.delaySeconds*kSampleRate),1,kSampleRate*2-1);
    const int revSize1=clampi(static_cast<int>(kSampleRate*(.045f+.035f*impl_->mix.reverbSize)),1,8190);
    const int revSize2=clampi(static_cast<int>(kSampleRate*(.07f+.04f*impl_->mix.reverbSize)),1,12288);
    for(int frame=0;frame<frames;frame++){
        float drumL=0,drumR=0,keyL=left[frame],keyR=right[frame];
        // The sampler's native send defaults are conservative; synth voices can
        // override reverb/chorus sends per MIDI channel and performance layer.
        float reverbSendL=left[frame]*.20f,reverbSendR=right[frame]*.20f;
        float chorusSendL=left[frame]*.25f,chorusSendR=right[frame]*.25f;
        for(auto& v:impl_->voices){
            if(!v.active)continue;
            ChannelState* cs=nullptr;
            for(auto& c:impl_->channels)if(c.used&&c.device==v.device&&c.channel==v.channel){cs=&c;break;}
            float s=impl_->voiceSample(v,cs);
            if(!v.active||s==0)continue;
            float chGain=cs?cs->volume*cs->expression*cs->pressure:1.0f;
            float pan=clampf(v.pan+(cs?cs->pan:0),-1,1);
            float lg=std::sqrt((1-pan)*.5f),rg=std::sqrt((1+pan)*.5f);
            float channelReverb=cs?cs->reverbSend:1.0f;
            float channelChorus=cs?cs->chorusSend:1.0f;
            if(v.pad){
                drumL+=s*lg*chGain;drumR+=s*rg*chGain;
                reverbSendL+=s*lg*chGain*channelReverb*.20f;
                reverbSendR+=s*rg*chGain*channelReverb*.20f;
                chorusSendL+=s*lg*chGain*channelChorus*.20f;
                chorusSendR+=s*rg*chGain*channelChorus*.20f;
            }
            else {
                float layerGain = v.layer >= 0 && v.layer < 4 ? impl_->mix.faders[v.layer] : 1.0f;
                float layerReverb = v.layer >= 0 && v.layer < 4 ? impl_->mix.layerReverb[v.layer] : .20f;
                float voiceGain=s*chGain*v.layerGain;
                keyL += voiceGain*lg*layerGain;
                keyR += voiceGain*rg*layerGain;
                reverbSendL += voiceGain*lg*channelReverb*layerReverb;
                reverbSendR += voiceGain*rg*channelReverb*layerReverb;
                chorusSendL += voiceGain*lg*channelChorus;
                chorusSendR += voiceGain*rg*channelChorus;
            }
        }
        float dVol=impl_->mix.drums*(impl_->mix.muteDrums||impl_->mix.soloBus==2?0.0f:1.0f);
        float kVol=impl_->mix.keys*(impl_->mix.muteKeys||impl_->mix.soloBus==1?0.0f:1.0f);
        float inL=keyL*kVol+drumL*dVol,inR=keyR*kVol+drumR*dVol;
        float dcL=inL-impl_->dcInputL+.995f*impl_->dcOutputL,dcR=inR-impl_->dcInputR+.995f*impl_->dcOutputR;
        impl_->dcInputL=inL;impl_->dcInputR=inR;impl_->dcOutputL=dcL;impl_->dcOutputR=dcR;
        inL=dcL;inR=dcR;
        impl_->lowStateL+=.018f*(inL-impl_->lowStateL);impl_->lowStateR+=.018f*(inR-impl_->lowStateR);
        impl_->midStateL+=.19f*(inL-impl_->midStateL);impl_->midStateR+=.19f*(inR-impl_->midStateR);
        float bandL=impl_->lowStateL*lowG+(impl_->midStateL-impl_->lowStateL)*midG+(inL-impl_->midStateL)*highG;
        float bandR=impl_->lowStateR*lowG+(impl_->midStateR-impl_->lowStateR)*midG+(inR-impl_->midStateR)*highG;
        if (impl_->mix.chorusMix > .001f) {
            int delayL = 900 + static_cast<int>(std::sin(impl_->chorusPhase) * 220.0f);
            int delayR = 900 + static_cast<int>(std::sin(impl_->chorusPhase + 1.5707963f) * 220.0f);
            int readL = (impl_->chorusIndex - delayL + 4096) % 4096;
            int readR = (impl_->chorusIndex - delayR + 4096) % 4096;
            float cL = impl_->chorusL[readL], cR = impl_->chorusR[readR];
            impl_->chorusL[impl_->chorusIndex] = chorusSendL;
            impl_->chorusR[impl_->chorusIndex] = chorusSendR;
            float wet = impl_->mix.chorusMix * .5f;
            bandL = bandL * (1.0f - wet) + cL * wet;
            bandR = bandR * (1.0f - wet) + cR * wet;
            impl_->chorusPhase += static_cast<float>(2.0 * kPi * .23 / kSampleRate);
            if (impl_->chorusPhase >= static_cast<float>(2.0 * kPi)) impl_->chorusPhase -= static_cast<float>(2.0 * kPi);
            impl_->chorusIndex = (impl_->chorusIndex + 1) % 4096;
        }
        int read=(impl_->delayIndex-delaySamples);
        if(read<0)read+=kSampleRate*2;
        float dL=impl_->delayL[read],dR=impl_->delayR[read];
        impl_->delayL[impl_->delayIndex]=bandL+dL*impl_->mix.feedback;
        impl_->delayR[impl_->delayIndex]=bandR+dR*impl_->mix.feedback;
        int r1=impl_->reverbIndex1-revSize1;if(r1<0)r1+=8191;
        int r2=impl_->reverbIndex2-revSize2;if(r2<0)r2+=12289;
        float rvL=impl_->reverbL1[r1],rvR=impl_->reverbR1[r1],rv2L=impl_->reverbL2[r2],rv2R=impl_->reverbR2[r2];
        impl_->reverbL1[impl_->reverbIndex1]=reverbSendL+rvL*.68f+rv2R*.12f;
        impl_->reverbR1[impl_->reverbIndex1]=reverbSendR+rvR*.68f+rv2L*.12f;
        impl_->reverbL2[impl_->reverbIndex2]=reverbSendL+rv2L*.62f+rvL*.10f;
        impl_->reverbR2[impl_->reverbIndex2]=reverbSendR+rv2R*.62f+rvR*.10f;
        float wetL=bandL+dL*impl_->mix.delayMix+rvL*impl_->mix.reverbMix*.55f+rv2L*impl_->mix.ambienceMix*.22f;
        float wetR=bandR+dR*impl_->mix.delayMix+rvR*impl_->mix.reverbMix*.55f+rv2R*impl_->mix.ambienceMix*.22f;
        impl_->delayIndex=(impl_->delayIndex+1)%(kSampleRate*2);
        impl_->reverbIndex1=(impl_->reverbIndex1+1)%8191;impl_->reverbIndex2=(impl_->reverbIndex2+1)%12289;
        if(impl_->mix.mono){float m=(wetL+wetR)*.5f;wetL=m;wetR=m;}
        float rawL=wetL*impl_->mix.master*impl_->focusGain,rawR=wetR*impl_->mix.master*impl_->focusGain;
        float rawPeak=std::max(std::abs(rawL),std::abs(rawR));
        float coefficient=rawPeak>impl_->compressorEnvelope?impl_->compressorAttack:impl_->compressorRelease;
        impl_->compressorEnvelope+=(rawPeak-impl_->compressorEnvelope)*coefficient;
        float compression=1.0f;
        if(impl_->compressorEnvelope>impl_->compressorThreshold){
            float compressed=impl_->compressorThreshold+(impl_->compressorEnvelope-impl_->compressorThreshold)/impl_->compressorRatio;
            compression=compressed/std::max(.0001f,impl_->compressorEnvelope);
        }
        float preL=rawL*compression,preR=rawR*compression;
        float prePeak=std::max(std::abs(preL),std::abs(preR));
        float target=prePeak>impl_->limiterCeiling?impl_->limiterCeiling/prePeak:1.0f;
        if(target<impl_->limiterGain)impl_->limiterGain=target;
        else impl_->limiterGain=std::min(1.0f,impl_->limiterGain+impl_->limiterRelease);
        float oL=clampf(preL*impl_->limiterGain,-1,1),oR=clampf(preR*impl_->limiterGain,-1,1);
        out[frame*2]=oL;out[frame*2+1]=oR;
        peak=std::max(peak,std::max(std::abs(oL),std::abs(oR)));
        rms+=(oL*oL+oR*oR)*.5f;
        impl_->recordFrame(oL,oR);
    }
    impl_->meterPeak.store(peak,std::memory_order_relaxed);
    impl_->meterRms.store(std::sqrt(rms/std::max(1,frames)),std::memory_order_relaxed);
    int active=0;for(auto& v:impl_->voices)if(v.active)++active;
    if(impl_->activeSampler && impl_->activeSampler->kind==SamplerKind::Sf2) active += fluid_synth_get_active_voice_count(impl_->activeSampler->fluid);
    else if(impl_->activeSampler && impl_->activeSampler->kind==SamplerKind::Sfz) active += sfizz_get_num_active_voices(impl_->activeSampler->sfz);
    impl_->activeVoices.store(active,std::memory_order_relaxed);
    uint64_t renderElapsed=nowNs()-renderStarted;
    uint64_t renderCursor=impl_->renderLatencyCursor.fetch_add(1,std::memory_order_relaxed);
    impl_->renderLatency[renderCursor&511u].store(renderElapsed,std::memory_order_relaxed);
    impl_->renderLatencyCount.fetch_add(1,std::memory_order_relaxed);
    if(impl_->mirrorOn.load(std::memory_order_relaxed)){
        uint64_t write=impl_->mirror.writeFrame.load(std::memory_order_relaxed);
        uint64_t read=impl_->mirror.readFrame.load(std::memory_order_acquire);
        // Never advance the consumer's read pointer from the producer: drop this
        // block on overrun instead of risking a concurrent read/write data race.
        if(write-read+static_cast<uint64_t>(frames)>kMirrorCapacity){
            impl_->mirror.overruns.fetch_add(1,std::memory_order_relaxed);
        } else {
            for(int i=0;i<frames;i++){
                size_t slot=(write+static_cast<uint64_t>(i))%kMirrorCapacity;
                impl_->mirror.data[slot*2]=out[i*2];impl_->mirror.data[slot*2+1]=out[i*2+1];
            }
            impl_->mirror.writeFrame.store(write+frames,std::memory_order_release);
        }
    }
    impl_->renderActive.fetch_sub(1,std::memory_order_acq_rel);
}

void AudioEngine::renderMirror(float* out,int frames) noexcept {
    if(!out||frames<=0)return;
    uint64_t write=impl_->mirror.writeFrame.load(std::memory_order_acquire);
    uint64_t read=impl_->mirror.readFrame.load(std::memory_order_relaxed);
    uint64_t queued=write>read?write-read:0;
    const double target=static_cast<double>(impl_->mirror.targetFrames);
    double error=static_cast<double>(queued)-target;
    float correction=impl_->mirror.correction.load(std::memory_order_relaxed);
    correction=clampf(correction+static_cast<float>(error*0.00000008),.9995f,1.0005f);
    impl_->mirror.correction.store(correction,std::memory_order_relaxed);
    double position=std::max(static_cast<double>(read),impl_->mirror.readPosition);
    for(int i=0;i<frames;i++){
        write=impl_->mirror.writeFrame.load(std::memory_order_acquire);
        uint64_t base=static_cast<uint64_t>(position);
        if(write<=base+1||write-base>kMirrorCapacity-2){
            out[i*2]=out[i*2+1]=0;
            impl_->mirror.underruns.fetch_add(1,std::memory_order_relaxed);
            continue;
        }
        float frac=static_cast<float>(position-static_cast<double>(base));
        size_t a=base%kMirrorCapacity,b=(base+1)%kMirrorCapacity;
        out[i*2]=impl_->mirror.data[a*2]*(1-frac)+impl_->mirror.data[b*2]*frac;
        out[i*2+1]=impl_->mirror.data[a*2+1]*(1-frac)+impl_->mirror.data[b*2+1]*frac;
        position+=correction;
    }
    impl_->mirror.readPosition=position;
    impl_->mirror.readFrame.store(static_cast<uint64_t>(position),std::memory_order_release);
}

bool AudioEngine::renderShort(int16_t* out,int frames) noexcept {
    if(!out||frames<=0||frames>kMaxBlockFrames)return false;
    float temp[kMaxBlockFrames*2];
    render(temp,frames);
    for(int i=0;i<frames*2;i++)out[i]=static_cast<int16_t>(clampf(temp[i],-1,1)*32767.0f);
    return true;
}
void AudioEngine::resetMirror() noexcept {
    uint64_t write=impl_->mirror.writeFrame.load(std::memory_order_acquire);
    impl_->mirror.readFrame.store(write,std::memory_order_release);
    impl_->mirror.readPosition=static_cast<double>(write);
    impl_->mirror.correction.store(1.0f,std::memory_order_relaxed);
}
void AudioEngine::setMirrorEnabled(bool enabled) noexcept { impl_->mirrorOn.store(enabled,std::memory_order_release); if(enabled)resetMirror(); }
bool AudioEngine::mirrorEnabled() const noexcept {return impl_->mirrorOn.load(std::memory_order_acquire);}
int AudioEngine::mirrorQueuedFrames() const noexcept {
    uint64_t w=impl_->mirror.writeFrame.load(std::memory_order_acquire),r=impl_->mirror.readFrame.load(std::memory_order_acquire);
    return static_cast<int>(std::min<uint64_t>(w>r?w-r:0,INT32_MAX));
}
float AudioEngine::meterPeak() const noexcept {return impl_->meterPeak.load(std::memory_order_relaxed);}
float AudioEngine::meterRms() const noexcept {return impl_->meterRms.load(std::memory_order_relaxed);}
int AudioEngine::activeVoices() const noexcept {return impl_->activeVoices.load(std::memory_order_relaxed);}
uint64_t AudioEngine::midiEventsProcessed() const noexcept {return impl_->midiProcessed.load(std::memory_order_relaxed);}
uint64_t AudioEngine::midiQueueOverflows() const noexcept {return impl_->midiOverflows.load(std::memory_order_relaxed);}
uint64_t AudioEngine::renderUnderruns() const noexcept {return impl_->renderUnderruns.load(std::memory_order_relaxed);}
uint64_t AudioEngine::mirrorUnderruns() const noexcept {return impl_->mirror.underruns.load(std::memory_order_relaxed);}
uint64_t AudioEngine::mirrorOverruns() const noexcept {return impl_->mirror.overruns.load(std::memory_order_relaxed);}
double percentile(const std::atomic<uint64_t>* values, size_t capacity, uint64_t count, double p) noexcept {
    size_t n=static_cast<size_t>(std::min<uint64_t>(count,capacity));
    if(n==0)return 0.0;
    std::array<uint64_t,512> copy{};
    for(size_t i=0;i<n;i++)copy[i]=values[i].load(std::memory_order_relaxed);
    std::sort(copy.begin(),copy.begin()+static_cast<ptrdiff_t>(n));
    size_t index=std::min(n-1,static_cast<size_t>(std::ceil(p*n)-1));
    return static_cast<double>(copy[index])/1000000.0;
}
double AudioEngine::midiP50Ms() const noexcept {return percentile(impl_->midiLatency,256,impl_->midiLatencyCount.load(),.50);}
double AudioEngine::midiP95Ms() const noexcept {return percentile(impl_->midiLatency,256,impl_->midiLatencyCount.load(),.95);}
double AudioEngine::midiP99Ms() const noexcept {return percentile(impl_->midiLatency,256,impl_->midiLatencyCount.load(),.99);}
double AudioEngine::renderP95Ms() const noexcept {return percentile(impl_->renderLatency,512,impl_->renderLatencyCount.load(),.95);}
double AudioEngine::mirrorDriftPpm() const noexcept {return (impl_->mirror.correction.load(std::memory_order_relaxed)-1.0f)*1000000.0;}
int AudioEngine::samplerKind() const noexcept {return impl_->samplerKindPublished.load(std::memory_order_acquire);}
const char* AudioEngine::samplerName() const noexcept {switch(samplerKind()){case 1:return "sfizz/SFZ";case 2:return "FluidSynth/SF2-SF3";default:return "Native synth";}}
std::string AudioEngine::diagnostics(int mainRouteId,int mirrorRouteId,int mainXruns,int mirrorXruns,int mainBufferFrames,int mirrorBufferFrames) const {
    char b[1024];
    std::snprintf(b,sizeof(b),
        "{\"sampleRate\":48000,\"backend\":\"Oboe/AAudio + native C++\",\"sampler\":\"%s\",\"samplerKind\":%d,"
        "\"mainRouteId\":%d,\"mirrorRouteId\":%d,\"mainXruns\":%d,\"mirrorXruns\":%d,"
        "\"mainBufferFrames\":%d,\"mirrorBufferFrames\":%d,\"activeVoices\":%d,"
        "\"peak\":%.5f,\"rms\":%.5f,\"midiEvents\":%llu,\"midiQueueOverflows\":%llu,"
        "\"renderUnderruns\":%llu,\"mirrorUnderruns\":%llu,\"mirrorOverruns\":%llu,"
        "\"mirrorQueuedFrames\":%d,\"mirrorDriftPpm\":%.2f,\"midiP50Ms\":%.3f,\"midiP95Ms\":%.3f,\"midiP99Ms\":%.3f,\"renderP95Ms\":%.3f}",
        samplerName(),samplerKind(),mainRouteId,mirrorRouteId,mainXruns,mirrorXruns,mainBufferFrames,mirrorBufferFrames,
        activeVoices(),meterPeak(),meterRms(),static_cast<unsigned long long>(midiEventsProcessed()),
        static_cast<unsigned long long>(midiQueueOverflows()),static_cast<unsigned long long>(renderUnderruns()),
        static_cast<unsigned long long>(mirrorUnderruns()),static_cast<unsigned long long>(mirrorOverruns()),
        mirrorQueuedFrames(),mirrorDriftPpm(),midiP50Ms(),midiP95Ms(),midiP99Ms(),renderP95Ms());
    return b;
}

AudioEngine* getEngine() noexcept;
bool ensureEngine();
} // namespace padstage

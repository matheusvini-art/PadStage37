#pragma once

#include <array>
#include <atomic>
#include <cstdint>
#include <memory>
#include <mutex>
#include <string>
#include <vector>

namespace padstage {

class AudioEngine final {
public:
    static constexpr int kSampleRate = 48000;
    static constexpr int kBlockFrames = 192;
    static constexpr int kMaxBlockFrames = 1024;
    static constexpr int kMaxVoices = 96;
    static constexpr int kMaxPads = 16;

    AudioEngine();
    ~AudioEngine();
    AudioEngine(const AudioEngine&) = delete;
    AudioEngine& operator=(const AudioEngine&) = delete;

    bool loadSfz(const char* path);
    bool loadSf2(const char* path, int bank, int preset);
    bool isSamplerLoaded() const noexcept;

    bool enqueueMidiNoteOn(int device, int channel, int note, int velocity, int padIndex);
    bool enqueueMidiNoteOff(int device, int channel, int note, int velocity);
    bool enqueueMidiCc(int device, int channel, int controller, int value);
    bool enqueueMidiPitch(int device, int channel, float normalized);
    bool enqueueMidiChannelPressure(int device, int channel, float pressure);
    bool enqueueMidiPolyPressure(int device, int channel, int note, float pressure);
    bool enqueueDeviceRelease(int device);

    bool enqueueVoice(int voiceId, int note, float velocity, int timbre, int layer,
                      float brightness, float attack, float gain, float pan);
    bool enqueueVoiceOff(int voiceId, float releaseSeconds);
    bool enqueuePad(int sound, float pitch, float velocity, float volume, float pan,
                    float low, float high, int delayMs);
    bool enqueueTone(float startHz, float endHz, float duration, float amplitude,
                     int waveform, int delayMs);
    bool enqueueNoise(float centerHz, float duration, float amplitude,
                      int filter, int delayMs);

    bool enqueuePerformanceConfig(const int* timbres, const float* volumes,
                                  float brightness, float velocityCurve,
                                  int transpose, int octave, int splitNote,
                                  bool split, bool channel10, bool fixedPads,
                                  const int* padNotes, const int* padSounds,
                                  const float* padVolumes, const float* padPitches,
                                  const float* padPans, const float* padLow,
                                  const float* padHigh, int padCount);
    bool enqueueMix(float master, float drums, float keys, float delayMix,
                    float reverbMix, float ambienceMix, float chorusMix,
                    float feedback, float delaySeconds, float reverbSize,
                    float lowDb, float midDb, float highDb, bool muteDrums,
                    bool muteKeys, bool mono, int soloBus,
                    const float* faders, const float* layerReverb);
    bool enqueueLayerVolume(int layer, float value);
    bool enqueueFocusGain(float value);
    bool enqueueStopAll();

    bool loadInstrumentSample(const char* timbre, int rootNote, int lowNote, int highNote,
                              int minVelocity, int maxVelocity, float gain,
                              int loopStart, int loopEnd, const float* mono,
                              int length, int sampleRate);
    bool loadSample(int keyHash, const float* mono, int length, int sampleRate);
    bool playSample(int keyHash, float volume, float rate, float pan);
    void startRecording();
    std::vector<uint8_t> stopRecordingWav();

    void render(float* interleavedStereo, int frames) noexcept;
    void renderMirror(float* interleavedStereo, int frames) noexcept;
    bool renderShort(int16_t* interleavedStereo, int frames) noexcept;
    void resetMirror() noexcept;
    void setMirrorEnabled(bool enabled) noexcept;
    bool mirrorEnabled() const noexcept;
    int mirrorQueuedFrames() const noexcept;

    float meterPeak() const noexcept;
    float meterRms() const noexcept;
    int activeVoices() const noexcept;
    uint64_t midiEventsProcessed() const noexcept;
    uint64_t midiQueueOverflows() const noexcept;
    uint64_t renderUnderruns() const noexcept;
    uint64_t mirrorUnderruns() const noexcept;
    uint64_t mirrorOverruns() const noexcept;
    double midiP50Ms() const noexcept;
    double midiP95Ms() const noexcept;
    double midiP99Ms() const noexcept;
    double renderP95Ms() const noexcept;
    double mirrorDriftPpm() const noexcept;
    int samplerKind() const noexcept;
    const char* samplerName() const noexcept;
    std::string diagnostics(int mainRouteId, int mirrorRouteId,
                            int mainXruns, int mirrorXruns,
                            int mainBufferFrames, int mirrorBufferFrames) const;

private:
    struct Impl;
    std::unique_ptr<Impl> impl_;
};

AudioEngine* getEngine() noexcept;
bool ensureEngine();

} // namespace padstage

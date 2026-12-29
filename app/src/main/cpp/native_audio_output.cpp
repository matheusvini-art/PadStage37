#include <jni.h>
#include <oboe/Oboe.h>

#include <algorithm>
#include <array>
#include <atomic>
#include <climits>
#include <cstdint>
#include <initializer_list>
#include <memory>
#include <mutex>
#include <utility>

namespace {
constexpr int32_t kSampleRate = 48000;
constexpr int32_t kChannelCount = 2;
constexpr uint32_t kRingCapacityFrames = 8192;

class AudioOutput final : public oboe::AudioStreamDataCallback,
                          public oboe::AudioStreamErrorCallback {
public:
    bool start(int32_t requestedDeviceId) {
        failed_.store(false, std::memory_order_release);
        callbackUnderruns_.store(0, std::memory_order_release);
        for (const auto sharing : {oboe::SharingMode::Exclusive, oboe::SharingMode::Shared}) {
            oboe::AudioStreamBuilder builder;
            builder.setDirection(oboe::Direction::Output)
                    ->setPerformanceMode(oboe::PerformanceMode::LowLatency)
                    ->setSharingMode(sharing)
                    ->setFormat(oboe::AudioFormat::Float)
                    ->setChannelCount(kChannelCount)
                    ->setSampleRate(kSampleRate)
                    ->setUsage(oboe::Usage::Game)
                    ->setContentType(oboe::ContentType::Music)
                    ->setDataCallback(this)
                    ->setErrorCallback(this);
            if (requestedDeviceId >= 0) builder.setDeviceId(requestedDeviceId);

            std::shared_ptr<oboe::AudioStream> opened;
            const oboe::Result result = builder.openStream(opened);
            if (result != oboe::Result::OK || !opened) continue;
            const int32_t burst = std::max(1, opened->getFramesPerBurst());
            const int32_t desired = std::min<int32_t>(
                    static_cast<int32_t>(kRingCapacityFrames / 2), burst * 2);
            const int32_t primeFrames = std::min<int32_t>(burst, desired);
            (void) opened->setBufferSizeInFrames(desired);
            // The ring is zero-initialized. Prime one burst of silence to reduce startup
            // underruns without hiding the producer behind a large software queue.
            readFrames_.store(0, std::memory_order_release);
            writeFrames_.store(static_cast<uint32_t>(primeFrames), std::memory_order_release);
            if (opened->requestStart() == oboe::Result::OK) {
                std::lock_guard<std::mutex> lock(streamMutex_);
                stream_ = std::move(opened);
                return true;
            }
            (void) opened->close();
            readFrames_.store(0, std::memory_order_release);
            writeFrames_.store(0, std::memory_order_release);
        }
        return false;
    }

    void stop() {
        std::shared_ptr<oboe::AudioStream> current;
        {
            std::lock_guard<std::mutex> lock(streamMutex_);
            current = std::move(stream_);
        }
        if (current) {
            (void) current->requestStop();
            (void) current->close();
        }
        readFrames_.store(0, std::memory_order_release);
        writeFrames_.store(0, std::memory_order_release);
    }

    bool isRunning() const {
        const auto current = getStream();
        if (!current || failed_.load(std::memory_order_acquire)) return false;
        const auto state = current->getState();
        return state == oboe::StreamState::Started || state == oboe::StreamState::Starting;
    }

    bool write(JNIEnv *env, jfloatArray input) {
        if (!input || !getStream() || failed_.load(std::memory_order_acquire)) return false;
        const jsize length = env->GetArrayLength(input);
        if (length <= 0 || (length % kChannelCount) != 0) return false;
        const uint32_t frames = static_cast<uint32_t>(length / kChannelCount);
        const uint32_t write = writeFrames_.load(std::memory_order_relaxed);
        const uint32_t read = readFrames_.load(std::memory_order_acquire);
        if (frames > kRingCapacityFrames || write - read + frames > kRingCapacityFrames) return false;
        jfloat *samples = env->GetFloatArrayElements(input, nullptr);
        if (!samples) return false;
        for (uint32_t frame = 0; frame < frames; ++frame) {
            const uint32_t slot = (write + frame) % kRingCapacityFrames;
            ring_[slot * kChannelCount] = samples[frame * kChannelCount];
            ring_[slot * kChannelCount + 1] = samples[frame * kChannelCount + 1];
        }
        env->ReleaseFloatArrayElements(input, samples, JNI_ABORT);
        writeFrames_.store(write + frames, std::memory_order_release);
        return true;
    }

    oboe::DataCallbackResult onAudioReady(oboe::AudioStream *, void *audioData,
                                          int32_t numFrames) override {
        auto *output = static_cast<float *>(audioData);
        const uint32_t read = readFrames_.load(std::memory_order_relaxed);
        const uint32_t write = writeFrames_.load(std::memory_order_acquire);
        const uint32_t requested = static_cast<uint32_t>(std::max(0, numFrames));
        const uint32_t available = std::min<uint32_t>(write - read, requested);
        for (uint32_t frame = 0; frame < available; ++frame) {
            const uint32_t slot = (read + frame) % kRingCapacityFrames;
            output[frame * kChannelCount] = ring_[slot * kChannelCount];
            output[frame * kChannelCount + 1] = ring_[slot * kChannelCount + 1];
        }
        if (available < requested) {
            std::fill(output + available * kChannelCount,
                      output + requested * kChannelCount, 0.0f);
            callbackUnderruns_.fetch_add(1, std::memory_order_relaxed);
        }
        readFrames_.store(read + available, std::memory_order_release);
        return oboe::DataCallbackResult::Continue;
    }

    void onErrorBeforeClose(oboe::AudioStream *, oboe::Result) override {
        failed_.store(true, std::memory_order_release);
    }
    void onErrorAfterClose(oboe::AudioStream *, oboe::Result) override {
        failed_.store(true, std::memory_order_release);
    }

    int32_t queuedFrames() const {
        const uint32_t write = writeFrames_.load(std::memory_order_acquire);
        const uint32_t read = readFrames_.load(std::memory_order_acquire);
        return static_cast<int32_t>(std::min<uint32_t>(write - read, INT32_MAX));
    }
    int32_t targetQueueFrames() const {
        const auto current = getStream();
        return current ? std::max(2, current->getFramesPerBurst()) : 192;
    }
    int32_t xRunCount() const {
        const auto current = getStream();
        if (!current) return -1;
        const auto xruns = current->getXRunCount();
        return xruns ? xruns.value() : -1;
    }
    int32_t callbackUnderruns() const { return callbackUnderruns_.load(std::memory_order_relaxed); }
    int32_t bufferFrames() const { const auto stream = getStream(); return stream ? stream->getBufferSizeInFrames() : 0; }
    int32_t bufferCapacityFrames() const { const auto stream = getStream(); return stream ? stream->getBufferCapacityInFrames() : 0; }
    int32_t burstFrames() const { const auto stream = getStream(); return stream ? stream->getFramesPerBurst() : 0; }
    int32_t routedDeviceId() const { const auto stream = getStream(); return stream ? stream->getDeviceId() : -1; }

private:
    std::shared_ptr<oboe::AudioStream> getStream() const {
        std::lock_guard<std::mutex> lock(streamMutex_);
        return stream_;
    }
    // The Oboe callback performs bounded copies and atomics only: no JNI, locks,
    // allocations, file access, logging or blocking operations on the audio thread.
    alignas(64) std::array<float, kRingCapacityFrames * kChannelCount> ring_{};
    alignas(64) std::atomic<uint32_t> readFrames_{0};
    alignas(64) std::atomic<uint32_t> writeFrames_{0};
    std::atomic<int32_t> callbackUnderruns_{0};
    std::atomic<bool> failed_{false};
    mutable std::mutex streamMutex_; // used only outside the audio callback
    std::shared_ptr<oboe::AudioStream> stream_;
};

std::mutex gOutputMutex;
std::shared_ptr<AudioOutput> gOutput;
std::shared_ptr<AudioOutput> getOutput() {
    std::lock_guard<std::mutex> lock(gOutputMutex);
    return gOutput;
}
} // namespace

extern "C" JNIEXPORT jboolean JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeStart(JNIEnv *, jclass, jint deviceId) {
    auto output = std::make_shared<AudioOutput>();
    if (!output->start(deviceId)) return JNI_FALSE;
    std::shared_ptr<AudioOutput> old;
    {
        std::lock_guard<std::mutex> lock(gOutputMutex);
        old = std::move(gOutput);
        gOutput = output;
    }
    if (old) old->stop();
    return JNI_TRUE;
}
extern "C" JNIEXPORT void JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeStop(JNIEnv *, jclass) {
    std::shared_ptr<AudioOutput> output;
    {
        std::lock_guard<std::mutex> lock(gOutputMutex);
        output = std::move(gOutput);
    }
    if (output) output->stop();
}
extern "C" JNIEXPORT jboolean JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeIsRunning(JNIEnv *, jclass) {
    const auto output = getOutput();
    return output && output->isRunning() ? JNI_TRUE : JNI_FALSE;
}
extern "C" JNIEXPORT jboolean JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeWrite(JNIEnv *env, jclass, jfloatArray data) {
    const auto output = getOutput();
    return output && output->write(env, data) ? JNI_TRUE : JNI_FALSE;
}
#define PADSTAGE_OUTPUT_INT_METHOD(javaName, methodName, fallback) \
extern "C" JNIEXPORT jint JNICALL Java_com_padstage_app_NativeAudioOutput_##javaName(JNIEnv *, jclass) { \
    const auto output = getOutput(); \
    return output ? output->methodName() : fallback; \
}
PADSTAGE_OUTPUT_INT_METHOD(nativeQueuedFrames, queuedFrames, 0)
PADSTAGE_OUTPUT_INT_METHOD(nativeTargetQueueFrames, targetQueueFrames, 384)
PADSTAGE_OUTPUT_INT_METHOD(nativeXRunCount, xRunCount, -1)
PADSTAGE_OUTPUT_INT_METHOD(nativeCallbackUnderruns, callbackUnderruns, -1)
PADSTAGE_OUTPUT_INT_METHOD(nativeBufferFrames, bufferFrames, 0)
PADSTAGE_OUTPUT_INT_METHOD(nativeBufferCapacityFrames, bufferCapacityFrames, 0)
PADSTAGE_OUTPUT_INT_METHOD(nativeBurstFrames, burstFrames, 0)
PADSTAGE_OUTPUT_INT_METHOD(nativeRoutedDeviceId, routedDeviceId, -1)

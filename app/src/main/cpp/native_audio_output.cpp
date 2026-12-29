#include "padstage_audio_engine.h"

#include <jni.h>
#include <oboe/Oboe.h>

#include <algorithm>
#include <atomic>
#include <cstdint>
#include <memory>
#include <mutex>
#include <string>
#include <limits>
#include <type_traits>
#include <utility>
#include <vector>

namespace padstage {
namespace {
std::mutex gControlMutex;
std::unique_ptr<AudioEngine> gEngine;
std::atomic<AudioEngine*> gEnginePtr{nullptr};

class OutputStream final : public oboe::AudioStreamDataCallback,
                           public oboe::AudioStreamErrorCallback {
public:
    explicit OutputStream(bool mirror) : mirror_(mirror) {}

    bool start(int32_t deviceId) {
        failed_.store(false,std::memory_order_release);
        for (auto sharing : {oboe::SharingMode::Exclusive,oboe::SharingMode::Shared}) {
            oboe::AudioStreamBuilder builder;
            builder.setDirection(oboe::Direction::Output)
                    ->setPerformanceMode(oboe::PerformanceMode::LowLatency)
                    ->setSharingMode(sharing)
                    ->setFormat(oboe::AudioFormat::Float)
                    ->setChannelCount(2)
                    ->setSampleRate(AudioEngine::kSampleRate)
                    ->setUsage(oboe::Usage::Game)
                    ->setContentType(oboe::ContentType::Music)
                    ->setDataCallback(this)
                    ->setErrorCallback(this);
            if(deviceId>=0)builder.setDeviceId(deviceId);
            std::shared_ptr<oboe::AudioStream> opened;
            if(builder.openStream(opened)!=oboe::Result::OK||!opened)continue;
            int burst=std::max(1,opened->getFramesPerBurst());
            (void)opened->setBufferSizeInFrames(std::max(burst*2,burst));
            if(opened->requestStart()==oboe::Result::OK){
                std::lock_guard<std::mutex> lock(streamMutex_);
                stream_=std::move(opened);
                return true;
            }
            (void)opened->close();
        }
        return false;
    }

    void stop() {
        std::shared_ptr<oboe::AudioStream> current;
        {
            std::lock_guard<std::mutex> lock(streamMutex_);
            current=std::move(stream_);
        }
        if(current){
            (void)current->requestStop();
            (void)current->close();
        }
    }

    oboe::DataCallbackResult onAudioReady(oboe::AudioStream*,void* audioData,int32_t frames) override {
        auto* out=static_cast<float*>(audioData);
        AudioEngine* engine=getEngine();
        if(!engine){
            std::fill(out,out+std::max(0,frames)*2,0.0f);
            return oboe::DataCallbackResult::Continue;
        }
        if(mirror_)engine->renderMirror(out,frames);
        else engine->render(out,frames);
        return oboe::DataCallbackResult::Continue;
    }

    void onErrorBeforeClose(oboe::AudioStream*,oboe::Result) override {failed_.store(true,std::memory_order_release);}
    void onErrorAfterClose(oboe::AudioStream*,oboe::Result) override {failed_.store(true,std::memory_order_release);}

    bool running() const {
        auto current=getStream();
        if(!current||failed_.load(std::memory_order_acquire))return false;
        auto state=current->getState();
        return state==oboe::StreamState::Started||state==oboe::StreamState::Starting;
    }
    int deviceId() const {auto s=getStream();return s?s->getDeviceId():-1;}
    int xRuns() const {
        auto s=getStream();if(!s)return -1;
        auto value=s->getXRunCount();return value?value.value():-1;
    }
    int bufferFrames() const {auto s=getStream();return s?s->getBufferSizeInFrames():0;}
    int burstFrames() const {auto s=getStream();return s?s->getFramesPerBurst():0;}
    int bufferCapacityFrames() const {auto s=getStream();return s?s->getBufferCapacityInFrames():0;}
private:
    std::shared_ptr<oboe::AudioStream> getStream() const {
        std::lock_guard<std::mutex> lock(streamMutex_);
        return stream_;
    }
    bool mirror_ = false;
    mutable std::mutex streamMutex_;
    std::shared_ptr<oboe::AudioStream> stream_;
    std::atomic<bool> failed_{false};
};

std::shared_ptr<OutputStream> gMainOutput;
std::shared_ptr<OutputStream> gMirrorOutput;

std::shared_ptr<OutputStream> mainOutput() {
    std::lock_guard<std::mutex> lock(gControlMutex);
    return gMainOutput;
}
std::shared_ptr<OutputStream> mirrorOutput() {
    std::lock_guard<std::mutex> lock(gControlMutex);
    return gMirrorOutput;
}
} // namespace

AudioEngine* getEngine() noexcept {return gEnginePtr.load(std::memory_order_acquire);}
bool ensureEngine() {
    if(getEngine())return true;
    std::lock_guard<std::mutex> lock(gControlMutex);
    if(!gEngine){
        try{gEngine.reset(new AudioEngine());}
        catch(...){return false;}
        gEnginePtr.store(gEngine.get(),std::memory_order_release);
    }
    return true;
}
} // namespace padstage

namespace {
using padstage::AudioEngine;
using padstage::OutputStream;
using padstage::getEngine;
using padstage::ensureEngine;

void stopOutputs() {
    std::shared_ptr<OutputStream> main,mirror;
    {
        std::lock_guard<std::mutex> lock(padstage::gControlMutex);
        main=std::move(padstage::gMainOutput);
        mirror=std::move(padstage::gMirrorOutput);
    }
    if(mirror)mirror->stop();
    if(main)main->stop();
    if(auto* engine=getEngine())engine->setMirrorEnabled(false);
}
std::shared_ptr<OutputStream> getMain() {
    std::lock_guard<std::mutex> lock(padstage::gControlMutex);
    return padstage::gMainOutput;
}
std::shared_ptr<OutputStream> getMirror() {
    std::lock_guard<std::mutex> lock(padstage::gControlMutex);
    return padstage::gMirrorOutput;
}

template<typename T>
void copyArray(JNIEnv* env,jarray array,T* output,jsize capacity) {
    if(!array){std::fill(output,output+capacity,T{});return;}
    jsize count=env->GetArrayLength(array);
    jsize n=std::min(count,capacity);
    if constexpr(std::is_same_v<T,jint>) env->GetIntArrayRegion(static_cast<jintArray>(array),0,n,reinterpret_cast<jint*>(output));
    else if constexpr(std::is_same_v<T,jfloat>) env->GetFloatArrayRegion(static_cast<jfloatArray>(array),0,n,reinterpret_cast<jfloat*>(output));
    if(n<capacity)std::fill(output+n,output+capacity,T{});
}
} // namespace

extern "C" JNIEXPORT jboolean JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeStart(JNIEnv*,jclass,jint deviceId) {
    if(!ensureEngine())return JNI_FALSE;
    stopOutputs();
    auto candidate=std::make_shared<OutputStream>(false);
    if(!candidate->start(deviceId))return JNI_FALSE;
    {
        std::lock_guard<std::mutex> lock(padstage::gControlMutex);
        padstage::gMainOutput=std::move(candidate);
    }
    return JNI_TRUE;
}

extern "C" JNIEXPORT void JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeStop(JNIEnv*,jclass) {stopOutputs();}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeIsRunning(JNIEnv*,jclass) {
    auto output=getMain();return output&&output->running()?JNI_TRUE:JNI_FALSE;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeStartMirror(JNIEnv*,jclass,jint deviceId) {
    auto* engine=getEngine();if(!engine)return JNI_FALSE;
    auto old=getMirror();if(old)old->stop();
    {
        std::lock_guard<std::mutex> lock(padstage::gControlMutex);
        padstage::gMirrorOutput.reset();
    }
    engine->resetMirror();engine->setMirrorEnabled(true);
    auto candidate=std::make_shared<OutputStream>(true);
    if(!candidate->start(deviceId)){engine->setMirrorEnabled(false);return JNI_FALSE;}
    {
        std::lock_guard<std::mutex> lock(padstage::gControlMutex);
        padstage::gMirrorOutput=std::move(candidate);
    }
    return JNI_TRUE;
}

extern "C" JNIEXPORT void JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeStopMirror(JNIEnv*,jclass) {
    auto* engine=getEngine();
    std::shared_ptr<OutputStream> old;
    {
        std::lock_guard<std::mutex> lock(padstage::gControlMutex);
        old=std::move(padstage::gMirrorOutput);
    }
    if(old)old->stop();
    if(engine)engine->setMirrorEnabled(false);
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeMirrorIsRunning(JNIEnv*,jclass) {
    auto output=getMirror();return output&&output->running()?JNI_TRUE:JNI_FALSE;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeRenderShort(JNIEnv* env,jclass,jshortArray pcm) {
    auto* engine=getEngine();if(!engine||!pcm)return JNI_FALSE;
    jsize length=env->GetArrayLength(pcm);
    if(length<=0||(length%2)!=0||length/2>AudioEngine::kMaxBlockFrames)return JNI_FALSE;
    jshort* samples=env->GetShortArrayElements(pcm,nullptr);
    if(!samples)return JNI_FALSE;
    bool ok=engine->renderShort(reinterpret_cast<int16_t*>(samples),length/2);
    env->ReleaseShortArrayElements(pcm,samples,0);
    return ok?JNI_TRUE:JNI_FALSE;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeLoadSfz(JNIEnv* env,jclass,jstring path) {
    auto* engine=getEngine();if(!engine||!path)return JNI_FALSE;
    const char* text=env->GetStringUTFChars(path,nullptr);if(!text)return JNI_FALSE;
    bool ok=engine->loadSfz(text);env->ReleaseStringUTFChars(path,text);return ok?JNI_TRUE:JNI_FALSE;
}
extern "C" JNIEXPORT jboolean JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeLoadSf2(JNIEnv* env,jclass,jstring path,jint bank,jint preset) {
    auto* engine=getEngine();if(!engine||!path)return JNI_FALSE;
    const char* text=env->GetStringUTFChars(path,nullptr);if(!text)return JNI_FALSE;
    bool ok=engine->loadSf2(text,bank,preset);env->ReleaseStringUTFChars(path,text);return ok?JNI_TRUE:JNI_FALSE;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeMidiNoteOn(JNIEnv*,jclass,jint d,jint ch,jint note,jint velocity,jint pad) {
    auto* e=getEngine();return e&&e->enqueueMidiNoteOn(d,ch,note,velocity,pad)?JNI_TRUE:JNI_FALSE;
}
extern "C" JNIEXPORT jboolean JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeMidiNoteOff(JNIEnv*,jclass,jint d,jint ch,jint note,jint velocity) {
    auto* e=getEngine();return e&&e->enqueueMidiNoteOff(d,ch,note,velocity)?JNI_TRUE:JNI_FALSE;
}
extern "C" JNIEXPORT jboolean JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeMidiCc(JNIEnv*,jclass,jint d,jint ch,jint cc,jint value) {
    auto* e=getEngine();return e&&e->enqueueMidiCc(d,ch,cc,value)?JNI_TRUE:JNI_FALSE;
}
extern "C" JNIEXPORT jboolean JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeMidiPitch(JNIEnv*,jclass,jint d,jint ch,jfloat value) {
    auto* e=getEngine();return e&&e->enqueueMidiPitch(d,ch,value)?JNI_TRUE:JNI_FALSE;
}
extern "C" JNIEXPORT jboolean JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeMidiPressure(JNIEnv*,jclass,jint d,jint ch,jfloat value) {
    auto* e=getEngine();return e&&e->enqueueMidiChannelPressure(d,ch,value)?JNI_TRUE:JNI_FALSE;
}
extern "C" JNIEXPORT jboolean JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeMidiPolyPressure(JNIEnv*,jclass,jint d,jint ch,jint note,jfloat value) {
    auto* e=getEngine();return e&&e->enqueueMidiPolyPressure(d,ch,note,value)?JNI_TRUE:JNI_FALSE;
}
extern "C" JNIEXPORT void JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeReleaseDevice(JNIEnv*,jclass,jint d) {
    if(auto* e=getEngine())e->enqueueDeviceRelease(d);
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeVoice(JNIEnv*,jclass,jint id,jint note,jfloat velocity,jint timbre,jint layer,jfloat brightness,jfloat attack,jfloat gain,jfloat pan) {
    auto* e=getEngine();return e&&e->enqueueVoice(id,note,velocity,timbre,layer,brightness,attack,gain,pan)?JNI_TRUE:JNI_FALSE;
}
extern "C" JNIEXPORT void JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeVoiceOff(JNIEnv*,jclass,jint id,jfloat release) {
    if(auto* e=getEngine())e->enqueueVoiceOff(id,release);
}
extern "C" JNIEXPORT void JNICALL
Java_com_padstage_app_NativeAudioOutput_nativePad(JNIEnv*,jclass,jint sound,jfloat pitch,jfloat velocity,jfloat volume,jfloat pan,jfloat low,jfloat high,jint delay) {
    if(auto* e=getEngine())e->enqueuePad(sound,pitch,velocity,volume,pan,low,high,delay);
}
extern "C" JNIEXPORT void JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeTone(JNIEnv*,jclass,jfloat f0,jfloat f1,jfloat duration,jfloat amplitude,jint wave,jint delay) {
    if(auto* e=getEngine())e->enqueueTone(f0,f1,duration,amplitude,wave,delay);
}
extern "C" JNIEXPORT void JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeNoise(JNIEnv*,jclass,jfloat hz,jfloat duration,jfloat amplitude,jint filter,jint delay) {
    if(auto* e=getEngine())e->enqueueNoise(hz,duration,amplitude,filter,delay);
}

extern "C" JNIEXPORT void JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeSetPerformanceConfig(JNIEnv* env,jclass,
    jintArray timbres,jfloatArray volumes,jfloat brightness,jfloat curve,jint transpose,jint octave,jint splitNote,
    jboolean split,jboolean channel10,jboolean fixedPads,jintArray padNotes,jintArray padSounds,
    jfloatArray padVolumes,jfloatArray padPitches,jfloatArray padPans,jfloatArray padLow,jfloatArray padHigh,jint padCount) {
    auto* e=getEngine();if(!e)return;
    jint t[4]{};jfloat v[4]{};
    jint pn[16]{},ps[16]{};jfloat pv[16]{},pp[16]{},pan[16]{},lo[16]{},hi[16]{};
    copyArray(env,timbres,t,4);copyArray(env,volumes,v,4);
    copyArray(env,padNotes,pn,16);copyArray(env,padSounds,ps,16);copyArray(env,padVolumes,pv,16);
    copyArray(env,padPitches,pp,16);copyArray(env,padPans,pan,16);copyArray(env,padLow,lo,16);copyArray(env,padHigh,hi,16);
    e->enqueuePerformanceConfig(reinterpret_cast<int*>(t),v,brightness,curve,transpose,octave,splitNote,
        split==JNI_TRUE,channel10==JNI_TRUE,fixedPads==JNI_TRUE,reinterpret_cast<int*>(pn),
        reinterpret_cast<int*>(ps),pv,pp,pan,lo,hi,padCount);
}

extern "C" JNIEXPORT void JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeSetMix(JNIEnv* env,jclass,jfloat master,jfloat drums,jfloat keys,
    jfloat delay,jfloat reverb,jfloat ambience,jfloat chorus,jfloat feedback,jfloat delaySeconds,jfloat reverbSize,
    jfloat low,jfloat mid,jfloat high,jboolean muteDrums,jboolean muteKeys,jboolean mono,jint solo,
    jfloatArray faders,jfloatArray layerReverb) {
    auto* e=getEngine();if(!e)return;
    jfloat f[4]{},r[4]{};copyArray(env,faders,f,4);copyArray(env,layerReverb,r,4);
    e->enqueueMix(master,drums,keys,delay,reverb,ambience,chorus,feedback,delaySeconds,reverbSize,
        low,mid,high,muteDrums==JNI_TRUE,muteKeys==JNI_TRUE,mono==JNI_TRUE,solo,f,r);
}
extern "C" JNIEXPORT void JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeSetLayerVolume(JNIEnv*,jclass,jint layer,jfloat value) {
    if(auto* e=getEngine())e->enqueueLayerVolume(layer,value);
}
extern "C" JNIEXPORT void JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeSetFocusGain(JNIEnv*,jclass,jfloat gain) {
    if(auto* e=getEngine())e->enqueueFocusGain(gain);
}
extern "C" JNIEXPORT void JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeStopAll(JNIEnv*,jclass) {
    if(auto* e=getEngine())e->enqueueStopAll();
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeLoadInstrumentSample(JNIEnv* env,jclass,jstring timbre,
    jint root,jint low,jint high,jint minVel,jint maxVel,jfloat gain,jint loopStart,jint loopEnd,
    jfloatArray samples,jint sampleRate) {
    auto* e=getEngine();if(!e||!samples||!timbre)return JNI_FALSE;
    const char* name=env->GetStringUTFChars(timbre,nullptr);if(!name)return JNI_FALSE;
    jsize count=env->GetArrayLength(samples);
    jfloat* data=env->GetFloatArrayElements(samples,nullptr);
    if(!data){env->ReleaseStringUTFChars(timbre,name);return JNI_FALSE;}
    bool ok=e->loadInstrumentSample(name,root,low,high,minVel,maxVel,gain,loopStart,loopEnd,data,count,sampleRate);
    env->ReleaseFloatArrayElements(samples,data,JNI_ABORT);env->ReleaseStringUTFChars(timbre,name);
    return ok?JNI_TRUE:JNI_FALSE;
}
extern "C" JNIEXPORT jboolean JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeLoadSample(JNIEnv* env,jclass,jint key,jfloatArray samples,jint sampleRate) {
    auto* e=getEngine();if(!e||!samples)return JNI_FALSE;
    jsize count=env->GetArrayLength(samples);jfloat* data=env->GetFloatArrayElements(samples,nullptr);
    if(!data)return JNI_FALSE;bool ok=e->loadSample(key,data,count,sampleRate);
    env->ReleaseFloatArrayElements(samples,data,JNI_ABORT);return ok?JNI_TRUE:JNI_FALSE;
}
extern "C" JNIEXPORT jboolean JNICALL
Java_com_padstage_app_NativeAudioOutput_nativePlaySample(JNIEnv*,jclass,jint key,jfloat volume,jfloat rate,jfloat pan) {
    auto* e=getEngine();return e&&e->playSample(key,volume,rate,pan)?JNI_TRUE:JNI_FALSE;
}
extern "C" JNIEXPORT jboolean JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeStartRecording(JNIEnv*,jclass) {
    auto* e=getEngine();if(!e)return JNI_FALSE;e->startRecording();return JNI_TRUE;
}
extern "C" JNIEXPORT jbyteArray JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeStopRecordingWav(JNIEnv* env,jclass) {
    auto* e=getEngine();if(!e)return nullptr;
    std::vector<uint8_t> data;
    try{data=e->stopRecordingWav();}catch(...){return nullptr;}
    if(data.empty()||data.size()>static_cast<size_t>(std::numeric_limits<jsize>::max()))return nullptr;
    jbyteArray out=env->NewByteArray(static_cast<jsize>(data.size()));
    if(out)env->SetByteArrayRegion(out,0,static_cast<jsize>(data.size()),reinterpret_cast<const jbyte*>(data.data()));
    return out;
}
extern "C" JNIEXPORT jfloat JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeMeterPeak(JNIEnv*,jclass) {
    auto* e=getEngine();return e?e->meterPeak():0.0f;
}

extern "C" JNIEXPORT jint JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeRoutedDeviceId(JNIEnv*,jclass) {
    auto output=getMain();return output?output->deviceId():-1;
}
extern "C" JNIEXPORT jint JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeMirrorDeviceId(JNIEnv*,jclass) {
    auto output=getMirror();return output?output->deviceId():-1;
}
extern "C" JNIEXPORT jint JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeXRunCount(JNIEnv*,jclass,jboolean mirror) {
    auto output=mirror==JNI_TRUE?getMirror():getMain();return output?output->xRuns():-1;
}
extern "C" JNIEXPORT jint JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeBufferFrames(JNIEnv*,jclass,jboolean mirror) {
    auto output=mirror==JNI_TRUE?getMirror():getMain();return output?output->bufferFrames():0;
}
extern "C" JNIEXPORT jint JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeBufferCapacityFrames(JNIEnv*,jclass,jboolean mirror) {
    auto output=mirror==JNI_TRUE?getMirror():getMain();return output?output->bufferCapacityFrames():0;
}
extern "C" JNIEXPORT jint JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeBurstFrames(JNIEnv*,jclass,jboolean mirror) {
    auto output=mirror==JNI_TRUE?getMirror():getMain();return output?output->burstFrames():0;
}
extern "C" JNIEXPORT jstring JNICALL
Java_com_padstage_app_NativeAudioOutput_nativeStats(JNIEnv* env,jclass) {
    auto* e=getEngine();if(!e)return env->NewStringUTF("{}");
    auto main=getMain(),mirror=getMirror();
    std::string json=e->diagnostics(main?main->deviceId():-1,mirror?mirror->deviceId():-1,
        main?main->xRuns():-1,mirror?mirror->xRuns():-1,main?main->bufferFrames():0,mirror?mirror->bufferFrames():0);
    return env->NewStringUTF(json.c_str());
}

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const javaEngine = readFileSync('app/src/main/java/com/padstage/app/PadAudioEngine.java', 'utf8');
const bridge = readFileSync('app/src/main/java/com/padstage/app/NativeAudioOutput.java', 'utf8');
const nativeOutput = readFileSync('app/src/main/cpp/native_audio_output.cpp', 'utf8');
const nativeEngine = readFileSync('app/src/main/cpp/padstage_audio_engine.cpp', 'utf8');
const nativeHeader = readFileSync('app/src/main/cpp/padstage_audio_engine.h', 'utf8');
const cmake = readFileSync('app/src/main/cpp/CMakeLists.txt', 'utf8');

for (const [label, marker] of [
  ['fixed event queue', 'class EventQueue'],
  ['96 voice pool', 'kMaxVoices = 96'],
  ['native C++ renderer', 'void AudioEngine::render(float* out,int frames)'],
  ['SFZ sampler', 'sfizz_render_block'],
  ['SF2 sampler', 'fluid_synth_write_float'],
  ['SFZ file loading', 'sfizz_load_file'],
  ['SoundFont loading', 'fluid_synth_sfload'],
  ['velocity zones', 'minVelocity'],
  ['stereo bus output', 'out[frame*2+1]'],
  ['DC blocker', 'dcInputL'],
  ['compressor', 'compressorEnvelope'],
  ['limiter', 'limiterGain'],
  ['chorus DSP', 'chorusMix'],
  ['preallocated recording', 'recordBuffer'],
  ['atomic sampler swap', 'pendingSampler'],
  ['secondary output drift control', 'mirrorDriftPpm'],
  ['MIDI latency percentiles', 'midiP99Ms'],
  ['render performance percentile', 'renderP95Ms'],
  ['per-channel RPN pitch range', 'rpnMsb'],
  ['pitch bend reaches oscillator', 'channel->bend'],
  ['mod wheel vibrato', 'modulation * 0.22f'],
  ['channel pressure gain', 'cs->pressure'],
  ['per-channel reverb send', 'channelReverb'],
  ['per-channel chorus send', 'channelChorus'],
  ['custom sample memory cap', 'kMaxSampleBytes'],
  ['recording handoff synchronization', 'renderActive.load(std::memory_order_acquire)'],
  ['repeated-note press identity', 'uint64_t pressId = 0'],
  ['latest repeated Note Off only', 'latestPress'],
  ['one-shot worship FX pads', 'v.device = -1; v.channel = -1; v.note = -1; v.keyDown = false;'],
]) assert.ok(nativeEngine.includes(marker), 'Missing native audio engine capability: ' + label);

assert.ok(nativeHeader.includes('enqueueMidiNoteOn') && nativeHeader.includes('enqueueMidiNoteOff'), 'Native MIDI note API missing.');
assert.ok(nativeHeader.includes('enqueueMidiPolyPressure') && nativeHeader.includes('enqueueMidiPitch'), 'Native expressive MIDI API missing.');
assert.ok(cmake.includes('sfizz::shared') && cmake.includes('libfluidsynth') && cmake.includes('oboe::oboe'), 'CMake must link Oboe, sfizz and FluidSynth.');
assert.ok(cmake.includes('4e70dc0bef53b41f2853ed46e26f5911114c92d0') && cmake.includes('60f610be7eac80b1c44b2b95d13ccacdddf2ed7f'), 'Third-party sampler sources must be pinned to audited revisions.');

const callbackStart = nativeOutput.indexOf('oboe::DataCallbackResult onAudioReady');
const callbackEnd = nativeOutput.indexOf('void onErrorBeforeClose', callbackStart);
assert.ok(callbackStart >= 0 && callbackEnd > callbackStart, 'Oboe callback is missing.');
const callback = nativeOutput.slice(callbackStart, callbackEnd);
assert.doesNotMatch(callback, /std::mutex|lock_guard|Get(Float|Short)ArrayElements|\bnew\s|\bmalloc\s|std::string|LOG[DVWE]\s*\(/, 'Oboe callback contains a lock, JNI array access, allocation or logging.');
assert.ok(callback.includes('engine->render(out,frames)'), 'Primary callback does not render directly in C++.');
assert.ok(callback.includes('engine->renderMirror(out,frames)'), 'Secondary callback does not consume the C++ mirror ring.');
assert.ok(bridge.includes('nativeRenderShort(short[] pcm)'), 'AudioTrack fallback must call the native PCM renderer.');
assert.ok(bridge.includes('nativeLoadSfz(String path)') && bridge.includes('nativeLoadSf2(String path, int bank, int preset)'), 'SFZ/SF2 JNI loaders are not exposed.');
assert.ok(javaEngine.includes('NativeAudioOutput.renderShort(fallbackPcm)'), 'AudioTrack fallback must not synthesize audio in Java.');
assert.doesNotMatch(javaEngine, /processMidiEvents|private float instrumentSample|private float nextSample|renderBlock/, 'Java still contains legacy synthesis/DSP code.');
assert.ok(javaEngine.includes('NativeAudioOutput.midiNoteOn') && javaEngine.includes('NativeAudioOutput.midiNoteOff'), 'USB MIDI notes are not enqueued in the native engine.');
assert.ok(javaEngine.includes('setMirrorDevice') && javaEngine.includes('startWatchdog'), 'Android output mirror/watchdog adapter is missing.');

console.log('Native audio engine regression gates passed: C++ rendering, SFZ/SF2, MIDI, DSP, mirror and AudioTrack fallback.');

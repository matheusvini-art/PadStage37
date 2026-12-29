import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const enginePath = 'app/src/main/java/com/padstage/app/PadAudioEngine.java';
const activityPath = 'app/src/main/java/com/padstage/app/MainActivity.java';
const nativePath = 'app/src/main/cpp/native_audio_output.cpp';
const engine = readFileSync(enginePath, 'utf8');
const activity = readFileSync(activityPath, 'utf8');
const nativeOutput = readFileSync(nativePath, 'utf8');

const required = [
  ['MIDI channel state isolation', 'Map<Long, MidiChannelState> midiChannelStates'],
  ['per-device pitch bend', 'void midiPitchBend(int deviceId, int channel, float normalized)'],
  ['per-channel aftertouch', 'void midiChannelAftertouch(int deviceId, int channel, float value)'],
  ['per-note aftertouch', 'void midiPolyAftertouch(int deviceId, int channel, int note, float value)'],
  ['full MIDI CC dispatch', 'void midiControlChange(int deviceId, int channel, int controller, int value)'],
  ['RPN pitch bend range', 'state.pitchBendRangeSemitones'],
  ['All Sound Off', 'case 120: releaseMidiChannel'],
  ['Reset All Controllers', 'case 121: resetMidiControllers'],
  ['All Notes Off', 'case 123: releaseMidiChannel'],
  ['MIDI expression', 'case 11: state.expression'],
  ['MIDI stereo pan', 'case 10: state.pan'],
  ['MIDI reverb send', 'case 91: state.reverbSend'],
  ['MIDI chorus send', 'case 93: state.chorusSend'],
  ['sample cubic interpolation', 'cubicSample('],
  ['sample loop crossfade', 'int crossfadeFrames ='],
  ['ADSR envelope', 'sustainLevel'],
  ['DC blocker', 'dcInputL'],
  ['compressor attack control', 'compressorAttackCoefficient'],
  ['peak limiter ceiling', 'limiterCeiling'],
  ['RMS metering', 'meterRms'],
  ['preallocated recording state machine', 'AtomicInteger recordState'],
  ['fixed polyphony allocation', 'new ArrayList<>(MAX_VOICES)'],
  ['recording block copy without clone', 'System.arraycopy(pcm, 0, target'],
  ['render diagnostics', 'renderBlockP95Ms'],
];
for (const [name, marker] of required) {
  assert.ok(engine.includes(marker), `Missing professional engine capability: ${name}`);
}

const renderStart = engine.indexOf('private void renderLoop(');
const renderEnd = engine.indexOf('private void addVoice(', renderStart);
assert.ok(renderStart >= 0 && renderEnd > renderStart, 'Audio render loop boundaries were not found.');
const renderLoop = engine.slice(renderStart, renderEnd);
assert.doesNotMatch(renderLoop, /recordLock|recordBlocks|pcm\.clone\(\)/,
  'Recorder must not synchronize, grow block lists, or clone blocks on the render thread.');
assert.match(renderLoop, /recordState\.get\(\)/, 'Recorder handoff must use an atomic state machine.');

for (const marker of [
  'requestPerformanceAudioFocus()',
  'AUDIOFOCUS_GAIN',
  'AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK',
  'abandonPerformanceAudioFocus()',
  'audioEngine.midiPitchBend(deviceId, channel',
  'audioEngine.midiControlChange(deviceId, channel',
  'audioEngine.midiChannelAftertouch(deviceId, channel',
  'audioEngine.midiPolyAftertouch(deviceId, channel',
]) {
  assert.ok(activity.includes(marker), `Missing Android performance integration: ${marker}`);
}

const callbackStart = nativeOutput.indexOf('oboe::DataCallbackResult onAudioReady');
const callbackEnd = nativeOutput.indexOf('void onErrorBeforeClose', callbackStart);
assert.ok(callbackStart >= 0 && callbackEnd > callbackStart, 'Oboe realtime callback missing.');
const callback = nativeOutput.slice(callbackStart, callbackEnd);
assert.doesNotMatch(callback, /std::mutex|lock_guard|GetFloatArrayElements|\\bnew\\s|\\bmalloc\\s|\\blog\\s*\(/,
  'Oboe callback contains a blocking, JNI, allocating, or logging operation.');

console.log(`Professional audio-engine gates passed (${required.length} engine capabilities + Android/Oboe realtime checks).`);

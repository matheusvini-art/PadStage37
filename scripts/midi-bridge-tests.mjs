import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const bridge = readFileSync('app/src/main/assets/bridge.js', 'utf8');
for (const token of ['keyOf', 'window.__devices', 'window.__midi =', 'window.__midiBatch =', 'onmidimessage', 'outputPorts']) {
  assert.ok(bridge.includes(token), 'bridge.js missing '+token);
}
const native = readFileSync('app/src/main/java/com/padstage/app/MainActivity.java', 'utf8');
for (const token of ['private void connectMidi(MidiDeviceInfo info)', 'sendMidiEvent(deviceId, currentPort, event)', 'private String midiDiagnosticsJson()', 'DETECTED_NO_OUTPUT_PORT', 'OPEN_FAILED', 'NO_RECEIVER']) {
  assert.ok(native.includes(token), 'compiled MainActivity missing '+token);
}
const patch = readFileSync('scripts/patch-midi-bridge.py', 'utf8');
for (const token of ['DETECTED_NO_OUTPUT_PORT', 'OPEN_FAILED', 'NO_RECEIVER', 'sendMidiEvent', 'midiDiagnosticsJson', 'MidiStreamDecoder']) {
  assert.ok(patch.includes(token), 'MIDI patch missing '+token);
}

const decoder = readFileSync('app/src/main/java/com/padstage/app/MidiStreamDecoder.java', 'utf8');
for (const token of ['runningStatus', 'systemCommonRemaining', 'inSysEx', 'void accept(', 'value >= 0xf8']) {
  assert.ok(decoder.includes(token), 'MIDI stream decoder missing '+token);
}
const nativePatch = readFileSync('scripts/patch-midi-bridge.py', 'utf8');
assert.ok(nativePatch.includes('decoder.accept(message, offset, length'), 'Android receiver must delegate every USB callback to the stateful decoder.');


const status = { textContent: '', title: '' };
const removedInputs = [];
let scanCalls = 0;
const android = { scan() { scanCalls++; } };
const sandbox = {
  Android: android,
  window: { Android: android, setTimeout, __devices: null, __midiInputRemoved: input => removedInputs.push(input.id) },
  navigator: {},
  document: { getElementById: id => id === 'status' ? status : null },
  performance: { now: () => 12.5 },
  Uint8Array,
  Map,
  Array,
  Number,
  String
};
vm.runInNewContext(bridge, sandbox);
assert.equal(scanCalls, 1, 'USB MIDI discovery must start automatically when the app bridge loads');
const access = await sandbox.navigator.requestMIDIAccess();
assert.equal(scanCalls, 1, 'requestMIDIAccess must reuse the initial USB scan instead of duplicating it');
sandbox.window.__devices([{id: 17,name:'SMK-37',outputPorts:2,inputPorts:0,state:'CONNECTED'}]);
assert.equal(access.inputs.size, 2, 'one Web MIDI input must be exposed for each device output port');
let received = null;
access.inputs.get('17:1').onmidimessage = event => { received = Array.from(event.data); };
sandbox.window.__midi(17, 1, [0x90, 60, 100]);
assert.deepEqual(received, [0x90, 60, 100], 'native event must reach the matching port listener');

const ordered = [];
access.inputs.get('17:1').onmidimessage = event => ordered.push(['port1', ...Array.from(event.data)]);
access.inputs.get('17:0').onmidimessage = event => ordered.push(['port0', ...Array.from(event.data)]);
sandbox.window.__midiBatch([
  {deviceId:17,portIndex:1,data:[0x90,61,100]},
  {deviceId:17,portIndex:1,data:[0x80,61,0]},
  {deviceId:17,portIndex:0,data:[0x90,48,90]}
]);
assert.deepEqual(ordered, [
  ['port1',0x90,61,100],
  ['port1',0x80,61,0],
  ['port0',0x90,48,90]
], 'batched MIDI must preserve event order and the originating port');
assert.equal(status.textContent, '', 'status is updated only by diagnostic callback');
sandbox.window.__midiDiagnostic({devices:1,opened:1,events:1,summary:'SMK-37 active'});
assert.match(status.textContent, /MIDI ativo/);
assert.match(status.title, /SMK-37 active/);

// Removing one physical output port must notify the app for that input only.
sandbox.window.__devices([{id:17,name:'SMK-37',outputPorts:1,inputPorts:0,state:'CONNECTED'}]);
assert.deepEqual(removedInputs, ['17:1'], 'only the disconnected MIDI input port must be reported');
assert.equal(access.inputs.size, 1, 'the still-connected port must remain available');

console.log('MIDI bridge tests passed: per-port delivery, disconnection cleanup and diagnostics.');

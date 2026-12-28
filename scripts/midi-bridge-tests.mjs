import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const bridge = readFileSync('bridge.js', 'utf8');
for (const token of ['keyOf', 'window.__devices', 'window.__midi =', 'onmidimessage', 'outputPorts']) {
  assert.ok(bridge.includes(token), 'bridge.js missing '+token);
}
const patch = readFileSync('scripts/patch-midi-bridge.py', 'utf8');
for (const token of ['DETECTED_NO_OUTPUT_PORT', 'OPEN_FAILED', 'NO_RECEIVER', 'sendMidiEvent', 'midiDiagnosticsJson', 'runningStatus']) {
  assert.ok(patch.includes(token), 'MIDI patch missing '+token);
}
console.log('MIDI bridge/static integration tests passed.');

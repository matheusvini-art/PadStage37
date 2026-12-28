import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

let now = 1000;
const window = {};
const context = {
  window,
  performance: { now: () => now },
  Date,
  Array,
  Number,
  String,
  Math
};
vm.runInNewContext(readFileSync('bridge.js', 'utf8'), context, { filename: 'bridge.js' });

const monitor = window.PadStageMidiMonitor;
assert.ok(monitor, 'O monitor raw MIDI deve ser criado pelo bridge.');
assert.equal(monitor.status().active, false, 'A captura deve começar desligada.');
monitor.record({ data: [0x90, 60, 100], target: { name: 'SMK-37 Pro USB' } });
assert.equal(monitor.status().count, 0, 'Nenhum evento pode ser registrado antes da ação explícita do usuário.');

monitor.start('Knobs K1–K8');
now += 12.5;
monitor.record({
  data: [0xB2, 74, 65],
  receivedTime: now,
  target: { id: '12:0', name: 'SMK-37 Pro USB', manufacturer: 'M-VAVE', version: 'V016' }
});
let capture = monitor.snapshot();
assert.equal(capture.target, 'M-VAVE SMK-37 Pro');
assert.equal(capture.eventCount, 1);
assert.equal(capture.events[0].captureLabel, 'Knobs K1–K8');
assert.equal(capture.events[0].kind, 'Control Change');
assert.equal(capture.events[0].channel, 3, 'O canal deve ser exibido em base 1.');
assert.deepEqual(Array.from(capture.events[0].bytes), [0xB2, 74, 65]);
assert.equal(capture.events[0].sourceName, 'SMK-37 Pro USB');
assert.equal(capture.events[0].manufacturer, 'M-VAVE');
assert.equal(capture.events[0].firmware, 'V016');

monitor.setLabel('Pedal');
now += 7;
monitor.record({ data: [0xB0, 64, 127], receivedTime: now, target: { name: 'SMK-37 Pro USB' } });
capture = monitor.snapshot();
assert.equal(capture.events[1].captureLabel, 'Pedal');
assert.equal(capture.events[1].kind, 'Control Change');

monitor.stop();
now += 5;
monitor.record({ data: [0x80, 60, 0], receivedTime: now, target: { name: 'SMK-37 Pro USB' } });
assert.equal(monitor.status().active, false);
assert.equal(monitor.status().count, 2, 'Depois de parar, nenhum novo evento pode entrar.');

monitor.start('Carga máxima');
for (let i = 0; i < monitor.maxEvents + 3; i++) {
  monitor.record({ data: [0xB0, i & 0x7f, (i >> 1) & 0x7f], receivedTime: now + i, target: { id: 'usb0', name: 'SMK-37 Pro USB' } });
}
capture = monitor.snapshot();
assert.equal(capture.eventCount, monitor.maxEvents, 'O buffer precisa ter limite fixo.');
assert.equal(capture.droppedEvents, 3, 'O descarte antigo precisa ser contabilizado.');
monitor.clear();
assert.equal(monitor.status().count, 0);
assert.equal(monitor.status().active, false);

console.log('SMK-37 raw MIDI monitor tests: OK');

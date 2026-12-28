import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const app = readFileSync('app.js', 'utf8');
const start = app.indexOf('const usbAudioOutputs=');
const end = app.indexOf(';', start);
assert.ok(start >= 0 && end > start, 'Filtro de saídas USB não encontrado.');
const isolated = app.slice(start, end + 1) + '\\nglobalThis.usbAudioOutputs = usbAudioOutputs;';
const sandbox = {};
vm.runInNewContext(isolated, sandbox, { timeout: 1000 });
const filter = devices => JSON.parse(JSON.stringify(sandbox.usbAudioOutputs(devices)));

assert.deepEqual(filter(null), []);
assert.deepEqual(filter([]), []);
assert.deepEqual(filter([
  {id: 2, name: 'Alto-falante', usb: false},
  {id: 7, name: 'SMK37 USB Audio', usb: true},
  {id: 8, name: 'Controlador MIDI', usb: false},
  {id: 9, name: 'USB sem ID', usb: true}
]), [{id: 7, name: 'SMK37 USB Audio', usb: true}]);
assert.ok(app.includes('Android.selectAudioOutput(Number(value))'), 'A seleção precisa chegar à ponte nativa.');
assert.ok(app.includes("Android.audioOutputs()"), 'A UI precisa consultar os dispositivos Android.');
console.log('Audio routing tests passed: somente dispositivos enumerados como USB Audio aparecem como P2; MIDI isolado nunca é promovido a áudio.');

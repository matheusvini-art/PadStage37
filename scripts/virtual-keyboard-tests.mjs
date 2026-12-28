import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ui = readFileSync('ui.js', 'utf8');
const start = ui.indexOf('function virtualKeyboardLayout(');
const end = ui.indexOf('\nconst virtualKeyLabel', start);
assert.ok(start >= 0 && end > start, 'virtualKeyboardLayout não foi encontrada.');
const isolated = ui.slice(start, end) + '\nglobalThis.virtualKeyboardLayout = virtualKeyboardLayout;';
const sandbox = {};
vm.runInNewContext(isolated, sandbox, { timeout: 1000 });
const layout = JSON.parse(JSON.stringify(sandbox.virtualKeyboardLayout()));
assert.equal(layout.length, 37, 'O teclado deve ter 37 notas.');
assert.equal(layout.filter(key => key.black).length, 15, 'O teclado deve ter 15 teclas pretas.');
assert.equal(layout.filter(key => !key.black).length, 22, 'O teclado deve ter 22 teclas brancas.');
assert.equal(layout[0].note, 48, 'A primeira tecla deve ser C3.');
assert.equal(layout.at(-1).note, 84, 'A última tecla deve ser C6.');
assert.deepEqual(layout.filter(key => key.black).map(key => key.note),
  [49,51,54,56,58,61,63,66,68,70,73,75,78,80,82],
  'A disposição das teclas pretas está incorreta.');
for (let i=1;i<layout.length;i++) assert.equal(layout[i].note,layout[i-1].note+1,'Há uma nota duplicada ou ausente.');
assert.ok(ui.includes('pointerdown')&&ui.includes('pointerup'),'Controles de toque do teclado ausentes.');
assert.ok(ui.includes('window.__padStageVirtualKey'),'Realce de notas MIDI no teclado virtual ausente.');
const css=readFileSync('ui.css','utf8');
assert.ok(css.includes('.white-key')&&css.includes('.black-key')&&css.includes('.virtual-keyboard-viewport'),'Estilos responsivos do teclado ausentes.');
assert.ok(css.includes('min-width:840px'),'O teclado de celular precisa manter teclas largas.');
assert.ok(ui.includes('viewport.scrollLeft='),'O teclado precisa acompanhar automaticamente a nota tocada no SMK-37.');
console.log('Virtual keyboard tests passed: 37 notes, 22 white keys, 15 black keys, correct C3–C6 layout and touch/MIDI feedback.');

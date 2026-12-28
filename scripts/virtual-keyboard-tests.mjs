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
const shifted = JSON.parse(JSON.stringify(sandbox.virtualKeyboardLayout(36,72)));
assert.equal(shifted.length,37,'A faixa do teclado deve continuar com 37 teclas ao acompanhar outro registro.');
assert.equal(shifted[0].note,36,'A faixa dinâmica deve incluir a nota baixa física.');
assert.equal(shifted.at(-1).note,72,'A faixa dinâmica deve preservar a extensão de 37 teclas.');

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
assert.ok(css.includes('width:100%!important;min-width:0!important'),'O teclado precisa ocupar a largura disponível sem largura mínima forçada.');
assert.ok(ui.includes('renderVirtualKeyboard')&&ui.includes('if(pressed&&(note<keyboardStart||note>keyboardEnd))'),'O teclado deve mudar a faixa de 37 teclas para seguir notas físicas fora do registro inicial.');
assert.ok(!ui.includes('viewport.scrollLeft='),'O teclado não pode depender de rolagem lateral manual.');
console.log('Virtual keyboard tests passed: 37 notes, 22 white keys, 15 black keys, correct C3–C6 layout and touch/MIDI feedback.');

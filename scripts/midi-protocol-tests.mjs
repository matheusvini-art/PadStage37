import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync('app.js', 'utf8');
assert.ok(!source.includes('when explicitly enabled.\\n  const i='), 'Comentário não pode engolir a declaração de roteamento MIDI.');
assert.ok(source.includes('midiNoteRouter.noteOn(event,S.pads,S.ch10!==false)') && source.includes('midiNoteRouter.noteOff(event)'), 'O roteamento deve emparelhar Note On/Off por canal e pitch.');
assert.ok(source.includes("held[routed.key]=keyNote(a,b/127)"), 'Vozes do teclado devem ser identificadas por canal e nota.');
assert.ok(source.includes('S.pads[index].channel=channel'), 'O MIDI Learn dos pads precisa persistir o canal aprendido.');
assert.ok(source.includes('if(learning&&Number.isInteger(target))') && source.includes('S.pads[index].note=a;S.pads[index].cc=null;S.pads[index].channel=channel'), 'O aprendizado do pad por nota deve persistir nota e canal.');
assert.ok(source.includes('S.pads[index].cc=a;S.pads[index].note=null;S.pads[index].channel=channel'), 'O aprendizado do pad por CC deve persistir CC e canal.');
assert.ok(source.includes('const padIndex=S.ch10!==false?S.pads.findIndex(p=>p.cc===a&&(p.channel??9)===channel):-1'), 'Pads aprendidos por CC devem ser disparados no canal correto.');
const knobs = readFileSync('knobs.js', 'utf8');
assert.ok(knobs.includes("$('learn').onclick=async()=>"), 'O botão principal deve iniciar o MIDI Learn dos K.');
assert.ok(knobs.includes("const next=knobs().findIndex(k=>k.cc==null)"), 'O aprendizado geral deve selecionar o próximo K sem CC.');
assert.ok(knobs.includes("Configure o knob para enviar MIDI CC") && knobs.includes("nenhum som será disparado") && knobs.includes('PadStageMidiLearn.observe'), 'Mensagens Note/Pitch/Aftertouch não podem gerar som durante MIDI Learn; a captura CC exige confirmação.');
assert.ok(knobs.includes("if(kwait!==null){") && knobs.includes("return;"), 'MIDI Learn precisa bloquear o evento antes de chegar ao sintetizador.');
const start = source.indexOf('function decodeMidiMessage(data)');
const end = source.indexOf('\nfunction midi(', start);
assert.ok(start >= 0 && end > start, 'decodeMidiMessage não foi encontrado ou não está isolado.');
const isolated = source.slice(start, end) + '\nglobalThis.decodeMidiMessage = decodeMidiMessage;';
const sandbox = {};
vm.runInNewContext(isolated, sandbox, { timeout: 1000 });
const decode = data => JSON.parse(JSON.stringify(sandbox.decodeMidiMessage(data)));

const cases = [
  [[0x90, 60, 100], {type:'noteOn', note:60, velocity:100, channel:0}],
  [[0x80, 60, 45], {type:'noteOff', note:60, velocity:45, channel:0}],
  [[0x90, 60, 0], {type:'noteOff', note:60, velocity:0, channel:0}],
  [[0xB2, 64, 127], {type:'controlChange', controller:64, value:127, channel:2}],
  [[0xC3, 12], {type:'programChange', program:12, channel:3}],
  [[0xD1, 91], {type:'channelPressure', pressure:91, channel:1}],
  [[0xA4, 67, 88], {type:'polyAftertouch', note:67, pressure:88, channel:4}],
  [[0xE0, 0, 0], {type:'pitchBend', value:-8192, channel:0}],
  [[0xE0, 0, 64], {type:'pitchBend', value:0, channel:0}],
  [[0xE0, 127, 127], {type:'pitchBend', value:8191, channel:0}],
  [[0xF8], null]
];
for (const [input, expected] of cases) assert.deepEqual(decode(input), expected, 'Falha ao decodificar MIDI: '+input.join(','));
console.log('MIDI protocol tests passed: Note On/Off, velocity zero, CC, Program Change, channel/poly aftertouch e pitch bend.');

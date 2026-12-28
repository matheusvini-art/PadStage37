import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import '../midi-learn-core.js';

const learn = globalThis.PadStageMidiLearn;
assert.equal(learn.shouldSuppressPerformanceEvent('controlChange','knob'), false);
assert.equal(learn.shouldSuppressPerformanceEvent('controlChange','fader'), false);
assert.equal(learn.shouldSuppressPerformanceEvent('pitchBend','knob'), true);
assert.equal(learn.shouldSuppressPerformanceEvent('channelPressure','fader'), true);
assert.equal(learn.shouldSuppressPerformanceEvent('noteOff','knob'), false);

const source = readFileSync('app.js', 'utf8');
assert.ok(!source.includes('when explicitly enabled.'+String.fromCharCode(10)+'  const i='), 'Comentário não pode engolir a declaração de roteamento MIDI.');
assert.ok(source.includes('midiNoteRouter.noteOn(event,S.pads,S.ch10!==false,sourceName,S.keyboardChannel??0)') && source.includes('midiNoteRouter.noteOff(event,sourceName)'), 'O roteamento deve emparelhar Note On/Off por canal e pitch.');
assert.ok(source.includes("held[routed.key]=releasePending") && source.includes("init().then(startPhysicalVoice)") && source.includes("releaseVoice=keyNote(a,b/127)"), 'Teclas físicas devem aguardar o AudioTrack, iniciar a voz e preservar o vínculo Note On/Off por canal e nota.');
assert.ok(source.includes("held[routed.key]?.(.08);delete held[routed.key]"), 'Note Off deve liberar a mesma voz física que foi iniciada.');
assert.ok(source.includes('PadStageMidiRouting.learnNote(S.pads,index,a,channel,sourceName)'), 'O app deve delegar MIDI Learn de nota ao helper testado.');
assert.ok(source.includes('PadStageMidiRouting.learnCC(S.pads,index,a,channel,sourceName)'), 'O app deve delegar MIDI Learn de CC ao helper testado.');
assert.ok(source.includes('PadStageMidiRouting.findPadCC(S.pads,event,sourceName)'), 'Pads aprendidos por CC devem ser disparados no canal correto.');
assert.ok(source.includes('window.PadStageMidiMonitor?.record(e)') && source.includes('n.forEach(i=>i.onmidimessage=e=>{') && source.includes('midi(e)'), 'Cada evento MIDI deve passar pela captura opcional e pela cadeia de roteamento atual, mesmo que os wrappers sejam instalados após a primeira conexão.');
const knobs = readFileSync('knobs.js', 'utf8');
assert.ok(knobs.includes('b.onclick=async()=>') && knobs.includes('Object.assign(knobs()[index],{cc:a,channel,source:sourceName,mode:learnedMode})'), 'Cada controle K deve iniciar e salvar seu próprio MIDI Learn.');
assert.ok(!knobs.includes("$('learn').onclick=async()=>"), 'K Learn não pode sobrescrever o botão principal de aprendizado dos pads.');
assert.ok(knobs.includes("Configure este encoder como CC no MIDI Suite") && knobs.includes("sem disparar som") && knobs.includes('PadStageMidiLearn.observe'), 'Mensagens Note/Pitch/Aftertouch não podem gerar som durante MIDI Learn; a captura CC exige confirmação.');
assert.ok(knobs.includes('mode:learnedMode')&&knobs.includes('source:sourceName')&&knobs.includes("k.mode==='relative'"), 'K Learn deve guardar origem e modo do encoder e aplicar passos relativos sem zerar volume.');
assert.ok(knobs.includes("if(kwait!==null){") && knobs.includes("return;"), 'MIDI Learn precisa bloquear o evento antes de chegar ao sintetizador.');
assert.ok(knobs.includes("'Principal · Fader 1':'f1'") && knobs.includes("'Camada 2 · Fader 2':'f2'") && knobs.includes("'Camada 3 · Fader 3':'f3'") && knobs.includes("'Camada 4 · Fader 4':'f4'") && knobs.includes("/^f[1-4]$/.test(f)"), 'Os knobs físicos devem controlar independentemente o volume de cada camada.');
const start = source.indexOf('function decodeMidiMessage(data)');
const end = source.indexOf(String.fromCharCode(10)+'function midi(', start);
assert.ok(start >= 0 && end > start, 'decodeMidiMessage não foi encontrado ou não está isolado.');
const isolated = source.slice(start, end) + String.fromCharCode(10)+'globalThis.decodeMidiMessage = decodeMidiMessage;';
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
const ui=readFileSync('ui.js','utf8');
const css=readFileSync('ui.css','utf8');
const pro=readFileSync('pro.js','utf8');
const final=readFileSync('final.js','utf8');
const extra=readFileSync('extra.js','utf8');
const nativeAudio=readFileSync('native-audio.js','utf8');
assert.ok(ui.includes('physical-key-status')&&ui.includes('window.__padStageMidiEvent='), 'A tela precisa mostrar a nota física e o canal MIDI.');
assert.ok(ui.includes('renderVirtualKeyboard')&&ui.includes('if(pressed&&(note<keyboardStart||note>keyboardEnd))'), 'O teclado virtual precisa acompanhar automaticamente notas físicas fora da faixa inicial.');
assert.ok(!ui.includes('viewport.scrollLeft='), 'O teclado não pode depender de rolagem lateral manual.');
assert.ok(ui.includes("setBpm((S.bpm||90)-1)")&&ui.includes("setBpm((S.bpm||90)+1)"), 'BPM precisa de ajuste imediato na tela principal.');
assert.ok(ui.includes("id:'keyboard-midi-channel'")&&ui.includes('S.keyboardChannel'), 'O canal MIDI do teclado deve ser configurável.');
assert.ok(css.includes('width:100%!important;min-width:0!important')&&css.includes('.virtual-keyboard-viewport{width:100%;overflow:hidden'), 'O teclado deve caber na tela sem rolagem horizontal.');
assert.ok(pro.includes('const loopLength=')&&pro.includes("$('bpm').onchange=e=>setBpm(e.target.value)"), 'BPM precisa usar o setter central ao ser digitado.');
assert.ok(source.includes('function setBpm(value)')&&source.includes('window.__padStageSetBpm=setBpm'), 'O BPM precisa ter uma fonte única de atualização.');
assert.ok(!pro.includes("$('bpm').addEventListener('input',syncBpm)"), 'O campo BPM não pode sobrescrever o número durante a digitação.');
assert.ok(!final.includes('const STEPS='), 'O assistente antigo de mapeamento arbitrário não pode voltar.');
assert.ok(extra.includes('Perfil SMK-37 Pro: teclas no canal MIDI 1 e pads no canal 10'), 'A ajuda deve explicar o perfil MIDI padrão e o requisito CC dos encoders.');
assert.ok(extra.includes('learningNow||mappedKnob||mappedMix||mappedPad'), 'CC64 não pode interceptar MIDI Learn nem controles explicitamente mapeados.');
assert.ok(source.includes('PadStageMidiLearn?.shouldSuppressPerformanceEvent?.(event.type,learnMode,sourceName,event.channel,eventTime)'), 'O bloqueio de expressão deve considerar origem, canal e janela pós-aprendizado.');
assert.ok(nativeAudio.includes("$('start').onclick=init"), 'O botão de áudio deve acionar a inicialização nativa atualizada.');
console.log('SMK-37 performance tests passed: MIDI channel routing, safe Learn, async physical key audio, virtual key tracking, large mobile keybed, BPM sync and loop length.');

import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const required = [
  'index.html', 'app.js', 'bridge.js', 'pro.js', 'plus.js',
  'faders.js', 'knobs.js', 'native-audio.js', 'final.js',
  'ui.js', 'extra.js', 'runtime.js', 'style.css', 'design.css',
  'ui.css', 'plus.css', 'manifest.json'
];
for (const file of required) {
  assert.ok(existsSync(file), `Arquivo obrigatório ausente no pacote compilado: ${file}`);
}

const html = readFileSync('index.html', 'utf8');
const scripts = [...html.matchAll(/<script\s+src="([^"]+)"/g)].map(m => m[1]);
const expectedOrder = [
  'bridge.js', 'app.js', 'pro.js', 'plus.js', 'faders.js',
  'knobs.js', 'native-audio.js', 'final.js', 'ui.js',
  'extra.js', 'runtime.js'
];
assert.deepEqual(scripts, expectedOrder, 'A ordem de inicialização dos scripts mudou; revisar dependências antes de compilar.');

const app = readFileSync('app.js', 'utf8');
const ui = readFileSync('ui.js', 'utf8');
const extra = readFileSync('extra.js', 'utf8');
const activity = readFileSync('app/src/main/java/com/padstage/app/MainActivity.java', 'utf8');
const enginePath = 'app/src/main/java/com/padstage/app/PadAudioEngine.java';
assert.ok(existsSync(enginePath), 'Motor Android de áudio ausente.');
const engine = readFileSync(enginePath, 'utf8');

assert.match(app, /bus\.fb\s*=\s*fb/, 'Feedback do delay não foi exposto ao mixer.');
assert.match(app, /bus\.out\s*=\s*comp/, 'Saída do mixer não foi exposta.');
assert.match(extra, /const btn=\(label,fn\)/, 'Helper de botões do painel extra ausente.');
assert.match(extra, /repertoire-card/, 'Classe do repertório ausente.');
assert.match(ui, /page-context/, 'Contexto de navegação não foi montado.');
assert.match(activity, /WebViewAssetLoader/, 'WebView não usa carregamento local seguro.');
assert.match(activity, /MidiManager/, 'Integração MIDI Android ausente.');
assert.match(engine, /AudioTrack/, 'Motor não usa AudioTrack.');
assert.match(engine, /renderLoop/, 'Loop de renderização do áudio ausente.');
assert.match(engine, /String diagnostics\(\)/, 'Diagnóstico nativo do áudio ausente.');
assert.match(engine, /getUnderrunCount\(\)/, 'Contador de underruns do AudioTrack ausente.');
assert.match(activity, /audioStats\(\)/, 'Ponte de métricas nativas ausente.');
assert.ok(app.includes('function decodeMidiMessage(data)'), 'Decoder de protocolo MIDI ausente.');
assert.ok(app.includes('Android.pitchBend(event.value/8192*2)'), 'Pitch bend não chega ao motor nativo.');
assert.ok(app.includes('Android.aftertouch(event.pressure/127)'), 'Channel aftertouch não chega ao motor nativo.');
assert.ok(app.includes('Android.polyAftertouch(event.note,event.pressure/127)'), 'Polyphonic aftertouch não chega ao motor nativo.');
assert.match(engine, /void polyAftertouch\(int midiNote, float value\)/, 'Motor nativo sem polyphonic aftertouch.');
assert.match(activity, /polyAftertouch\(int note, float pressure\)/, 'Ponte Android sem polyphonic aftertouch.');
assert.ok(ui.includes('function virtualKeyboardLayout('), 'Layout do teclado virtual ausente.');
assert.ok(ui.includes('pressVirtualKey(note'), 'Teclado virtual não dispara notas.');
assert.ok(ui.includes('window.__padStageVirtualKey'), 'Feedback visual de notas MIDI ausente.');
const pro = readFileSync('pro.js', 'utf8');
assert.ok(pro.includes('function isValidBackup(data)'), 'Validador de backup ausente.');
assert.ok(pro.includes('schemaVersion:BACKUP_SCHEMA_VERSION'), 'Exportação de backup sem versão de esquema.');
assert.match(gradle, /versionCode\\s+16/, 'VersionCode não foi atualizado para 16.');
assert.match(gradle, /versionName\\s+['"]16\\.0['"]/, 'VersionName não foi atualizado para 16.0.');



const gradle = readFileSync('app/build.gradle', 'utf8');
const target = Number(gradle.match(/targetSdk\s+(\d+)/)?.[1] ?? 0);
const compile = Number(gradle.match(/compileSdk\s+(\d+)/)?.[1] ?? 0);
assert.ok(target >= 34 && compile >= 34, 'SDK Android não configurado ou abaixo da base mínima auditada.');

console.log('Quality gates estáticos aprovados: pacote, ordem dos scripts, áudio, MIDI, interface e configuração Android.');
console.log('Atenção: estes testes não substituem testes de execução, latência ou homologação com SMK37 físico.');

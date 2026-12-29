import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const required = [
  'index.html', 'app.js', 'bridge.js', 'pro.js', 'plus.js',
  'faders.js', 'knobs.js', 'native-audio.js', 'final.js',
  'ui.js', 'extra.js', 'runtime.js', 'ram-loader-ui.js', 'style.css', 'design.css',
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
  'extra.js', 'runtime.js', 'ram-loader-ui.js'
];
assert.deepEqual(scripts, expectedOrder, 'A ordem de inicialização dos scripts mudou; revisar dependências antes de compilar.');


const ramLoaderUi = readFileSync('ram-loader-ui.js', 'utf8');
const ramProtocol = readFileSync('app/src/main/java/com/padstage/app/PadStageRamProtocol.java', 'utf8');
const ramLoader = readFileSync('app/src/main/java/com/padstage/app/PadStageRamLoader.java', 'utf8');
const activity = readFileSync('app/src/main/java/com/padstage/app/MainActivity.java', 'utf8');
assert.ok(html.includes('<script src="ram-loader-ui.js"></script>'), 'Interface do carregador RAM não foi conectada.');
assert.ok(html.includes('id="ram-load"'), 'Botão para carregar firmware RAM ausente.');
assert.ok(ramLoaderUi.includes('Android.requestRamLoad()'), 'Ponte JavaScript do carregador RAM ausente.');
assert.match(activity, /PadStageRamController/, 'Controlador Android do carregador RAM ausente.');
assert.match(activity, /jellybean37_ram\.bin/, 'Firmware visual não está sendo carregado dos assets.');
assert.match(ramProtocol, /WRITE_MEMORY\s*=\s*0xFB06/, 'Comando SCSI WRITE_MEMORY ausente.');
assert.match(ramProtocol, /JUMP_TO_MEMORY\s*=\s*0xFB08/, 'Comando SCSI JUMP_TO_MEMORY ausente.');
assert.ok(ramLoader.includes('USB_CLASS_MASS_STORAGE'), 'Transporte USB Mass Storage não foi implementado.');

const app = readFileSync('app.js', 'utf8');
const ui = readFileSync('ui.js', 'utf8');
const extra = readFileSync('extra.js', 'utf8');
const enginePath = 'app/src/main/java/com/padstage/app/PadAudioEngine.java';
assert.ok(existsSync(enginePath), 'Motor Android de áudio ausente.');
const engine = readFileSync(enginePath, 'utf8');
const nativeAudio = readFileSync('native-audio.js', 'utf8');
const faders = readFileSync('faders.js', 'utf8');
const runtime = readFileSync('runtime.js', 'utf8');

assert.match(app, /bus\.fb\s*=\s*fb/, 'Feedback do delay não foi exposto ao mixer.');
assert.match(app, /bus\.out\s*=\s*comp/, 'Saída do mixer não foi exposta.');
assert.match(extra, /const btn=\(label,fn\)/, 'Helper de botões do painel extra ausente.');
assert.match(extra, /repertoire-card/, 'Classe do repertório ausente.');
assert.match(ui, /page-context/, 'Contexto de navegação não foi montado.');
assert.match(activity, /WebViewAssetLoader/, 'WebView não usa carregamento local seguro.');
assert.match(activity, /MidiManager/, 'Integração MIDI Android ausente.');
assert.match(engine, /AudioTrack/, 'Motor não usa AudioTrack.');

const nativeOutputJavaPath = 'app/src/main/java/com/padstage/app/NativeAudioOutput.java';
const nativeOutputCppPath = 'app/src/main/cpp/native_audio_output.cpp';
const nativeCmakePath = 'app/src/main/cpp/CMakeLists.txt';
for (const file of [nativeOutputJavaPath, nativeOutputCppPath, nativeCmakePath]) {
  assert.ok(existsSync(file), `Arquivo do backend Oboe ausente: ${file}`);
}
const nativeOutputJava = readFileSync(nativeOutputJavaPath, 'utf8');
const nativeOutputCpp = readFileSync(nativeOutputCppPath, 'utf8');
const cmake = readFileSync(nativeCmakePath, 'utf8');
assert.ok(nativeOutputJava.includes('System.loadLibrary("padstage_audio")'), 'Biblioteca Oboe não é carregada com fallback.');
assert.ok(nativeOutputJava.includes('nativeWrite(float[] samples)'), 'Ponte Java/C++ de PCM ausente.');
assert.ok(cmake.includes('find_package(oboe REQUIRED CONFIG)'), 'Prefab/CMake não localiza Oboe.');
assert.ok(cmake.includes('oboe::oboe'), 'Alvo Oboe não está linkado.');
const callbackStart = nativeOutputCpp.indexOf('oboe::DataCallbackResult onAudioReady');
const callbackEnd = nativeOutputCpp.indexOf('void onErrorBeforeClose', callbackStart);
assert.ok(callbackStart >= 0 && callbackEnd > callbackStart, 'Callback de áudio Oboe ausente.');
const realtimeCallback = nativeOutputCpp.slice(callbackStart, callbackEnd);
assert.doesNotMatch(realtimeCallback, /std::mutex|lock_guard|GetFloatArrayElements|\bnew\s/, 'Callback Oboe não pode usar mutex, JNI de arrays ou alocação.');
assert.ok(nativeOutputCpp.includes('callbackUnderruns_'), 'Contador de underruns do callback ausente.');
assert.ok(nativeOutputCpp.includes('setSharingMode(sharing)'), 'Fallback Oboe Exclusive/Shared ausente.');
assert.ok(readFileSync('app/build.gradle', 'utf8').includes('com.google.oboe:oboe:1.11.2'), 'Dependência Oboe Prefab ausente.');
assert.ok(engine.includes('MIDI_QUEUE_CAPACITY = 256'), 'Fila MIDI pré-alocada de 256 eventos ausente.');
assert.ok(engine.includes('MIDI_CONTROL_CHANGE') && engine.includes('case 1: state.modulation') && activity.includes('audioEngine.midiControlChange(deviceId, channel, note, value)'), 'Mod wheel MIDI por canal não chega ao renderizador.');
assert.ok(engine.includes('instrumentSample(t, engine)'), 'O renderizador do oscilador deve receber o contexto do motor.');
assert.ok(engine.includes('private float instrumentSample(float t, PadAudioEngine engine)'), 'O oscilador precisa acessar a modulação da instância correta.');
assert.ok(engine.includes('findInstrumentSampleZone') && engine.includes('sampleLoopEnabled'), 'Zonas multisample/loops de sustentação ausentes.');
assert.ok(engine.includes('compressorEnvelope') && engine.includes('limiterGain'), 'Compressor/limitador do bus master ausente.');
assert.ok(engine.includes('chorusMix'), 'Chorus opcional do motor ausente.');
assert.ok(engine.includes('midiQueueP95Ms') && engine.includes('renderBlockP95Ms'), 'Métricas internas P95 de MIDI/render ausentes.');
assert.ok(engine.includes('backend') && engine.includes('AudioTrack'), 'Identificação de backend/fallback ausente.');
assert.ok(engine.includes('while (running && oboeActive && NativeAudioOutput.isRunning()'), 'Espera da fila Oboe deve detectar stream encerrada.');
assert.ok(engine.includes('A stream Oboe foi encerrada; alternando para AudioTrack.'), 'Fallback após erro de stream Oboe ausente.');
assert.ok(activity.includes('loadInstrumentSample'), 'Ponte para carregar zonas multisample licenciadas ausente.');

assert.match(engine, /renderLoop/, 'Loop de renderização do áudio ausente.');
assert.match(engine, /String diagnostics\(\)/, 'Diagnóstico nativo do áudio ausente.');
assert.match(engine, /int midiNoteOn\(int deviceId, int channel, int note, int velocity\)/, 'Note On MIDI não está ligado diretamente ao motor nativo.');
assert.match(engine, /midiNoteOff\(int deviceId, int channel, int note\)/, 'Note Off MIDI nativo ausente.');
assert.match(engine, /midiSustain\(int deviceId, int channel, boolean enabled\)/, 'Sustain MIDI nativo ausente.');
assert.match(engine, /void releaseMidiDevice\(int deviceId\)/, 'Liberação MIDI por dispositivo ausente.');
assert.match(activity, /dispatchMidiMessage\(info.getId\(\), status, d1, d2\)/, 'Eventos MIDI não passam pelo roteador nativo.');
assert.ok(activity.includes('setMidiLearnPending(boolean pending)'), 'MIDI Learn nativo não está conectado.');
assert.ok(activity.includes('nativeMidiNoteRoutes') && activity.includes('javascriptMidiNoteRoutes'), 'Rastreamento da rota Note On/Off ausente.');
assert.ok(activity.includes('consumeMidiRoute(') && activity.includes('clearMidiRouteCounts(id)'), 'Liberação de notas na rota correspondente/desconexão ausente.');
assert.ok(engine.includes('midiHeldVoices.clear();') && engine.includes('midiSustainedVoices.clear();'), 'Reinício do AudioTrack não limpa o estado de sustain/notas antigas.');
assert.ok(activity.includes('audioEngine.midiPitchBend(deviceId, channel, bend14 / 8192f)'), 'Pitch bend MIDI por canal não chega diretamente ao motor.');
assert.ok(activity.includes('audioEngine.midiChannelAftertouch(deviceId, channel, note / 127f)'), 'Channel aftertouch MIDI por canal não chega diretamente ao motor.');
assert.ok(activity.includes('audioEngine.midiPolyAftertouch(deviceId, channel, note, value / 127f)'), 'Polyphonic aftertouch MIDI por canal não chega diretamente ao motor.');
assert.ok(engine.includes('Math.sqrt(vel)'), 'Velocity não altera brilho/ataque.');
assert.ok(engine.includes('velocityCurve'), 'Curva de velocity configurável ausente.');
assert.ok(engine.includes('midiSustainChannels'), 'Gerenciamento de sustain por canal/dispositivo ausente.');
assert.ok(nativeAudio.includes('setMidiPerformanceConfig(JSON.stringify(config))'), 'Configuração de camadas/pads não chega ao motor nativo.');
assert.ok(app.includes('__nativeMidiPadHit'), 'Feedback visual para pads MIDI nativos ausente.');
assert.ok(faders.includes('__nativeMidiConfigSync'), 'Mudança de camada não sincroniza com o motor nativo.');
assert.ok(extra.includes('__nativeMidiConfigSync'), 'Curva/split não sincroniza com o motor nativo.');
assert.ok(runtime.includes('__nativeMidiConfigSync'), 'Redraw não sincroniza a configuração de performance.');
assert.ok(engine.includes('new AtomicInteger(1000000)'), 'IDs de voz MIDI devem ser positivos; zero é reservado para pads.');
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
const gradle = readFileSync('app/build.gradle', 'utf8');
assert.ok(pro.includes('function isValidBackup(data)'), 'Validador de backup ausente.');
assert.ok(pro.includes('schemaVersion:BACKUP_SCHEMA_VERSION'), 'Exportação de backup sem versão de esquema.');
assert.ok(gradle.includes('versionCode 19'), 'VersionCode não foi atualizado para 19.');
assert.ok(gradle.includes("versionName '19.0'"), 'VersionName não foi atualizado para 19.0.');


const target = Number(gradle.match(/targetSdk\s+(\d+)/)?.[1] ?? 0);
const compile = Number(gradle.match(/compileSdk\s+(\d+)/)?.[1] ?? 0);
assert.ok(target >= 36 && compile >= 36, 'O projeto precisa compilar e direcionar para API 36.');
const rootGradle = readFileSync('build.gradle', 'utf8');
assert.ok(rootGradle.includes("version '8.10.1'"), 'Android Gradle Plugin 8.10.1 ausente.');
assert.ok(activity.includes('WindowCompat.setDecorFitsSystemWindows'), 'Edge-to-edge não foi configurado.');
assert.ok(activity.includes('WindowInsetsCompat.Type.systemBars()'), 'Insets das barras do sistema não foram tratados.');
assert.ok(activity.includes('WindowInsetsCompat.Type.ime()'), 'Insets do teclado virtual não foram tratados.');
assert.ok(activity.includes('FrameLayout root'), 'WebView não está isolado em container para edge-to-edge.');
const manifest = readFileSync('app/src/main/AndroidManifest.xml', 'utf8');
assert.ok(manifest.includes('android:resizeableActivity="true"'), 'Atividade não está marcada como redimensionável.');
assert.ok(manifest.includes('android:allowBackup="false"'), 'Backup automático do Android deve permanecer desativado.');
assert.ok(manifest.includes('android:usesCleartextTraffic="false"'), 'Tráfego HTTP em claro deve permanecer desativado.');
assert.ok(!manifest.includes('android.permission.INTERNET'), 'Permissão INTERNET não esperada na versão offline.');
assert.ok(activity.includes('shouldOverrideUrlLoading'), 'Bloqueio de navegação externa ausente.');
assert.ok(activity.includes('settings.setAllowFileAccess(false)'), 'Acesso genérico a arquivos do WebView deve ficar desativado.');
assert.ok(activity.includes('WebSettings.MIXED_CONTENT_NEVER_ALLOW'), 'Conteúdo misto deve ficar bloqueado.');


console.log('Quality gates estáticos aprovados: pacote, ordem dos scripts, áudio, MIDI, interface e configuração Android.');
console.log('Atenção: estes testes não substituem testes de execução, latência ou homologação com SMK37 físico.');

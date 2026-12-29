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
const nativeEngine = readFileSync('app/src/main/cpp/padstage_audio_engine.cpp', 'utf8');
const nativeHeader = readFileSync('app/src/main/cpp/padstage_audio_engine.h', 'utf8');
const nativeBridge = readFileSync('app/src/main/java/com/padstage/app/NativeAudioOutput.java', 'utf8');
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
assert.ok(nativeOutputJava.includes('nativeRenderShort(short[] pcm)'), 'Fallback AudioTrack não chama o renderizador nativo.');
assert.ok(cmake.includes('find_package(oboe REQUIRED CONFIG)'), 'Prefab/CMake não localiza Oboe.');
assert.ok(cmake.includes('oboe::oboe'), 'Alvo Oboe não está linkado.');
const callbackStart = nativeOutputCpp.indexOf('oboe::DataCallbackResult onAudioReady');
const callbackEnd = nativeOutputCpp.indexOf('void onErrorBeforeClose', callbackStart);
assert.ok(callbackStart >= 0 && callbackEnd > callbackStart, 'Callback de áudio Oboe ausente.');
const realtimeCallback = nativeOutputCpp.slice(callbackStart, callbackEnd);
assert.doesNotMatch(realtimeCallback, /std::mutex|lock_guard|GetFloatArrayElements|\bnew\s/, 'Callback Oboe não pode usar mutex, JNI de arrays ou alocação.');
assert.ok(nativeOutputCpp.includes('engine->render(out,frames)') && nativeOutputCpp.includes('engine->renderMirror(out,frames)'), 'Saídas principal e secundária não usam o mesmo núcleo C++.');
assert.ok(nativeOutputCpp.includes('setSharingMode(sharing)'), 'Fallback Oboe Exclusive/Shared ausente.');
assert.ok(readFileSync('app/build.gradle', 'utf8').includes('com.google.oboe:oboe:1.11.2'), 'Dependência Oboe Prefab ausente.');
assert.ok(nativeEngine.includes('class EventQueue'), 'Fila MIDI nativa pré-alocada ausente.');
assert.ok(nativeEngine.includes('kMaxVoices = 96') || nativeHeader.includes('kMaxVoices = 96'), 'Pool fixo de 96 vozes ausente.');
assert.ok(nativeEngine.includes('void AudioEngine::render(float* out,int frames)'), 'Renderizador nativo C++ ausente.');
assert.ok(nativeEngine.includes('sfizz_render_block'), 'Sampler SFZ não é renderizado pelo núcleo C++.');
assert.ok(nativeEngine.includes('fluid_synth_write_float'), 'Sampler SF2/SF3 não é renderizado pelo núcleo C++.');
assert.ok(nativeEngine.includes('sfizz_load_file') && nativeEngine.includes('fluid_synth_sfload'), 'Loaders SFZ/SF2 ausentes.');
assert.ok(nativeEngine.includes('pendingSampler') && nativeEngine.includes('maybeSwapSampler'), 'Troca de instrumentos fora do callback não está isolada.');
assert.ok(nativeEngine.includes('compressorEnvelope') && nativeEngine.includes('limiterGain'), 'Compressor/limiter nativo ausente.');
assert.ok(nativeEngine.includes('chorusMix') && nativeEngine.includes('dcInputL'), 'Chorus e bloqueador DC nativos ausentes.');
assert.ok(nativeEngine.includes('recordBuffer') && nativeEngine.includes('recordFrame'), 'Gravação nativa pré-alocada ausente.');
assert.ok(nativeEngine.includes('midiP50Ms()') && nativeEngine.includes('midiP95Ms()') && nativeEngine.includes('midiP99Ms()'), 'Estatísticas MIDI P50/P95/P99 ausentes.');
assert.ok(nativeEngine.includes('renderP95Ms()') && nativeEngine.includes('mirrorDriftPpm()'), 'Métricas de render e deriva entre saídas ausentes.');
assert.ok(nativeEngine.includes('renderMirror') && nativeEngine.includes('kMirrorCapacity'), 'Buffer de áudio secundário ausente.');
assert.ok(nativeEngine.includes('std::atomic<float> correction'), 'Controle de deriva assíncrona da saída secundária ausente.');
assert.ok(nativeHeader.includes('enqueueMidiNoteOn') && nativeHeader.includes('enqueueMidiNoteOff'), 'API MIDI nativa ausente.');
assert.ok(nativeHeader.includes('enqueueMidiPitch') && nativeHeader.includes('enqueueMidiPolyPressure'), 'Controles expressivos MIDI nativos ausentes.');
assert.ok(nativeHeader.includes('loadSfz') && nativeHeader.includes('loadSf2'), 'API de loading SFZ/SF2 não exposta.');
assert.ok(cmake.includes('sfizz::shared') && cmake.includes('libfluidsynth'), 'Bibliotecas sampler nativas não estão linkadas.');
assert.ok(cmake.includes('4e70dc0bef53b41f2853ed46e26f5911114c92d0') && cmake.includes('60f610be7eac80b1c44b2b95d13ccacdddf2ed7f'), 'Dependências sampler sem pin de versão.');
assert.ok(nativeBridge.includes('nativeRenderShort(short[] pcm)') && nativeBridge.includes('nativeLoadSfz(String path)'), 'Bridge JNI do render e instrumentos ausente.');
assert.ok(engine.includes('NativeAudioOutput.renderShort(fallbackPcm)'), 'Fallback AudioTrack não usa o mesmo renderizador C++.');
assert.doesNotMatch(engine, /processMidiEvents|private float instrumentSample|private float nextSample/, 'Java ainda contém o caminho de síntese legado.');
assert.ok(activity.includes('audioEngine.midiPitchBend(deviceId, channel, bend14 / 8192f)'), 'Pitch bend MIDI por canal não chega ao núcleo nativo.');
assert.ok(activity.includes('audioEngine.midiChannelAftertouch(deviceId, channel, note / 127f)'), 'Channel aftertouch MIDI por canal não chega ao núcleo nativo.');
assert.ok(activity.includes('audioEngine.midiPolyAftertouch(deviceId, channel, note, value / 127f)'), 'Poly aftertouch MIDI por canal não chega ao núcleo nativo.');
assert.ok(activity.includes('nativeMidiNoteRoutes') && activity.includes('javascriptMidiNoteRoutes'), 'Roteamento Note On/Off não preserva a rota original.');
assert.ok(activity.includes('clearMidiRouteCounts(id)'), 'Desconexão MIDI não limpa notas presas.');
assert.ok(activity.includes('findSmkUsbAudio') && activity.includes('setMirrorDevice'), 'Saída secundária não é vinculada a um sink USB de SMK reconhecido.');
assert.ok(ui.includes('function virtualKeyboardLayout('), 'Layout do teclado virtual ausente.');
assert.ok(ui.includes('pressVirtualKey(note'), 'Teclado virtual não dispara notas.');
assert.ok(ui.includes('window.__padStageVirtualKey'), 'Feedback visual de notas MIDI ausente.');
const pro = readFileSync('pro.js', 'utf8');
const gradle = readFileSync('app/build.gradle', 'utf8');
assert.ok(pro.includes('function isValidBackup(data)'), 'Validador de backup ausente.');
assert.ok(pro.includes('schemaVersion:BACKUP_SCHEMA_VERSION'), 'Exportação de backup sem versão de esquema.');
assert.ok(gradle.includes('versionCode 20'), 'VersionCode não foi atualizado para 20.');
assert.ok(gradle.includes("versionName '20.0'"), 'VersionName não foi atualizado para 20.0.');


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

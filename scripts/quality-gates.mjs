import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const required = [
  'index.html', 'app.js', 'bridge.js', 'pro.js', 'plus.js',
  'faders.js', 'midi-learn-core.js', 'scripts/smk37-performance-tests.mjs', 'midi-routing-core.js', 'knobs.js', 'native-audio.js', 'final.js',
  'ui.js', 'extra.js', 'runtime.js', 'pdl-protocol.js', 'scripts/pdl-protocol-tests.mjs', 'style.css', 'design.css',
  'ui.css', 'plus.css', 'responsive.css', 'manifest.json'
];
for (const file of required) {
  assert.ok(existsSync(file), `Arquivo obrigatório ausente no pacote compilado: ${file}`);
}

const html = readFileSync('index.html', 'utf8');
assert.ok(html.includes('responsive.css'), 'Camada responsiva final não foi carregada.');
const scripts = [...html.matchAll(/<script\s+src="([^"]+)"/g)].map(m => m[1]);
const expectedOrder = [
  'bridge.js', 'midi-routing-core.js', 'app.js', 'pro.js', 'plus.js', 'faders.js',
  'midi-learn-core.js', 'knobs.js', 'native-audio.js', 'final.js', 'ui.js',
  'extra.js', 'runtime.js', 'pdl-protocol.js'
];
assert.deepEqual(scripts, expectedOrder, 'A ordem de inicialização dos scripts mudou; revisar dependências antes de compilar.');

const app = readFileSync('app.js', 'utf8');
const bridge = readFileSync('bridge.js', 'utf8');
const ui = readFileSync('ui.js', 'utf8');
const extra = readFileSync('extra.js', 'utf8');
const pdl = readFileSync('pdl-protocol.js', 'utf8');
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
assert.ok(engine.includes('AudioAttributes.USAGE_MEDIA'), 'AudioTrack deve usar a categoria de mídia.');
assert.ok(engine.includes('Build.VERSION.SDK_INT >= 26'), 'Modo low-latency precisa de fallback para Android 24/25.');
const nativeAudio = readFileSync('native-audio.js', 'utf8');
assert.ok(nativeAudio.includes('Android.selectOutput(id)'), 'Seletor de saída não chama o gerenciador nativo existente.');
assert.ok(nativeAudio.includes('Android.routedOutput()'), 'A interface não consulta a rota efetiva.');
assert.ok(nativeAudio.includes('Android ainda não confirmou a rota solicitada'), 'A interface não informa falha de confirmação da rota.');

assert.match(activity, /audioStats\(\)/, 'Ponte de métricas nativas ausente.');

assert.ok(app.includes('function decodeMidiMessage(data)'), 'Decoder de protocolo MIDI ausente.');
const midiRouting = readFileSync('midi-routing-core.js', 'utf8');
assert.ok(app.includes('PadStageMidiRouting.createRouter()') && app.includes('midiNoteRouter.noteOn(event,S.pads,S.ch10!==false,sourceName,S.keyboardChannel??0)') && app.includes('midiNoteRouter.noteOff(event,sourceName)'), 'Teclado e pads devem usar roteamento com propriedade por porta, canal e nota.');
assert.ok(midiRouting.includes("Number(channel)&15)+':'+(Number(note)&127") && midiRouting.includes('previous'), 'O roteador deve separar canais e sinalizar retrigger para evitar notas presas.');
assert.ok(midiRouting.includes('function sourceKey(source)') && midiRouting.includes('function findPadNote(pads,event,source)') && midiRouting.includes('function findPadCC(pads,event,source)') && app.includes('PadStageMidiRouting.findPadCC(S.pads,event,sourceName)'), 'Pads devem ser mapeados pela porta de origem, canal e nota/CC.');
assert.ok(midiRouting.includes('function learnNote(pads,index,note,channel,source)') && midiRouting.includes('function learnCC(pads,index,controller,channel,source)') && app.includes('PadStageMidiRouting.learnNote(S.pads,index,a,channel,sourceName)') && app.includes('PadStageMidiRouting.learnCC(S.pads,index,a,channel,sourceName)'), 'MIDI Learn de pads deve guardar nota/CC, canal e porta pelo roteador.');
assert.ok(app.includes('PadStageMidiRouting.findPadCC(S.pads,event,sourceName)'), 'Pads aprendidos por CC devem ser roteados pela porta e pelo canal corretos.');
assert.ok(app.includes("if(!ac||!S.pads[i]||!bus.drums)return"), 'Disparo de pad deve validar o mixer de bateria antes de tocar.');
const knobs = readFileSync('knobs.js', 'utf8');
assert.ok(knobs.includes('if(kwait!==null){') && (knobs.toLowerCase().includes('sem disparar som') || knobs.toLowerCase().includes('nenhum som será disparado')), 'MIDI Learn K1-K8 deve bloquear eventos musicais enquanto espera CC.');
assert.ok(app.includes("learning?'Cancelar aprendizado dos pads':'Aprender pads'") && app.includes('PadStageMidiRouting.learnNote(S.pads,index,a,channel,sourceName)'), 'O botão principal deve aprender pads físicos pela porta de entrada.');
assert.ok(!knobs.includes("$('learn').onclick=async()=>") && knobs.includes('b.onclick=async()=>') && knobs.includes("Object.assign(knobs()[index],{cc:a,channel,source:sourceName,mode:learnedMode})"), 'K1-K8 devem usar botões próprios sem sobrescrever o MIDI Learn dos pads.');
assert.ok(knobs.includes('Pitch Bend') && knobs.includes('Configure este encoder como CC no MIDI Suite') && knobs.includes('PadStageMidiLearn.observe') && knobs.toLowerCase().includes('nenhum som será disparado'), 'Sinais não-CC devem ser identificados e bloqueados sem tocar áudio; CC deve exigir confirmação de movimento.');
assert.ok(knobs.includes("k.channel??0)===(s&15)") && knobs.includes("Object.assign(knobs()[index],{cc:a,channel,source:sourceName,mode:learnedMode})"), 'Os controles K devem armazenar e respeitar o canal MIDI aprendido.');
assert.ok(knobs.includes('return;') && knobs.includes('midi2(e);'), 'O modo MIDI Learn precisa encerrar o roteamento antes do sintetizador.');
const faders = readFileSync('faders.js', 'utf8');
assert.ok(faders.includes("if(typeof kwait!=='undefined')kwait=null;if(typeof kwaitCandidate!=='undefined')kwaitCandidate=null;") && faders.includes("learning=false;target=null;") && faders.includes("Android.pitchBend(0);Android.aftertouch(0)"), 'Aprender fader deve cancelar a captura pendente de K e neutralizar controles de expressão.');
assert.ok(faders.includes('PadStageMidiLearn.observe') && faders.includes("S.cc[channel+':'+a]=destination") && faders.includes('waitingCandidate=null') && faders.includes('return;'), 'Fader Learn deve confirmar movimento CC, salvar canal e bloquear o evento capturado.');
assert.ok(knobs.includes("(!k.source||k.source===sourceName)") && knobs.includes('if(waiting){midi2(e);return;}') && knobs.includes("k.mode==='relative'"), 'K Learn deve isolar CC por canal e não reagir enquanto um fader está aprendendo.');
assert.ok(knobs.includes("'Principal · Fader 1':'f1'") && knobs.includes("'Camada 2 · Fader 2':'f2'") && knobs.includes("/^f[1-4]$/.test(f)"), 'K1-K8 devem poder controlar diretamente os quatro volumes de camada.');
assert.ok(ui.includes('padVisualPrefs') && ui.includes('deviceMiniDisplay'), 'Preferências visuais e visor de palco no app ausentes.');
assert.ok(pdl.includes('PDL1') && pdl.includes('crc32') && pdl.includes('FRAME_CHUNK'), 'Codec PDL v1 precisa validar frames e transportar framebuffer em blocos.');
assert.ok(pdl.includes('Placa externa não conectada') && pdl.includes('não transmite dados pela USB'), 'O laboratório PDL deve declarar que é local e não transmite ao SMK.');
assert.ok(!pdl.includes('MidiInputPort') && !pdl.includes('sendLcdAnimation'), 'O codec PDL não pode usar transporte MIDI para controlar o SMK.');
assert.ok(app.includes('function setBpm(value)') && app.includes('window.__padStageSetBpm=setBpm'), 'BPM precisa ter uma fonte única de atualização.');
assert.ok(app.includes('window.PadStageMidiMonitor?.record(e)') && app.includes('n.forEach(i=>i.onmidimessage=e=>{') && app.includes('midi(e)'), 'Callback deve registrar a captura opcional e encaminhar cada evento ao roteador MIDI atual.');
assert.ok(bridge.includes('MAX_EVENTS = 4096') && bridge.includes('function record(event)') && ui.includes('Monitor MIDI do SMK-37 Pro') && ui.includes('exportMidiCapture'), 'Monitor MIDI bruto deve ser opt-in, limitado e exportável.');
assert.ok(app.includes('S.keyboardChannel??0') && ui.includes("id:'keyboard-midi-channel'"), 'Canal MIDI do teclado deve ser configurável e ter prioridade no roteamento.');
assert.ok(knobs.includes('mode:learnedMode') && knobs.includes('source:sourceName') && knobs.includes("k.mode==='relative'"), 'MIDI Learn K precisa preservar origem e modo relativo/absoluto.');
assert.ok(extra.includes('learningNow||mappedKnob||mappedMix||mappedPad'), 'Sustain CC64 não pode interceptar K Learn, Fader Learn nem mapeamentos explícitos.');
assert.ok(ui.includes('renderVirtualKeyboard') && ui.includes('keyboardEnd') && !ui.includes('viewport.scrollLeft='), 'Teclado virtual deve acompanhar a faixa de notas físicas sem rolagem lateral.');
const midiLearn = readFileSync('midi-learn-core.js', 'utf8');
assert.ok(midiLearn.includes('armShield') && midiLearn.includes('previous.source!==origin'), 'Captura MIDI Learn deve isolar a origem e bloquear eventos residuais após o vínculo.');

assert.ok(ui.includes('window.__padStageReleaseVirtualKeys=') && app.includes('window.__padStageReleaseVirtualKeys?.()') && app.includes('Android.stopAll()'), 'Parar tudo deve liberar teclado virtual, teclado MIDI e vozes/pads do motor nativo.');
assert.ok(faders.includes('window.__nativeMixSync?.()'), 'Alterações de sets precisam sincronizar os volumes das camadas com o motor nativo.');
const uiCss = readFileSync('ui.css', 'utf8');
assert.ok(uiCss.includes('@keyframes padAuroraSweep') && uiCss.includes('@keyframes padEntrance') && uiCss.includes('prefers-reduced-motion'), 'Animações de pads devem ser CSS-only e respeitar redução de movimento.');
const audioPatch = readFileSync('scripts/patch-native-audio.py', 'utf8');
assert.ok(audioPatch.includes('MAX_KEY_VOICES = 64') && audioPatch.includes('MAX_PAD_VOICES = 32') && audioPatch.includes('current.isPad == v.isPad'), 'O mixer não pode roubar vozes do teclado para tocar pads nem o contrário.');
assert.ok(audioPatch.includes('float inputPeak = Math.max(Math.abs(preL), Math.abs(preR));'), 'Limitador de pico transparente ausente no motor nativo.');
assert.ok(audioPatch.includes('limiterGain'), 'Estado do limitador de áudio ausente.');
assert.ok(audioPatch.includes('if (targetGain < limiterGain) limiterGain = targetGain;'), 'Limitador precisa reagir imediatamente aos picos para evitar clipping transitório.');
assert.ok(audioPatch.includes('inputPeak > .84f'), 'Headroom de segurança do limitador não foi configurado.');
const audioReliabilityPatch = readFileSync('scripts/patch-audio-midi-reliability.py', 'utf8');
const limiter = readFileSync('app/src/main/java/com/padstage/app/StereoBlockLimiter.java', 'utf8');
const audioMetricsUi = readFileSync('final.js', 'utf8');
assert.ok(limiter.includes('inputPeak()') && limiter.includes('gainReductionDb()') && limiter.includes('attenuatedSamples()') && limiter.includes('clippedSamples()'), 'O limitador precisa expor métricas reais de pico, redução e clipping.');
assert.ok(audioReliabilityPatch.includes('mixInputPeak = blockMixInputPeak') && audioReliabilityPatch.includes('preLimiterPeak = limiter.inputPeak()') && audioReliabilityPatch.includes('renderDeadlineMisses++'), 'O patch nativo deve instrumentar o sinal em estágios e os prazos de renderização.');
assert.ok(engine.includes('activeKeyVoices') && engine.includes('activePadVoices') && engine.includes('renderDeadlineMisses'), 'O diagnóstico deve separar vozes de teclado/pads e blocos fora do orçamento.');
assert.ok(audioMetricsUi.includes('pico pré-limit') && audioMetricsUi.includes('prazo excedido') && audioMetricsUi.includes('teclas') && audioMetricsUi.includes('pads'), 'O painel de áudio deve mostrar as novas métricas e os limites de cada família de vozes.');
const audioSupport = readFileSync('app/src/main/java/com/padstage/app/AudioEngineSupport.java', 'utf8');
assert.ok(engine.includes('BoundedCommandQueue(2048)') && engine.includes('MAX_COMMANDS_PER_BLOCK') && engine.includes('consumeEmergencyRelease()'), 'Motor precisa limitar a fila e o trabalho por bloco, com liberação de segurança.');
assert.ok(engine.includes('enqueueSafetyCommand(() -> {') && engine.includes('commands.clear()'), 'Note Off e Stop All precisam de recuperação de overflow.');
assert.ok(engine.includes('recorder.append(pcm)') && !engine.includes('synchronized (recordLock)') && audioSupport.includes('volatile int publishedFrames'), 'Gravação não pode bloquear o thread de áudio nem clonar blocos continuamente.');
assert.ok(engine.includes('v.panLeft') && engine.includes('final int delaySamples') && engine.includes('if (++reverbIndex1'), 'Cálculos constantes devem sair do loop por amostra.');
assert.ok(engine.includes('Fatal audio render failure') && engine.includes('finally'), 'Falhas fatais do renderer devem atualizar o estado e notificar o host.');
assert.ok(audioSupport.includes('class BoundedCommandQueue') && audioSupport.includes('class RecordingBuffer'), 'Primitivos de estabilidade do motor ausentes.');
assert.ok(activity.includes('audioRecoveryAttempts >= 1') && activity.includes('ui.post(this::scheduleAudioRecovery)'), 'Saída de áudio precisa de uma tentativa limitada de recuperação.');
assert.ok(engine.includes('pendingAudioCommands') && engine.includes('droppedAudioCommands') && engine.includes('commandOverflowPanics'), 'Diagnóstico deve expor pressão e overflow da fila de áudio.');
assert.ok(limiter.includes('0.060 * 48000.0') && limiter.includes('gain += (targetGain - gain) * RELEASE_COEFFICIENT'), 'Limitador precisa suavizar a liberação sem atrasar o ataque.');



assert.ok(app.includes('Android.pitchBend(event.value/8192*2)'), 'Pitch bend não chega ao motor nativo.');
assert.ok(app.includes('Android.aftertouch(event.pressure/127)'), 'Channel aftertouch não chega ao motor nativo.');
assert.ok(app.includes('Android.polyAftertouch(event.note,event.pressure/127)'), 'Polyphonic aftertouch não chega ao motor nativo.');
assert.match(engine, /void polyAftertouch\(int midiNote, float value\)/, 'Motor nativo sem polyphonic aftertouch.');
assert.match(activity, /polyAftertouch\(int note, float pressure\)/, 'Ponte Android sem polyphonic aftertouch.');
assert.ok(ui.includes('function virtualKeyboardLayout('), 'Layout do teclado virtual ausente.');
assert.ok(ui.includes('pressVirtualKey(note'), 'Teclado virtual não dispara notas.');
assert.ok(ui.includes('window.__padStageVirtualKey'), 'Feedback visual de notas MIDI ausente.');
assert.ok(ui.includes('Sessão PadStage e preferências de animação') && ui.includes('setLcdAnimationPreference'), 'A interface deve permitir guardar a preferência visual sem prometer controlo físico da LCD.');
assert.ok(ui.includes("padstage37.lcdAnimation") && ui.includes("window.__padStageLcdDevices=") && ui.includes("window.__padStageSessionState="), 'A preferência visual e a sessão USB devem persistir/reagir à reconexão.');
assert.ok(ui.includes("compact.includes('SMK37')") && ui.includes('!isElite') && ui.includes('stock-v016-safe') && ui.includes('nenhum comando é enviado'), 'O estado PadStage deve reconhecer o modelo Pro e declarar a LCD stock-safe.');
assert.ok(!ui.includes('Android.sendLcdAnimation') && !ui.includes('window.__padStageLcdAck') && !ui.includes('lcdAckTimer'), 'A UI não pode transmitir nem aguardar respostas de comandos LCD não comprovados.');
assert.ok(bridge.includes('window.__padStageLcdDevices?.(current)'), 'A ponte deve notificar a interface quando o SMK-37 conectar/desconectar.');

const pro = readFileSync('pro.js', 'utf8');
const gradle = readFileSync('app/build.gradle', 'utf8');
assert.ok(pro.includes('function isValidBackup(data)'), 'Validador de backup ausente.');
assert.ok(pro.includes('schemaVersion:BACKUP_SCHEMA_VERSION'), 'Exportação de backup sem versão de esquema.');
assert.ok(gradle.includes('versionCode 21'), 'VersionCode não foi atualizado para 21.');
assert.ok(gradle.includes("versionName '21.0'"), 'VersionName não foi atualizado para 21.0.');


const target = Number(gradle.match(/targetSdk\s+(\d+)/)?.[1] ?? 0);
const compile = Number(gradle.match(/compileSdk\s+(\d+)/)?.[1] ?? 0);
assert.ok(target >= 36 && compile >= 36, 'O projeto precisa compilar e direcionar para API 36.');
const rootGradle = readFileSync('build.gradle', 'utf8');
assert.ok(rootGradle.includes("version '8.10.1'"), 'Android Gradle Plugin 8.10.1 ausente.');
assert.ok(activity.includes('WindowCompat.setDecorFitsSystemWindows'), 'Edge-to-edge não foi configurado.');
assert.ok(activity.includes('WindowInsetsCompat.Type.systemBars()'), 'Insets das barras do sistema não foram tratados.');
assert.ok(activity.includes('WindowInsetsCompat.Type.ime()'), 'Insets do teclado virtual não foram tratados.');
assert.ok(activity.includes('registerAudioDeviceCallback') && activity.includes('AudioDeviceCallback'), 'Monitoramento de hot-plug de áudio ausente.');
assert.ok(activity.includes('audioEngine.setPreferredDevice') && engine.includes('getRoutedDevice'), 'Seleção e confirmação da rota efetiva do AudioTrack ausentes.');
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

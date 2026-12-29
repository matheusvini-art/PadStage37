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
assert.match(activity, /setOrientation\(String mode\)/, 'Ponte Android para preferência de orientação ausente.');
assert.ok(activity.includes('SCREEN_ORIENTATION_SENSOR_PORTRAIT'), 'Bloqueio vertical não foi implementado.');
assert.ok(activity.includes('SCREEN_ORIENTATION_SENSOR_LANDSCAPE'), 'Bloqueio horizontal não foi implementado.');
assert.ok(ui.includes('orientation-settings-card'), 'Preferência de orientação não aparece em Ajustes.');
assert.ok(ui.includes('padstage-ui-preferences'), 'Preferência de orientação não é persistida localmente.');
assert.ok(ui.includes('play-tools-group'), 'Atalhos de performance não estão agrupados por função.');
const css = readFileSync('ui.css', 'utf8');
const responsive = readFileSync('styles/responsive.css', 'utf8');
assert.ok(responsive.includes('nav button svg'), 'Geometria reservada dos ícones de navegação ausente.');
assert.ok(responsive.includes('max-height: 600px'), 'Perfil de navegação para paisagem curta ausente.');
assert.ok(ui.includes('function virtualKeyboardLayout('), 'Layout do teclado virtual ausente.');
assert.ok(ui.includes('pressVirtualKey(note'), 'Teclado virtual não dispara notas.');
assert.ok(ui.includes('window.__padStageVirtualKey'), 'Feedback visual de notas MIDI ausente.');
const pro = readFileSync('pro.js', 'utf8');
const gradle = readFileSync('app/build.gradle', 'utf8');
assert.ok(pro.includes('function isValidBackup(data)'), 'Validador de backup ausente.');
assert.ok(pro.includes('schemaVersion:BACKUP_SCHEMA_VERSION'), 'Exportação de backup sem versão de esquema.');
assert.ok(gradle.includes('versionCode 16'), 'VersionCode não foi atualizado para 16.');
assert.ok(gradle.includes("versionName '16.0'"), 'VersionName não foi atualizado para 16.0.');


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



// Commercial UX regression gates: every original workflow stays present and reachable.
const essentialControls = [
  'bank','learn','edit','drums','keys','mix','bpm','metro','set','save',
  'panic','kit','stage','recb','play','clear','prev','next','del','exp','imp','help'
];
for (const id of essentialControls) {
  assert.ok(html.includes(`id="${id}"`), `Controle funcional removido do HTML: #${id}`);
}
for (const page of ['Tocar','Pads','Mixer','Músicas','Ajustes']) {
  assert.ok(ui.includes(page+':['), `Página ausente na navegação: ${page}`);
}
assert.ok(ui.includes('Tocar:[play]'), 'A tela Tocar precisa manter o painel de performance completo.');
assert.ok(ui.includes('Pads:[play,secs[1],box]'), 'A tela Pads precisa manter pads contínuos e entrada MIDI.');
for (const selector of [
  'body[data-page="Pads"] #performance-console .track-bar',
  'body[data-page="Pads"] #performance-console .virtual-keyboard-section',
  'body[data-page="Pads"] #performance-console .knob-bank',
  'body[data-page="Pads"] #performance-console .fader-bank',
  'body[data-page="Pads"] #performance-console .play-tools'
]) {
  assert.ok(responsive.includes(selector), `Composição focada de Pads ausente: ${selector}`);
}
assert.ok(responsive.includes('.pad-management-toolbar button'), 'Ações do banco de pads sem regra de quebra responsiva.');

assert.ok(css.includes('--ps-accent: #f2b451'), 'Identidade grafite/âmbar do produto foi alterada.');
assert.ok(css.includes('knob-bank:before'), 'Hierarquia dos controles K1–K8 ausente.');
assert.ok(css.includes('body[data-page="Mixer"] #mix label input[type="range"]'), 'Faders do mixer sem orientação vertical.');
assert.ok(responsive.includes('.repertoire-list > p button:not(:first-child)') && responsive.includes('display: inline-flex !important'), 'Ações do repertório devem continuar visíveis em telas estreitas.');
assert.ok(css.includes('.repertoire-card .repertoire-search') && css.includes('.sound-settings-card'), 'Cartões de repertório e configurações sem identidade visual.');


const sw = readFileSync('sw.js','utf8');
assert.ok(sw.includes("const C='padstage-v10'"), 'Cache offline não foi versionado para a nova composição.');
assert.ok(sw.includes("'manifest.json'"), 'Manifesto PWA não está incluído no cache offline.');
assert.ok(sw.includes("request.method!=='GET'"), 'Service worker precisa ignorar requisições que não sejam GET.');
assert.ok(sw.includes("key.startsWith('padstage-')"), 'Limpeza de cache precisa preservar caches de outras aplicações.');
for (const asset of ['ui.css','styles/responsive.css','manifest.json','icon.svg','sw.js']) {
  assert.ok(existsSync(asset), `Asset comercial ausente no pacote compilado: ${asset}`);
}



/* v18 visual-design regression gates. These assert styling assets only. */
assert.ok(css.includes('--ps-motion-surface'), 'Tokens de microinteração visual ausentes.');
assert.ok(css.includes('@keyframes ps-pad-strike'), 'Feedback visual de acionamento dos pads ausente.');
assert.ok(css.includes('@media (prefers-contrast: more)'), 'Ajuste visual para alto contraste ausente.');
assert.ok(css.includes('.brand-name::before') && css.includes('background: url("icon.svg")'), 'Identidade visual do cabeçalho ausente.');
assert.ok(responsive.includes('@media (min-width: 1180px) and (pointer: fine)'), 'Perfil visual Estúdio ausente.');
assert.ok(responsive.includes('@media (max-width: 599px)'), 'Perfil visual Compacto ausente.');
assert.ok(responsive.includes('body.stage #performance-console .drum-pad-card'), 'Perfil visual Palco ausente.');
const brandIcon = readFileSync('icon.svg', 'utf8');
const androidIcon = readFileSync('app/src/main/res/drawable/icon.xml', 'utf8');
const appManifest = JSON.parse(readFileSync('manifest.json', 'utf8'));
assert.ok(brandIcon.includes('aria-label="PadStage 37"') && brandIcon.includes('#ffd58a'), 'Ícone vetorial PWA fora da identidade PadStage.');
assert.ok(androidIcon.includes('#FFD58A') && androidIcon.includes('#090D12'), 'Ícone Android fora da identidade PadStage.');
assert.equal(appManifest.theme_color, '#090d12', 'Cor de marca do manifesto incompatível com o tema.');


/* Audit layout regression gates: avoid the clipping and stacking defects found in rendered previews. */
assert.ok(responsive.includes('box-sizing: border-box'), 'Dimensionamento global precisa usar border-box.');
assert.ok(responsive.includes('html,\nbody') && responsive.includes('margin: 0'), 'Margem padrão do navegador precisa ser removida.');
assert.ok(responsive.includes('body[data-page="Tocar"] #performance-console .performance-deck'), 'A composição responsiva da tela Tocar precisa ser explícita.');
assert.ok(responsive.includes('grid-template-columns: minmax(0, 1fr)'), 'Painéis de performance precisam poder empilhar sem largura mínima artificial.');
assert.ok(css.includes('position: fixed') && css.includes('@keyframes ps-splash-exit'), 'A tela de abertura precisa ser uma sobreposição temporária.');
assert.ok(css.includes('--ui-amber: var(--a, #f2b451)') && css.includes('--ps-accent: var(--a, #f2b451)'), 'A cor escolhida deve chegar aos tokens visuais principais.');
assert.ok(!css.includes('body[data-page=Tocar] #performance-console .performance-deck{grid-template-columns:minmax(230px,.7fr) minmax(0,1.65fr)}'), 'Não reintroduzir a regra de duas colunas fixa que comprimia os celulares.');


/* V20 hierarchy-first UX gates. These guard DOM grouping and visual spacing only. */
assert.ok(ui.includes('PadStage 37 — hierarchy-first workspace'), 'Reorganização visual principal ausente.');
for (const marker of [
  'connection-panel','connection-midi','connection-audio','connection-actions',
  'mixer-workspace','mixer-channels-panel','mixer-actions-panel','mixer-output-panel',
  'session-workspace','stage-workspace','settings-workspace','pad-management-toolbar'
]) {
  assert.ok(ui.includes(marker), `Agrupamento visual essencial ausente: ${marker}`);
}
for (const marker of [
  '.connection-panel','.connection-card','.task-panel','.mixer-workspace',
  '.session-workspace','.stage-workspace','.settings-workspace',
  '.pad-management-toolbar','--ui-space-6'
]) {
  assert.ok(responsive.includes(marker), `Sistema visual ou espaçamento ausente: ${marker}`);
}
assert.ok(ui.includes("setMix = (key, value) => { setMixBaseForReadout(key, value); updateMixerReadouts(); }"), 'Leituras de volume do mixer sem atualização visual.');


/* V20: field clarity and preservation of original control handlers. */
assert.ok(ui.includes('normalizeFieldLabel'), 'Campos precisam de rótulos visíveis e separados dos controles.');
const fieldLabelHelperIndex = ui.indexOf('const normalizeFieldLabel = label => {');
const firstFieldLabelCallIndex = ui.indexOf('normalizeFieldLabel(bpmLabel)');
assert.ok(
  fieldLabelHelperIndex >= 0 && firstFieldLabelCallIndex > fieldLabelHelperIndex,
  'O helper de rótulos deve ser inicializado antes de qualquer chamada para evitar falha por temporal dead zone.'
);
assert.ok(ui.includes('connection-midi') && ui.includes('connection-audio'), 'Entradas MIDI e saídas de áudio precisam de áreas próprias.');
assert.ok(!ui.includes("$('lock').onclick ="), 'O redesign não deve sobrescrever a ação original de bloqueio.');
assert.ok(responsive.includes('min-width: 360px') && responsive.includes('min-width: 600px') && responsive.includes('min-width: 840px'), 'Os perfis de largura precisam cobrir telefone, tablet e desktop.');
assert.ok(responsive.includes('max-aspect-ratio') && responsive.includes('orientation: landscape'), 'Os perfis por proporção e orientação estão incompletos.');
assert.match(
  responsive,
  /@media \(max-width: 599px\)[\s\S]*?\.connection-actions\s*\{[^}]*grid-column:\s*1\s*\/\s*-1;[^}]*flex-direction:\s*row;/,
  'No celular, as ações de conexão devem ocupar toda a largura e ficar alinhadas lado a lado.'
);


/* Signal-path separation: the MIDI input status must never absorb audio state. */
assert.ok(ui.includes("$('status').textContent=midiStatusMessage;"), 'O estado da entrada MIDI precisa exibir apenas a mensagem MIDI armazenada.');
assert.ok(ui.includes("audioChip.dataset.state='error'"), 'Falhas de áudio devem aparecer no indicador de saída.');
assert.ok(ui.includes("audioChip.setAttribute('aria-label',audioChip.title)"), 'O estado/rota de áudio precisa ser acessível.');
assert.ok(!ui.includes("message+' · '+audio"), 'Não misturar mensagens de entrada MIDI com estado da saída de áudio.');
assert.ok(responsive.includes('#drums.grid') && responsive.includes('#keys.grid'), 'Pads de disparo e pads contínuos precisam de grades móveis próprias.');
assert.ok(responsive.includes('.session-workspace') && responsive.includes('.settings-workspace'), 'Músicas e Ajustes precisam se reorganizar em telas estreitas.');


assert.ok(app.includes("Nenhum controlador MIDI conectado"), 'A ausência de teclado deve ser informada como estado MIDI, não de áudio.');
assert.ok(app.includes("MIDI indisponível neste navegador"), 'Falha de acesso MIDI deve permanecer na área de entrada.');
assert.ok(!app.includes("áudio ok, sem teclado") && !app.includes("áudio ok, MIDI indisponível"), 'Mensagens de áudio não devem aparecer no cartão MIDI.');
assert.ok(ui.includes("midiStatusMessage"), 'A mensagem de entrada MIDI precisa ser preservada quando houver falha de áudio.');

console.log('Quality gates aprovados: estrutura, UX, responsividade, offline e preservação dos fluxos.');
console.log('A homologação visual e musical ainda requer WebView Android e SMK37 físicos.');

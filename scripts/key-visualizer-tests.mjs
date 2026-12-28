// Regression coverage for the five selectable, MIDI-driven key feedback effects.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ui = readFileSync('ui.js', 'utf8');
const css = readFileSync('ui.css', 'utf8');
const effects = ['pulse', 'wave', 'particles', 'spectrum', 'aurora'];

for (const effect of effects) {
  assert.match(ui, new RegExp("value:'" + effect + "'"), 'Seletor deve oferecer ' + effect);
  assert.ok(css.includes('data-animation="' + effect + '"'), 'CSS deve implementar ' + effect);
}
assert.match(ui, /S\.keyAnimation\s*=\s*'wave'/, 'Deve haver efeito padrão seguro');
assert.match(ui, /S\.keyAnimation\s*=\s*KEY_ANIMATIONS\.some/, 'A seleção deve ser validada');
assert.match(ui, /keyAnimationSelect\.onchange[\s\S]*?save\(\)/, 'A preferência deve ser persistida');
assert.match(ui, /updateKeyFeedback\(event\.note,event\.velocity,event\.type==='noteOn'/, 'MIDI físico deve acionar a animação com velocity');
assert.match(ui, /updateKeyFeedback\(note,107,true,source\)/, 'Teclas virtuais devem acionar feedback');
assert.match(ui, /updateKeyFeedback\(held\.note,0,false,source\)/, 'Note-off virtual deve encerrar feedback');
assert.match(ui, /activeFeedbackNotes/, 'Notas simultâneas devem manter estado visual independente');
assert.match(css, /prefers-reduced-motion:reduce[\s\S]*?\.key-feedback/, 'Respeita redução de movimento');
for (const frame of ['keyPulse', 'keyWave', 'keyParticles', 'keySpectrum', 'keyAurora']) {
  assert.ok(css.includes('@keyframes ' + frame), 'Keyframe ausente: ' + frame);
}
console.log('Key visualizer tests passed: 5 efeitos, preferência persistente, MIDI note-on/off, velocity, polifonia visual e reduced motion.');

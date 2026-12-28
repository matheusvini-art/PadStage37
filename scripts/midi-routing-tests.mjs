import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source=readFileSync('midi-routing-core.js','utf8');
const app=readFileSync('app.js','utf8');
const faders=readFileSync('faders.js','utf8');
const knobs=readFileSync('knobs.js','utf8');
assert.ok(app.includes('midiNoteRouter.noteOn(event,S.pads,S.ch10!==false,sourceName,S.keyboardChannel??0)') && app.includes('midiNoteRouter.noteOff(event,sourceName)'), 'App must route note ownership through channel-aware router.');
assert.ok(app.includes("PadStageMidiRouting.learnNote(S.pads,index,a,channel,sourceName)") && app.includes("PadStageMidiRouting.learnCC(S.pads,index,a,channel,sourceName)") && app.includes("learning?'Cancelar aprendizado dos pads':'Aprender pads'"), 'The main Learn button must map virtual pads to physical MIDI note/CC input.');
assert.ok(!knobs.includes("$('learn').onclick=async()=>"), 'K Learn must not override the main pad-learning button.');
assert.ok(app.includes('midiNoteRouter.clearSource(sourceName)') && app.includes('window.__midiInputRemoved = input =>'), 'disconnecting one controller must release only that source.');
assert.ok(app.includes("m.onstatechange=event=>{if(event?.port?.state==='disconnected')window.__midiInputRemoved?.(event.port);ac.resume();bind()}"), 'connecting a second controller must not cancel held notes on the first.');
assert.ok(knobs.includes("b.onclick=async()=>") && knobs.includes('Object.assign(knobs()[index],{cc:a,channel,source:sourceName,mode:learnedMode})'), 'Each K control must keep its own learn action.');
assert.ok(faders.includes('PadStageMidiLearn.observe') && faders.includes("S.cc[channel+':'+a]=destination") && faders.includes('if(waiting){') && faders.includes('waitingCandidate=null;') && faders.includes('sinal não-CC ignorado'), 'Fader Learn must confirm CC, save channel and suppress non-CC events.');
assert.ok(faders.includes("((s&240)===144&&v===0)){midi1(e);return}"), 'Fader Learn must preserve Note Off to avoid stuck keyboard voices.');
assert.ok(knobs.includes("(!k.source||k.source===sourceName)") && knobs.includes('if(waiting){midi2(e);return;}') && knobs.includes("k.mode==='relative'"), 'K Learn must isolate USB source/channel, preserve relative mode and yield to fader capture.');
const sandbox={Map};
vm.runInNewContext(source,sandbox);
const api=sandbox.PadStageMidiRouting;
const router=api.createRouter();
const pads=[{note:36,channel:9},{note:38,channel:9}];

const learnPads=[{note:36,channel:9,cc:null},{note:40,channel:9,cc:null}];
assert.equal(api.learnNote(learnPads,1,36,9),true);
assert.equal(learnPads[0].note,null,'learning a duplicate note must clear the previous pad assignment');
assert.deepEqual({...learnPads[1]},{note:36,channel:9,cc:null,source:null});
assert.equal(api.learnCC(learnPads,0,22,4,'SMK-37 · Porta 1'),true);
assert.deepEqual({...learnPads[0]},{note:null,channel:4,cc:22,source:'SMK-37 · Porta 1'});
assert.equal(api.learnNote(learnPads,7,60,0),false,'invalid pad indexes must not mutate state');
assert.equal(api.learnCC(learnPads,1,128,0),false,'invalid CC numbers must be rejected');
const portPads=[
 {note:36,channel:9,source:null},
 {note:36,channel:9,source:'SMK-37 · Porta 1'}
];
const portRouter=api.createRouter();
const learnedPort=portRouter.noteOn({channel:9,note:36},portPads,true,'SMK-37 · Porta 1');
assert.equal(learnedPort.padIndex,1,'a learned port-specific pad must take priority over the default pad mapping');
const defaultPort=portRouter.noteOn({channel:9,note:36},portPads,true,'SMK-37 · Porta 2');
assert.equal(defaultPort.padIndex,0,'the default mapping remains available on other ports');
assert.equal(portRouter.size(),2,'the same note from separate ports must have independent ownership');
assert.equal(portRouter.noteOff({channel:9,note:36},'SMK-37 · Porta 2').padIndex,0);
assert.equal(portRouter.size(),1,'Note Off from one port must not clear another port');
assert.equal(portRouter.noteOff({channel:9,note:36},'SMK-37 · Porta 1').padIndex,1);
assert.equal(portRouter.size(),0);

const drum=router.noteOn({channel:9,note:36},pads,true);
assert.equal(drum.kind,'pad','note 36 on the learned drum channel must route to a pad');
assert.equal(drum.padIndex,0);
const key=router.noteOn({channel:0,note:36},pads,true);
assert.equal(key.kind,'keyboard','same pitch on the keyboard channel must remain a keyboard note');
assert.equal(key.key,'0:36');
assert.equal(router.size(),2,'same pitch on different channels must remain independently active');

const keyOff=router.noteOff({channel:0,note:36});
assert.equal(keyOff.kind,'keyboard','keyboard Note Off must release only its own note');
assert.equal(router.size(),1,'keyboard Note Off must not clear the drum pad note');
const drumOff=router.noteOff({channel:9,note:36});
assert.equal(drumOff.kind,'pad','drum Note Off must be paired with its originating pad Note On');
assert.equal(router.size(),0);

const first=router.noteOn({channel:2,note:60},pads,true);
const repeated=router.noteOn({channel:2,note:60},pads,true);
assert.equal(repeated.previous.kind,'keyboard','retrigger must report the previous voice for clean release');
assert.equal(router.noteOff({channel:3,note:60}),null,'Note Off on another channel must not stop a held voice');
assert.equal(router.noteOff({channel:2,note:60}).key,first.key);

const multiSource=api.createRouter();
const sourceA=multiSource.noteOn({channel:0,note:60},pads,true,'SMK-37 · Porta 1');
const sourceB=multiSource.noteOn({channel:0,note:60},pads,true,'Controlador B');
const releasedA=multiSource.clearSource('SMK-37 · Porta 1');
assert.equal(releasedA.length,1,'disconnect must release only notes owned by the removed input');
assert.equal(releasedA[0].key,sourceA.key);
assert.equal(multiSource.size(),1,'notes from other connected controllers must remain active');
assert.equal(multiSource.noteOff({channel:0,note:60},'Controlador B').key,sourceB.key);
assert.equal(multiSource.clearSource(null).length,0,'a missing source must never clear every input');

router.noteOn({channel:9,note:38},pads,true);
router.noteOn({channel:0,note:64},pads,true);
const released=router.clear();
assert.equal(released.length,2,'panic/device reset must return all active note owners');
assert.equal(router.size(),0);

const disabled=router.noteOn({channel:9,note:36},pads,false);
assert.equal(disabled.kind,'keyboard','disabling MIDI pad input must leave notes available to the keyboard');
const channelOverride=api.createRouter();
const keyboardOnPadChannel=channelOverride.noteOn({channel:9,note:36},pads,true,'SMK-37',9);
assert.equal(keyboardOnPadChannel.kind,'keyboard','the configured keyboard channel must take priority over matching pad notes');
assert.equal(channelOverride.noteOff({channel:9,note:36},'SMK-37').kind,'keyboard');
const padOnOtherChannel=channelOverride.noteOn({channel:9,note:36},pads,true,'SMK-37',0);
assert.equal(padOnOtherChannel.kind,'pad','pads must remain available when the keyboard is configured on another channel');


console.log('MIDI routing tests passed: channel isolation, pad ownership, paired Note Off, retrigger and panic.');

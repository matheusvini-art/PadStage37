import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source=await readFile(new URL('../midi-learn-core.js',import.meta.url),'utf8');
const sandbox={};
vm.runInNewContext(source,sandbox);
const observe=sandbox.PadStageMidiLearn.observe;

let result=observe(null,0x90,60,100,100);
assert.equal(result.accepted,false,'Note On must never be captured');
assert.equal(result.state,null,'non-CC must clear a pending candidate');
result=observe(null,0xe0,0,64,110);
assert.equal(result.accepted,false,'Pitch Bend must never be captured');
result=observe(null,0xd0,70,0,120);
assert.equal(result.accepted,false,'Aftertouch must never be captured');

result=observe(null,0xb0,21,10,1000);
assert.equal(result.accepted,false,'first CC movement requires confirmation');
let pending=result.state;
result=observe(pending,0xb0,21,11,1100);
assert.equal(result.accepted,true,'second changed value on same CC/channel confirms');
assert.equal(result.state,null);
assert.equal(result.mode,'absolute','two ordinary values must identify an absolute encoder');

result=observe(null,0xb0,21,10,2000);
pending=result.state;
result=observe(pending,0xb1,21,11,2100);
assert.equal(result.accepted,false,'a different MIDI channel cannot confirm the candidate');
result=observe(pending,0xb0,22,11,2100);
assert.equal(result.accepted,false,'a different controller cannot confirm the candidate');
result=observe(pending,0xb0,21,11,3600);
assert.equal(result.accepted,false,'an expired candidate must restart capture');
result=observe(pending,0xb0,21,10,2200);
assert.equal(result.accepted,false,'unchanged CC value must not confirm');

result=observe(null,0xb0,24,1,4000);
pending=result.state;
result=observe(pending,0xb0,24,1,4100);
assert.equal(result.accepted,true,'relative encoder steps may repeat the same CC value');
assert.equal(result.reason,'confirmed-relative');
assert.equal(result.mode,'relative','repeated relative detents must be identified as relative');

result=observe(null,0xb0,24,127,5000);
pending=result.state;
result=observe(pending,0xb0,24,127,5100);
assert.equal(result.accepted,true,'counter-clockwise relative steps may repeat value 127');

result=observe(null,0xb0,25,64,6000);
pending=result.state;
result=observe(pending,0xb0,25,64,6100);
assert.equal(result.accepted,false,'unchanged absolute CC value must not confirm');
 
result=observe(null,0xb0,26,1,7000,1500,'SMK-37 · Porta 1');
pending=result.state;
result=observe(pending,0xb0,26,2,7100,1500,'SMK-37 · Porta 1');
assert.equal(result.accepted,true,'same-source relative movement must confirm');
assert.equal(result.mode,'relative');
result=observe(null,0xb0,27,1,7200,1500,'SMK-37 · Porta 1');
pending=result.state;
result=observe(pending,0xb0,27,3,7300,1500,'SMK-37 · Porta 1');
assert.equal(result.mode,'absolute','one relative-looking value beside an absolute value must remain absolute');
result=observe(null,0xb0,28,20,7400,1500,'SMK-37 · Porta 1');
pending=result.state;
result=observe(pending,0xb0,28,21,7500,1500,'Other controller');
assert.equal(result.accepted,false,'a different physical source cannot confirm a K Learn capture');

const guard=sandbox.PadStageMidiLearn;
assert.equal(guard.armShield('SMK-37 · Porta 1',0,8000,500),true);
assert.equal(guard.shouldSuppressPerformanceEvent('pitchBend',null,'SMK-37 · Porta 1',0,8200),true,'stray pitch bend after learn must be swallowed');
assert.equal(guard.shouldSuppressPerformanceEvent('noteOff',null,'SMK-37 · Porta 1',0,8200),false,'Note Off must still release held notes');
assert.equal(guard.shouldSuppressPerformanceEvent('pitchBend',null,'Other controller',0,8200),false,'the short guard must not silence another controller');
assert.equal(guard.shouldSuppressPerformanceEvent('pitchBend',null,'SMK-37 · Porta 1',0,8600),false,'the protection must expire');


console.log('MIDI Learn K1-K8: absolute and relative CC capture assertions passed.');

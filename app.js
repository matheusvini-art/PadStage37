const $=id=>document.getElementById(id), SOUNDS=['kick','snare','clap','hat','open','tom','ride','808'];
const COL=['#ff5c5c','#ff8a3d','#ffd23f','#5ee27a','#38d6d0','#4f9dff','#a77bff','#ff6fb5'];
const def=()=>({pads:[...Array(16)].map((_,i)=>({name:SOUNDS[i%8].toUpperCase(),color:COL[i%8],sound:SOUNDS[i%8],vol:1,pitch:i<8?1:1.35,note:36+i,cc:null,channel:9})),mix:{master:.8,drums:.9,pad:.5,delay:.15,reverb:.25,ambiencia:.2},cc:{},ch10:true,keyboardChannel:0,bpm:90,timbre:'sawtooth'});
const load=k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}};
const store=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
let S=load('state')||def(), sets=load('sets')||{}, ac, bus={}, noise, bank=0, learning=false, target=null, editing=false, cur=0, drone=null, timer=null;
if(S.ch10===undefined)S.ch10=true;
if(S.keyboardChannel===undefined)S.keyboardChannel=0;
S.pads.forEach(p=>{if(p.channel===undefined)p.channel=9});
const samples={}, held={};
const midiNoteRouter=PadStageMidiRouting.createRouter();
window.__midiInputRemoved = input => {
 const sourceName=input?.name||input?.id||null;
 if(!sourceName)return;
 const released=midiNoteRouter.clearSource(sourceName);
 for(const route of released){
  if(route.kind!=='keyboard')continue;
  held[route.key]?.(.035);delete held[route.key];
  window.__padStageVirtualKey?.(route.note,'midi-'+sourceName+'-'+route.channel,false);
 }
};
const save=()=>store('state',S);
function setBpm(value){
 const parsed=Number(value);
 const next=Math.max(40,Math.min(240,Math.round(Number.isFinite(parsed)?parsed:90)||90));
 S.bpm=next;
 $('bpm').value=String(next);
 const rawRatio=typeof O==='function'?Number(O().dtime??.75):.75;
 const ratio=Number.isFinite(rawRatio)&&rawRatio>0?rawRatio:.75;
 if(ac&&bus.dtime)bus.dtime.delayTime.value=Math.max(.03,Math.min(1.8,60/next*ratio));
 if(typeof tune==='function'&&ac)tune();
 window.__nativeMixSync?.();
 save();
 if(typeof info==='function')info();
 if(typeof refreshKnobs==='function')refreshKnobs();
 return next;
}
window.__padStageSetBpm=setBpm;
function db(mode,fn){return new Promise((ok,no)=>{const r=indexedDB.open('padstage',1);r.onupgradeneeded=()=>r.result.createObjectStore('s');r.onerror=no;r.onsuccess=()=>{const q=fn(r.result.transaction('s',mode).objectStore('s'));q.onsuccess=()=>ok(q.result);q.onerror=no}})}
const gain=(v,to)=>{const g=ac.createGain();g.gain.value=v;if(to)g.connect(to);return g};
function impulse(sec){const n=ac.sampleRate*sec,b=ac.createBuffer(2,n,ac.sampleRate);for(let c=0;c<2;c++){const d=b.getChannelData(c);for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*(1-i/n)**3}return b}
async function init(){
 if(ac)return ac.resume();
 ac=new AudioContext({latencyHint:'interactive'});
 const comp=ac.createDynamicsCompressor();comp.connect(ac.destination);
 bus.master=gain(S.mix.master,comp);bus.drums=gain(S.mix.drums,bus.master);bus.pad=gain(S.mix.pad,bus.master);
 const dl=ac.createDelay(2),fb=gain(.35,dl);bus.dtime=dl;bus.fb=fb;bus.out=comp;bus.delay=gain(S.mix.delay,dl);dl.connect(fb);dl.connect(bus.master);dl.delayTime.value=45/S.bpm;
 for(const [k,s] of [['reverb',2],['ambiencia',5]]){const c=ac.createConvolver();c.buffer=impulse(s);c.connect(bus.master);bus[k]=gain(S.mix[k],c)}
 for(const src of [bus.drums,bus.pad])for(const k of ['delay','reverb','ambiencia'])src.connect(bus[k]);
 noise=ac.createBuffer(1,ac.sampleRate,ac.sampleRate);const d=noise.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
 await loadSamples();
 try{if(ac.setSinkId){const list=await navigator.mediaDevices.enumerateDevices();const outs=list.filter(d=>d.kind==='audiooutput'&&d.deviceId&&d.deviceId!=='default');if(outs.length){$('out').hidden=false;$('out').replaceChildren(new Option('Saída padrão',''),...outs.map(d=>new Option(d.label||'Saída',d.deviceId)));$('out').onchange=e=>ac.setSinkId(e.target.value)}}}catch{}
 try{const m=await navigator.requestMIDIAccess();const bind=()=>{const n=[...m.inputs.values()];n.forEach(i=>i.onmidimessage=e=>{window.PadStageMidiMonitor?.record(e);midi(e)});$('status').textContent=n.length?n.map(i=>i.name).join(', '):'áudio ok, sem teclado'};m.onstatechange=event=>{if(event?.port?.state==='disconnected')window.__midiInputRemoved?.(event.port);ac.resume();bind()};bind()}catch{$('status').textContent='áudio ok, MIDI indisponível neste navegador'}
}
function env(t,peak,dur,out){const g=gain(0,out);g.gain.setValueAtTime(peak,t);g.gain.exponentialRampToValueAtTime(.001,t+dur);return g}
function tone(t,type,f0,f1,dur,peak,out){const o=ac.createOscillator();o.type=type;o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(f1,t+dur);o.connect(env(t,peak,dur,out));o.start(t);o.stop(t+dur)}
function hiss(t,type,f,dur,peak,out){const s=ac.createBufferSource(),q=ac.createBiquadFilter();s.buffer=noise;q.type=type;q.frequency.value=f;s.connect(q);q.connect(env(t,peak,dur,out));s.start(t);s.stop(t+dur)}
let openHat=null;
function hit(i,vel=1,when){
 if(!ac||!S.pads[i]||!bus.drums)return;const p=S.pads[i],t=when||ac.currentTime,k=p.pitch,out=gain(p.vol*vel);
 const flt=(type,f,g)=>{const q=ac.createBiquadFilter();q.type=type;q.frequency.value=f;q.gain.value=g;return q};
 const lp=flt('lowpass',2500+17500*vel*vel,0),lo=flt('lowshelf',200,p.lo||0),hi=flt('highshelf',4000,p.hi||0),pan=ac.createStereoPanner();pan.pan.value=p.pan||0;out.connect(lp).connect(lo).connect(hi).connect(pan).connect(bus.drums);
 if(p.sound==='hat'&&openHat)openHat.gain.setTargetAtTime(0,t,.01);if(p.sound==='open')openHat=out;
 if(!when&&window.rec)rec(i,vel);
 if(samples[p.sample]){const s=ac.createBufferSource();s.buffer=samples[p.sample];s.playbackRate.value=k;s.connect(out);s.start(t)}
 else({kick:()=>tone(t,'sine',150*k,45*k,.4,1,out),snare:()=>{tone(t,'triangle',220*k,120*k,.15,.6,out);hiss(t,'highpass',1500*k,.2,.7,out)},clap:()=>[0,.015,.03].forEach(d=>hiss(t+d,'bandpass',1200*k,.15,.8,out)),hat:()=>hiss(t,'highpass',7000*k,.06,.6,out),open:()=>hiss(t,'highpass',6500*k,.45,.5,out),tom:()=>tone(t,'sine',220*k,90*k,.35,.9,out),ride:()=>{hiss(t,'bandpass',8000*k,1.2,.5,out);tone(t,'square',520*k,510*k,.7,.05,out)},'808':()=>tone(t,'sine',65*k,38*k,1.3,1,out)})[p.sound]();
 const padElement=$('drums').children[i%8];if((i>>3)===bank&&padElement){padElement.classList.add('hit');setTimeout(()=>padElement.classList.remove('hit'),150)}
}
function voice(freq,type,attack,peak,out){const g=gain(0,out),f=ac.createBiquadFilter(),t=ac.currentTime;f.type='lowpass';f.frequency.value=1400;f.connect(g);g.gain.linearRampToValueAtTime(peak,t+attack);
 const os=[-8,0,8].map(c=>{const o=ac.createOscillator();o.type=type;o.frequency.value=freq;o.detune.value=c;o.connect(f);o.start();return o});
 return rel=>{const n=ac.currentTime;g.gain.cancelScheduledValues(n);g.gain.setValueAtTime(g.gain.value,n);g.gain.linearRampToValueAtTime(0,n+rel);os.forEach(o=>o.stop(n+rel+.05))}}
const NOTES=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
function stopDrone(){if(drone){drone.stops.forEach(s=>s(2.5));drone=null}[...$('keys').children].forEach(b=>b.classList.remove('on'))}
async function playDrone(n){await init();const same=drone&&drone.n===n;stopDrone();if(same)return;const f=130.81*2**(n/12);drone={n,stops:[1,1.5,2].map(m=>voice(f*m,S.timbre,2,.07,bus.pad))};$('keys').children[n].classList.add('on')}
function decodeMidiMessage(data){
 if(!data||data.length<2)return null;
 const status=data[0]&255,a=(data[1]??0)&127,b=(data[2]??0)&127;
 const type=status&240,channel=status&15;
 if(type===128)return {type:'noteOff',note:a,velocity:b,channel};
 if(type===144)return b===0?{type:'noteOff',note:a,velocity:0,channel}:{type:'noteOn',note:a,velocity:b,channel};
 if(type===160)return {type:'polyAftertouch',note:a,pressure:b,channel};
 if(type===176)return {type:'controlChange',controller:a,value:b,channel};
 if(type===192)return {type:'programChange',program:a,channel};
 if(type===208)return {type:'channelPressure',pressure:a,channel};
 if(type===224)return {type:'pitchBend',value:((b<<7)|a)-8192,channel};
 return {type:'other',status,channel,data1:a,data2:b};
}
function midi({data,target:midiSource}){
 const event=decodeMidiMessage(data);if(!event)return;
 const learnMode=
  (typeof kwait!=='undefined'&&kwait!==null)?'knob':
  (typeof waiting!=='undefined'&&waiting!==null)?'fader':
  learning?(Number.isInteger(target)?'pad':typeof target==='string'?'mix':'pending'):null;
 const sourceName=midiSource?.name||midiSource?.id||null;
 const eventTime=performance.now();
 if(PadStageMidiLearn?.shouldSuppressPerformanceEvent?.(event.type,learnMode,sourceName,event.channel,eventTime))return;
 const visualSource='midi-'+(sourceName||'default')+'-'+event.channel;
 if(event.type==='noteOn'){
  const {note:a,velocity:b,channel}=event;
  if(learning&&Number.isInteger(target)){const index=target;if(!PadStageMidiRouting.learnNote(S.pads,index,a,channel,sourceName))return;target=null;save();draw();$('status').textContent='Pad '+(index+1)+' vinculado à nota '+a+' · canal '+(channel+1);return}
  // A identidade da nota é canal+pitch. O canal aprendido do pad é a fronteira
  // entre bateria e teclado; no mesmo canal/pitch o protocolo MIDI não informa a origem.
  const routed=midiNoteRouter.noteOn(event,S.pads,S.ch10!==false,sourceName,S.keyboardChannel??0);
  if(routed.previous?.kind==='keyboard')held[routed.key]?.(.015);
  if(routed.kind==='pad'){
   delete held[routed.key];
   hit(routed.padIndex,b/127);
   return;
  }
  window.__padStageMidiEvent?.({...event,source:sourceName});
  window.__padStageVirtualKey?.(a,visualSource,true);
  let cancelled=false,releaseVoice=null;
  const releasePending=seconds=>{cancelled=true;releaseVoice?.(seconds)};
  held[routed.key]=releasePending;
  const startPhysicalVoice=()=>{
   if(cancelled)return;
   try{releaseVoice=keyNote(a,b/127)}
   catch(error){delete held[routed.key];window.__padStageVirtualKey?.(a,visualSource,false);$('status').textContent='Falha ao iniciar a voz MIDI: '+(error?.message||'erro de áudio')}
  };
  const needsNativeInit=!!window.Android&&!window.__nativeAudioActive?.();
  if(!ac||needsNativeInit){
   init().then(startPhysicalVoice).catch(error=>{cancelled=true;delete held[routed.key];window.__padStageVirtualKey?.(a,visualSource,false);$('status').textContent='Motor de áudio indisponível: '+(error?.message||'erro')});
  }else startPhysicalVoice();
 }else if(event.type==='noteOff'){
  const routed=midiNoteRouter.noteOff(event,sourceName);
  if(!routed)return;
  if(routed.kind==='pad')return;
  window.__padStageMidiEvent?.({...event,source:sourceName});
  held[routed.key]?.(.08);delete held[routed.key];
  window.__padStageVirtualKey?.(event.note,visualSource,false);
 }else if(event.type==='controlChange'){
  const {controller:a,value:b,channel}=event;
  if(learning&&Number.isInteger(target)){
   const index=target;if(!PadStageMidiRouting.learnCC(S.pads,index,a,channel,sourceName))return;
   if(typeof knobs==='function')knobs().forEach(k=>{if(k.cc===a&&(k.channel??0)===channel){k.cc=null;k.channel=null}});
   S.cc||={};delete S.cc[channel+':'+a];if(channel===0)delete S.cc[a];
   target=null;save();draw();
   $('status').textContent='Pad '+(index+1)+' vinculado ao CC '+a+' · canal '+(channel+1);return;
  }
  const padIndex=S.ch10!==false?PadStageMidiRouting.findPadCC(S.pads,event,sourceName):-1;
  if(padIndex>=0){if(b>0)hit(padIndex,b/127);return}
  const ccKey=channel+':'+a,legacyMix=channel===0?S.cc[a]:null,mixTarget=S.cc[ccKey]||legacyMix;
  if(learning&&typeof target==='string'){
   S.cc||={};for(const key in S.cc)if(S.cc[key]===target)delete S.cc[key];
   S.cc[ccKey]=target;target=null;save();draw();return;
  }else if(mixTarget)setMix(mixTarget,b/127);
 }else if(event.type==='pitchBend'){
  if(window.Android?.pitchBend)Android.pitchBend(event.value/8192*2);
 }else if(event.type==='channelPressure'){
  if(window.Android?.aftertouch)Android.aftertouch(event.pressure/127);
 }else if(event.type==='polyAftertouch'){
  if(window.Android?.polyAftertouch)Android.polyAftertouch(event.note,event.pressure/127);
 }else if(event.type==='programChange'){
  window.__midiProgramChange?.(event.program,event.channel);
 }
}
function setMix(k,v){S.mix[k]=v;if(bus[k])bus[k].gain.value=v;$('m_'+k).value=v;save()}
function draw(){
 $('drums').replaceChildren(...S.pads.slice(bank*8,bank*8+8).map((p,j)=>{const i=bank*8+j,b=document.createElement('button');b.className='pad'+(target===i?' learn':'');b.style.setProperty('--c',p.color);b.style.setProperty('--pad-index',j);b.textContent=p.name;
  const activate=async()=>{try{await init();if(learning){if(typeof kwait!=='undefined')kwait=null;if(typeof kwaitCandidate!=='undefined')kwaitCandidate=null;target=i;draw();$('status').textContent='Pad '+(i+1)+' selecionado · toque o pad físico do SMK-37'}else if(editing)open(i);else hit(i)}catch(error){$('status').textContent='Falha ao iniciar o pad '+(i+1)+': '+(error&&error.message||'erro de áudio')}};
  b.onpointerdown=e=>{if(e.button!==undefined&&e.button!==0)return;e.preventDefault();activate()};b.onclick=e=>{if(e.detail===0)activate()};return b}));
 for(const k in S.mix)$('m_'+k).value=S.mix[k];
 $('bpm').value=S.bpm;$('timbre').value=S.timbre;$('set').replaceChildren(new Option('Carregar set…',''),...Object.keys(sets).map(n=>new Option(n)));
}
function open(i){cur=i;const p=S.pads[i];prevSound=p.sound;$('elo').value=p.lo||0;$('ehi').value=p.hi||0;$('epan').value=p.pan||0;$('en').value=p.name;$('ec').value=p.color;$('es').value=p.sound;$('ev').value=p.vol;$('ep').value=p.pitch;$('ef').value='';$('dlg').showModal()}
$('es').append(...SOUNDS.map(s=>new Option(s)));
$('ok').onclick=async()=>{Object.assign(S.pads[cur],{name:$('en').value,color:$('ec').value,sound:$('es').value,vol:+$('ev').value,lo:+$('elo').value,hi:+$('ehi').value,pan:+$('epan').value,pitch:+$('ep').value});
 if($('es').value!==prevSound)delete S.pads[cur].sample;
 const f=$('ef').files[0];try{if(f){const buf=await f.arrayBuffer();const id=Date.now()+'-'+cur;samples[id]=await ac.decodeAudioData(buf.slice(0));await db('readwrite',s=>s.put(buf,id));S.pads[cur].sample=id}}catch{alert('Não consegui salvar esse áudio.')}
 save();$('dlg').close();draw()};

for(const k in S.mix){const l=document.createElement('label');l.textContent=k[0].toUpperCase()+k.slice(1);const r=document.createElement('input');Object.assign(r,{id:'m_'+k,type:'range',min:0,max:1,step:.01});r.oninput=()=>setMix(k,+r.value);r.onpointerdown=()=>{if(learning){if(typeof kwait!=='undefined')kwait=null;target=k;$('status').textContent='mova um fader para '+k}};l.append(r);$('mix').append(l)}
$('keys').append(...NOTES.map((n,i)=>{const b=document.createElement('button');b.textContent=n;b.onclick=()=>playDrone(i);return b}));
$('start').onclick=init;
$('bank').onclick=()=>{bank^=1;$('bank').textContent='Banco '+'AB'[bank];draw()};
$('learn').textContent='Aprender pads';
$('learn').onclick=()=>{
 const next=!learning;
 if(typeof kwait!=='undefined'){kwait=null;kwaitCandidate=null}
 if(typeof waiting!=='undefined'){waiting=null;waitingCandidate=null}
 learning=next;target=null;
 if(learning&&window.Android){Android.pitchBend(0);Android.aftertouch(0)}
 $('learn').classList.toggle('on',learning);
 $('learn').textContent=learning?'Cancelar aprendizado dos pads':'Aprender pads';
 draw();
 $('status').textContent=learning
  ?'Toque em um pad virtual para selecioná-lo e depois aperte o pad físico correspondente no SMK-37.'
  :'Aprendizado dos pads cancelado.';
};
$('edit').onclick=()=>{editing=!editing;$('edit').classList.toggle('on',editing)};
$('timbre').onchange=e=>{S.timbre=e.target.value;save()};
$('bpm').onchange=e=>setBpm(e.target.value);
function stopMetro(){clearInterval(timer);timer=null;$('metro').textContent='Iniciar'}
$('metro').onclick=async()=>{await init();if(timer)return stopMetro();let next=ac.currentTime+.05,n=0;timer=setInterval(()=>{while(next<ac.currentTime+.1){tone(next,'square',n%4?900:1500,800,.04,.3,bus.master);next+=60/S.bpm;n++}},25);$('metro').textContent='Parar'};
$('save').onclick=()=>{const n=prompt('Nome do set:');if(n){sets[n]=structuredClone(S);store('sets',sets);draw()}};
$('set').onchange=e=>{const s=sets[e.target.value];if(s){S=structuredClone(s);for(const k in S.mix)setMix(k,S.mix[k]);draw()}};
$('panic').onclick=()=>{stopDrone();stopMetro();window.__padStageReleaseVirtualKeys?.();for(const n in held){held[n](.02);delete held[n]}midiNoteRouter.clear();if(window.Android?.pitchBend)Android.pitchBend(0);if(window.Android?.aftertouch)Android.aftertouch(0);if(window.Android?.stopAll)Android.stopAll();};
draw();
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');

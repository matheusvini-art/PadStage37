var prevSound='';
async function loadSamples(){for(const p of [S,...Object.values(sets)].flatMap(x=>x.pads)){if(!p.sample||samples[p.sample])continue;try{const b=await db('readonly',s=>s.get(p.sample));if(b)samples[p.sample]=await ac.decodeAudioData(b.slice(0))}catch{}}}
const wake=()=>{if(ac&&!document.hidden)ac.resume()};
document.addEventListener('visibilitychange',()=>{wake();if(document.body.classList.contains('stage'))lock()});
navigator.mediaDevices?.addEventListener('devicechange',wake);document.addEventListener('pointerdown',wake);
const KITS={'Acústico':[1,1,1,1,1,1,1,1],'Grave 808':[.7,.8,.9,1,1,.7,.8,.7],'Percussão':[1.8,1.5,1.3,1.4,1.2,1.6,1.3,1.5],'Worship':[.85,.9,.9,.9,.85,.8,.8,.9]};
$('kit').append(...Object.keys(KITS).map(n=>new Option(n)));
$('kit').onchange=e=>{const k=KITS[e.target.value];if(!k)return;S.pads.forEach((p,i)=>{p.sound=SOUNDS[i%8];p.name=p.sound.toUpperCase();p.pitch=k[i%8]*(i<8?1:1.35);delete p.sample});save();draw()};
let recording=false,looper=null,start=0,last=-1;
const step=()=>15/S.bpm;
const loopLength=()=>{const value=typeof O==='function'?Number(O().len):32;return [16,32,64].includes(value)?value:32};
function run(){if(looper)return;start=ac.currentTime+.05;last=-1;looper=setInterval(()=>{const n=Math.floor((ac.currentTime+.1-start)/step()),length=loopLength();while(last<n){last++;for(const [s,i,v] of S.loop||[])if(s===last%length)hit(i,v,start+last*step())}},10);$('play').textContent='Parar loop'}
function halt(){clearInterval(looper);looper=null;recording=false;$('recb').classList.remove('on');$('play').textContent='Tocar loop'}
window.rec=(i,v)=>{if(!recording)return;const length=loopLength();const position=((Math.round((ac.currentTime-start)/step())%length)+length)%length;(S.loop||=[]).push([position,i,v]);save()};
$('recb').onclick=async()=>{await init();recording=!recording;$('recb').classList.toggle('on',recording);if(recording)run()};
$('play').onclick=async()=>{await init();looper?halt():run()};
$('clear').onclick=()=>{S.loop=[];save()};
$('panic').addEventListener('click',halt);
async function apply(n){const s=sets[n];if(!s)return;halt();S=structuredClone(s);for(const k in S.mix)setMix(k,S.mix[k]);draw();$('set').value=n;if(ac){await loadSamples();bus.dtime.delayTime.value=45/S.bpm}if(S.key!=null){stopDrone();playDrone(S.key)}}
$('set').onchange=e=>apply(e.target.value);
const originalBpmChange=$('bpm').onchange;
const syncBpm=()=>{
 S.bpm=Math.min(240,Math.max(40,Math.round(Number($('bpm').value)||90)));
 $('bpm').value=String(S.bpm);
 if(ac&&bus.dtime){const ratio=typeof O==='function'?(Number(O().dtime)||.75):.75;bus.dtime.delayTime.value=Math.max(.03,Math.min(1.8,60/S.bpm*ratio));}
 if(typeof tune==='function'&&ac)tune();
 window.__nativeMixSync?.();save();
};
$('bpm').onchange=e=>{originalBpmChange?.(e);syncBpm()};
// Apply manual BPM edits on commit/blur; never overwrite a value while the user is typing.
$('save').onclick=()=>{const n=prompt('Nome da música:',$('set').value==='Carregar set…'?'':$('set').value);if(!n)return;S.key=drone?drone.n:null;sets[n]=structuredClone(S);store('sets',sets);draw();$('set').value=n};
const move=d=>{const n=Object.keys(sets);if(!n.length)return;let i=n.indexOf($('set').value);i=i<0?0:(i+d+n.length)%n.length;apply(n[i])};
$('prev').onclick=()=>move(-1);$('next').onclick=()=>move(1);
$('del').onclick=()=>{const n=$('set').value;if(sets[n]&&confirm('Excluir '+n+'?')){delete sets[n];store('sets',sets);draw()}};
let wl;async function lock(){try{wl=await navigator.wakeLock.request('screen')}catch{}}
$('stage').onclick=()=>{const on=document.body.classList.toggle('stage');$('stage').textContent=on?'Sair do palco':'Modo palco';window.Android?.stage(on);if(on){document.documentElement.requestFullscreen?.().catch(()=>{});lock()}else{if(document.fullscreenElement)document.exitFullscreen();wl?.release()}};
const BACKUP_SCHEMA_VERSION=1;
function isValidBackup(data){
 if(!data||typeof data!=='object'||Array.isArray(data))return false;
 if(Number(data.schemaVersion||0)>BACKUP_SCHEMA_VERSION)return false;
 if(!data.S||!Array.isArray(data.S.pads)||data.S.pads.length<8||data.S.pads.length>64||!data.S.mix||typeof data.S.mix!=='object'||Array.isArray(data.S.mix))return false;
 if(data.sets!==undefined&&(!data.sets||typeof data.sets!=='object'||Array.isArray(data.sets)||Object.keys(data.sets).length>300))return false;
 if(data.audio!==undefined&&(!data.audio||typeof data.audio!=='object'||Array.isArray(data.audio)||Object.keys(data.audio).length>100))return false;
 return true;
}
$('exp').onclick=async()=>{
 const audio={};
 for(const p of [S,...Object.values(sets)].flatMap(x=>x.pads||[])){
  if(!p.sample||audio[p.sample])continue;
  const b=await db('readonly',s=>s.get(p.sample));
  if(b)audio[p.sample]=await new Promise(ok=>{const f=new FileReader();f.onload=()=>ok(f.result);f.readAsDataURL(new Blob([b]))});
 }
 const backup={schemaVersion:BACKUP_SCHEMA_VERSION,app:'PadStage 37',createdAt:new Date().toISOString(),S,sets,audio};
 const serialized=JSON.stringify(backup);
 if(window.Android)return Android.saveBackup(serialized);
 const a=document.createElement('a'),url=URL.createObjectURL(new Blob([serialized],{type:'application/json'}));a.href=url;a.download='padstage-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};
$('imp').onchange=async e=>{
 const file=e.target.files?.[0];if(!file)return;
 try{
  if(file.size>25*1024*1024)throw new Error('O backup ultrapassa 25 MB.');
  const data=JSON.parse(await file.text());
  if(!isValidBackup(data))throw new Error('Estrutura ou versão de backup inválida.');
  let totalAudioBytes=0;
  const entries=Object.entries(data.audio||{});
  for(const [id,uri] of entries){
   if(typeof uri!=='string'||!/^data:[^;,]+;base64,/.test(uri))throw new Error('Sample inválido no backup.');
   const response=await fetch(uri);if(!response.ok)throw new Error('Não foi possível ler um sample.');
   const bytes=await response.arrayBuffer();totalAudioBytes+=bytes.byteLength;
   if(bytes.byteLength>5*1024*1024||totalAudioBytes>20*1024*1024)throw new Error('Os samples do backup excedem o limite permitido.');
   await db('readwrite',store=>store.put(bytes,id));
  }
  store('state',data.S);store('sets',data.sets||{});location.reload();
 }catch(error){alert('Não foi possível restaurar o backup: '+(error.message||'arquivo inválido'))}
 finally{e.target.value=''}
};
$('help').onclick=()=>$('tut').showModal();
if(!load('seen')){$('tut').showModal();store('seen',1)}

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
function run(){if(looper)return;start=ac.currentTime+.05;last=-1;looper=setInterval(()=>{const n=Math.floor((ac.currentTime+.1-start)/step());while(last<n){last++;for(const [s,i,v] of S.loop||[])if(s===last%32)hit(i,v,start+last*step())}},25);$('play').textContent='Parar loop'}
function halt(){clearInterval(looper);looper=null;recording=false;$('recb').classList.remove('on');$('play').textContent='Tocar loop'}
window.rec=(i,v)=>{if(!recording)return;(S.loop||=[]).push([((Math.round((ac.currentTime-start)/step())%32)+32)%32,i,v]);save()};
$('recb').onclick=async()=>{await init();recording=!recording;$('recb').classList.toggle('on',recording);if(recording)run()};
$('play').onclick=async()=>{await init();looper?halt():run()};
$('clear').onclick=()=>{S.loop=[];save()};
$('panic').addEventListener('click',halt);
async function apply(n){const s=sets[n];if(!s)return;halt();S=structuredClone(s);for(const k in S.mix)setMix(k,S.mix[k]);draw();$('set').value=n;if(ac){await loadSamples();bus.dtime.delayTime.value=45/S.bpm}if(S.key!=null){stopDrone();playDrone(S.key)}}
$('set').onchange=e=>apply(e.target.value);
$('save').onclick=()=>{const n=prompt('Nome da música:',$('set').value==='Carregar set…'?'':$('set').value);if(!n)return;S.key=drone?drone.n:null;sets[n]=structuredClone(S);store('sets',sets);draw();$('set').value=n};
const move=d=>{const n=Object.keys(sets);if(!n.length)return;let i=n.indexOf($('set').value);i=i<0?0:(i+d+n.length)%n.length;apply(n[i])};
$('prev').onclick=()=>move(-1);$('next').onclick=()=>move(1);
$('del').onclick=()=>{const n=$('set').value;if(sets[n]&&confirm('Excluir '+n+'?')){delete sets[n];store('sets',sets);draw()}};
let wl;async function lock(){try{wl=await navigator.wakeLock.request('screen')}catch{}}
$('stage').onclick=()=>{const on=document.body.classList.toggle('stage');$('stage').textContent=on?'Sair do palco':'Modo palco';window.Android?.stage(on);if(on){document.documentElement.requestFullscreen?.().catch(()=>{});lock()}else{if(document.fullscreenElement)document.exitFullscreen();wl?.release()}};
$('exp').onclick=async()=>{const audio={};for(const p of [S,...Object.values(sets)].flatMap(x=>x.pads)){if(!p.sample||audio[p.sample])continue;const b=await db('readonly',s=>s.get(p.sample));if(b)audio[p.sample]=await new Promise(ok=>{const f=new FileReader();f.onload=()=>ok(f.result);f.readAsDataURL(new Blob([b]))})}
 if(window.Android)return Android.saveBackup(JSON.stringify({S,sets,audio}));
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({S,sets,audio})]));a.download='padstage-backup.json';a.click()};
$('imp').onchange=async e=>{try{const d=JSON.parse(await e.target.files[0].text());if(!d.S?.pads||!d.S.mix)throw 0;for(const id in d.audio){const b=await(await fetch(d.audio[id])).arrayBuffer();await db('readwrite',s=>s.put(b,id))}store('state',d.S);store('sets',d.sets||{});location.reload()}catch{alert('Backup inválido.')}};
$('help').onclick=()=>$('tut').showModal();
if(!load('seen')){$('tut').showModal();store('seen',1)}

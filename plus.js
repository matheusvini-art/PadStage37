const el=(tag,props,...kids)=>{const e=Object.assign(document.createElement(tag),props);e.append(...kids);return e};
const secs=[...document.querySelectorAll('main>section')];
const chords=el('p'),arpB=el('button',{textContent:'Arpejador'}),keyOut=el('p',{textContent:'Tom detectado: toque no teclado'});
secs[1].append(chords,arpB,keyOut);
const meter=el('div',{id:'meter'},el('i')),warn=el('p',{textContent:'Nível de saída'});
const mutes={drums:false,pad:false};let solo=null;
const chan=el('p');secs[2].append(chan,warn,meter);
const gains=()=>{if(ac)for(const k in mutes)bus[k].gain.value=mutes[k]||(solo&&solo!==k)?0:S.mix[k]};
for(const k in mutes){const n=k==='pad'?'pad':'drums';const m=el('button',{textContent:'Mudo '+n}),so=el('button',{textContent:'Solo '+n,className:'solo'});
 m.onclick=()=>{m.classList.toggle('on',mutes[k]=!mutes[k]);gains()};
 so.onclick=()=>{solo=solo===k?null:k;chan.querySelectorAll('.solo').forEach(b=>b.classList.remove('on'));if(solo)so.classList.add('on');gains()};chan.append(m,so,' ')}
const mix0=setMix;setMix=(k,v)=>{mix0(k,v);gains();if($('q_'+k))$('q_'+k).value=v};
const quick=el('div');for(const k of ['master','reverb']){const r=el('input',{id:'q_'+k,type:'range',min:0,max:1,step:.01,value:S.mix[k]});r.oninput=()=>setMix(k,+r.value);quick.append(el('label',{},k[0].toUpperCase()+k.slice(1),r))}
const song=el('p',{id:'song'});secs[0].prepend(song);
const lb=el('button',{textContent:'Gravar loop'}),st=el('button',{textContent:'Parar tudo'});lb.onclick=async()=>{await $('recb').onclick();lb.classList.toggle('on',recording)};st.onclick=()=>{$('panic').click();lb.classList.remove('on');stopArp()};
secs[0].append(quick,lb,' ',st);
const info=()=>song.textContent=($('set').selectedIndex>0?$('set').value:'Sem música')+' · '+S.bpm+' BPM';
const draw0=draw;draw=()=>{draw0();info()};
const apply0=apply;apply=async n=>{if(ac){const g=bus.master.gain;g.setTargetAtTime(0,ac.currentTime,.08);await new Promise(r=>setTimeout(r,300))}await apply0(n);if(ac){const g=bus.master.gain;g.cancelScheduledValues(ac.currentTime);g.setValueAtTime(0,ac.currentTime);g.linearRampToValueAtTime(S.mix.master,ac.currentTime+.5)}gains();info()};
const root=()=>drone?drone.n:S.key??0;
const freq=semi=>261.63*2**(semi/12);
for(const [name,off,iv] of [['I',0,[0,4,7]],['IV',5,[0,4,7]],['V',7,[0,4,7]],['vi',9,[0,3,7]]]){const b=el('button',{textContent:'Acorde '+name});b.onclick=async()=>{await init();const stops=iv.map(i=>voice(freq((root()+off)%12+i),S.timbre,.02,.08,bus.pad));setTimeout(()=>stops.forEach(s=>s(.8)),900)};chords.append(b,' ')}
let arp=null;function stopArp(){clearInterval(arp);arp=null;arpB.classList.remove('on')}
arpB.onclick=async()=>{await init();if(arp)return stopArp();let i=0,next=ac.currentTime;arp=setInterval(()=>{while(next<ac.currentTime+.1){const t=next,o=ac.createOscillator();o.type='triangle';o.frequency.value=freq(root()+[0,4,7,12,7,4][i++%6]);o.connect(env(t,.18,.25,bus.pad));o.start(t);o.stop(t+.26);next+=30/S.bpm}},25);arpB.classList.add('on')};
const hist=Array(12).fill(0),MAJ=[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88];
const midi0=midi;midi=e=>{const [s,a,v]=e.data;if((s&240)===144&&v&&!learning&&!S.pads.some(p=>p.note===a)){hist.forEach((x,i)=>hist[i]=x*.95);hist[a%12]++;const sc=NOTES.map((_,k)=>MAJ.reduce((t,w,i)=>t+w*hist[(i+k)%12],0));keyOut.textContent='Tom provável: '+NOTES[sc.indexOf(Math.max(...sc))]+' maior'}midi0(e)};
let hooked=false,an,dest;const init0=init;init=async()=>{await init0();if(hooked)return;hooked=true;an=ac.createAnalyser();bus.master.connect(an);dest=ac.createMediaStreamDestination();bus.master.connect(dest);gains();
 const d=new Float32Array(an.fftSize);setInterval(()=>{an.getFloatTimeDomainData(d);const p=d.reduce((m,x)=>Math.max(m,Math.abs(x)),0);meter.firstChild.style.width=Math.min(100,p*100)+'%';warn.textContent=p>.95?'Atenção: distorção, abaixe o volume':'Nível de saída'},80)};
$('start').onclick=init;
let taps=[];const tap=el('button',{textContent:'Tap tempo'});tap.onclick=()=>{const t=performance.now();taps=taps.filter(x=>t-x<6000);if(taps.length&&t-taps.at(-1)>2000)taps=[];taps.push(t);if(taps.length>1){$('bpm').value=Math.round(60000*(taps.length-1)/(t-taps[0]));$('bpm').onchange({target:$('bpm')});info()}};
let mr=null;const rb=el('button',{textContent:'Gravar áudio'});rb.onclick=async()=>{await init();if(mr){mr.stop();mr=null;rb.classList.remove('on');rb.textContent='Gravar áudio';return}const parts=[],r=new MediaRecorder(dest.stream);r.ondataavailable=e=>parts.push(e.data);r.onstop=()=>{const blob=new Blob(parts,{type:'audio/webm'}),name='padstage-'+Date.now()+'.webm';if(window.Android){const f=new FileReader();f.onload=()=>Android.saveFile(f.result.split(',')[1],name,'audio/webm');f.readAsDataURL(blob)}else el('a',{href:URL.createObjectURL(blob),download:name}).click()};r.start();mr=r;rb.classList.add('on');rb.textContent='Parar e salvar'};
secs[3].append(el('p',{},tap,' ',rb));
const look=load('look')||{color:'#ff8a3d'};
const paint=()=>{document.documentElement.style.setProperty('--a',look.color);if(look.logo){$('logo').src=look.logo;$('logo').hidden=false;document.querySelector('#splash img').src=look.logo}};
document.querySelector('header').prepend(el('img',{id:'logo',hidden:true,alt:'Logo'}));
const col=el('input',{type:'color',value:look.color}),file=el('input',{type:'file',accept:'image/png,image/jpeg'});
col.oninput=()=>{look.color=col.value;store('look',look);paint()};
file.onchange=()=>{const f=file.files[0];if(!f||f.size>500000)return alert('Escolha uma imagem de até 500 KB.');const r=new FileReader();r.onload=()=>{look.logo=r.result;store('look',look);paint()};r.readAsDataURL(f)};
const cfg=el('section',{},el('h2',{textContent:'Ajustes'}),el('label',{},'Cor do tema',col),el('label',{},'Logo da empresa',file),$('help'));document.querySelector('main').append(cfg);
const lockB=el('button',{id:'lock',textContent:'Travar'});lockB.onclick=()=>lockB.textContent=document.body.classList.toggle('locked')?'Destravar':'Travar';document.querySelector('header').append(lockB);
const TABS={Tocar:[secs[0]],Pads:[secs[1]],Mixer:[secs[2]],Músicas:[secs[3],secs[4]],Ajustes:[cfg]};
const nav=el('nav');const show=n=>{[...secs,cfg].forEach(s=>s.hidden=!TABS[n].includes(s));[...nav.children].forEach(b=>b.classList.toggle('on',b.textContent===n))};
for(const n in TABS){const b=el('button',{textContent:n});b.onclick=()=>show(n);nav.append(b)}document.body.append(nav);
$('set').addEventListener('change',info);paint();show('Tocar');info();

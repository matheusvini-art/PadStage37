const TIMBRES={'Piano':[['triangle',1,1],['sine',2,.3],.005,.15],'Piano elétrico':[['sine',1,1],['sine',4,.12],.005,.3],'Órgão':[['sine',1,.7],['sine',2,.5],.02,1],'Strings':[['sawtooth',1,.35],['sawtooth',1.005,.35],.4,1],'Synth lead':[['square',1,.35],['sawtooth',1,.25],.01,.9],'Baixo':[['sawtooth',.5,.5],['sine',.5,.8],.005,.5],'Sinos':[['sine',1,.8],['sine',2.76,.3],.002,.05]};
const DEF=()=>[['Piano',1],['Strings',0],['Órgão',0],['Synth lead',0]].map(([t,v])=>({t,v}));
const layers=()=>S.faders||=DEF();let waiting=null;
function setup(){if(bus.f1)return;bus.bright=ac.createBiquadFilter();bus.bright.type='lowpass';bus.bright.frequency.value=300*60**(S.bright??1);bus.bright.connect(bus.pad);layers().forEach((l,i)=>{bus['f'+(i+1)]=gain(l.v,bus.bright)})}
function keyNote(n,vel){setup();const t=ac.currentTime,f=440*2**((n-69)/12);
 const parts=layers().map((l,i)=>{const [a,b,att,sus]=TIMBRES[l.t],g=gain(0,bus['f'+(i+1)]),lp=ac.createBiquadFilter();lp.type='lowpass';lp.frequency.value=1500+6000*vel;lp.connect(g);
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.22*vel,t+att);g.gain.setTargetAtTime(.22*vel*sus,t+att,.8);
  const os=[a,b].map(([type,mult,lv])=>{const o=ac.createOscillator();o.type=type;o.frequency.value=f*mult;o.connect(gain(lv,lp));o.start();return o});return {g,os}});
 return rel=>{const now=ac.currentTime;parts.forEach(({g,os})=>{g.gain.cancelAndHoldAtTime?g.gain.cancelAndHoldAtTime(now):g.gain.cancelScheduledValues(now);g.gain.setTargetAtTime(0,now,rel/3);os.forEach(o=>o.stop(now+rel*2))})}}
const box=el('section',{},el('h2',{textContent:'Camadas de som · 4 faders'}));box.className='control-surface fader-panel';
const rows=[1,2,3,4].map(n=>{const sel=el('select'),r=el('input',{type:'range',min:0,max:1,step:.01}),learn=el('button',{textContent:'Aprender fader'});
 sel.append(...Object.keys(TIMBRES).map(x=>new Option(x)));
 sel.onchange=()=>{$('panic').click();layers()[n-1].t=sel.value;save()};r.oninput=()=>setMix('f'+n,+r.value);
 learn.onclick=async()=>{await init();if(typeof kwait!=='undefined')kwait=null;if(typeof kwaitCandidate!=='undefined')kwaitCandidate=null;learning=false;target=null;$('learn').classList.remove('on');$('learn').textContent='MIDI Learn';waiting='f'+n;learn.textContent='Mova o fader '+n};
 box.append(el('label',{},'Fader '+n,sel),el('label',{},r,learn));return {sel,r,learn}});
const ch=el('input',{type:'checkbox'});ch.onchange=()=>{S.ch10=ch.checked;save()};
box.append(el('label',{},'Habilitar entrada MIDI dos pads (canal aprendido ou canal 10 padrão)',ch));
const fill=()=>{rows.forEach((o,i)=>{const l=layers()[i];o.sel.value=l.t;o.r.value=l.v;o.learn.textContent='Aprender fader'});ch.checked=!!S.ch10};
const mix1=setMix;setMix=(k,v)=>{if(!/^f[1-4]$/.test(k))return mix1(k,v);const i=k[1]-1;layers()[i].v=v;rows[i].r.value=v;if(bus[k])bus[k].gain.value=v;save()};
const draw1=draw;draw=()=>{draw1();fill();if(bus.f1)layers().forEach((l,i)=>bus['f'+(i+1)].gain.value=l.v)};
const midi1=midi;midi=e=>{const [s,a,v]=e.data;if(waiting&&(s&240)===176){for(const c in S.cc)if(S.cc[c]===waiting)delete S.cc[c];S.cc[a]=waiting;waiting=null;save();fill()}midi1(e)};
const init1=init;init=async()=>{await init1();setup()};$('start').onclick=init;
document.querySelector('main').append(box);TABS.Tocar.push(box);show('Tocar');fill();

const TIMBRES={'Piano':[['triangle',1,1],['sine',2,.3],.005,.15],'Piano elétrico':[['sine',1,1],['sine',4,.12],.005,.3],'Órgão':[['sine',1,.7],['sine',2,.5],.02,1],'Strings':[['sawtooth',1,.35],['sawtooth',1.005,.35],.4,1],'Synth lead':[['square',1,.35],['sawtooth',1,.25],.01,.9],'Baixo':[['sawtooth',.5,.5],['sine',.5,.8],.005,.5],'Sinos':[['sine',1,.8],['sine',2.76,.3],.002,.05]};
const DEF=()=>[['Piano',1],['Strings',0],['Órgão',0],['Synth lead',0]].map(([t,v])=>({t,v}));
const layers=()=>S.faders||=DEF();let waiting=null,waitingCandidate=null;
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
 learn.onclick=async()=>{await init();if(waiting==='f'+n){waiting=null;waitingCandidate=null;fill();$('status').textContent='Aprendizado do fader '+n+' cancelado';return}if(typeof kwait!=='undefined')kwait=null;if(typeof kwaitCandidate!=='undefined')kwaitCandidate=null;if(window.Android){Android.pitchBend(0);Android.aftertouch(0)}learning=false;target=null;$('learn').classList.remove('on');$('learn').textContent='Aprender pads';waiting='f'+n;waitingCandidate=null;fill();$('status').textContent='MIDI Learn: mova o fader físico '+n+' duas vezes para confirmar.'};
 box.append(el('label',{},'Fader '+n,sel),el('label',{},r,learn));return {sel,r,learn}});
const ch=el('input',{type:'checkbox'});ch.onchange=()=>{S.ch10=ch.checked;save()};
box.append(el('label',{},'Habilitar entrada MIDI dos pads (canal aprendido ou canal 10 padrão)',ch));
const fill=()=>{rows.forEach((o,i)=>{
 const l=layers()[i],name='f'+(i+1),mapping=Object.entries(S.cc||{}).find(([,value])=>value===name);
 o.sel.value=l.t;o.r.value=l.v;
 if(waiting===name)o.learn.textContent='Mova o fader '+(i+1);
 else if(mapping){const parts=mapping[0].split(':'),channel=parts.length>1?Number(parts[0]):0,cc=Number(parts[parts.length-1]);o.learn.textContent='CC '+cc+' · CH '+(channel+1)+' ✓'}
 else o.learn.textContent='Aprender fader';
 });ch.checked=!!S.ch10};
const mix1=setMix;setMix=(k,v)=>{if(!/^f[1-4]$/.test(k))return mix1(k,v);const i=k[1]-1;layers()[i].v=v;rows[i].r.value=v;if(bus[k])bus[k].gain.value=v;save()};
const draw1=draw;draw=()=>{draw1();fill();if(bus.f1)layers().forEach((l,i)=>bus['f'+(i+1)].gain.value=l.v);window.__nativeMixSync?.()};
const midi1=midi;
midi=e=>{
 const data=e&&e.data?Array.from(e.data):[];
 const s=(data[0]??0)&255,a=(data[1]??0)&127,v=(data[2]??0)&127;
 if(waiting&&(s&240)===176){
  const channel=s&15,capture=PadStageMidiLearn.observe(waitingCandidate,s,a,v,performance.now());
  waitingCandidate=capture.state;
  if(!capture.accepted){
   $('status').textContent='Fader '+waiting.slice(1)+': CC '+a+' recebido no canal '+(channel+1)+'. Mova mais um pouco para confirmar; nenhum controle será alterado.';
   return;
  }
  const destination=waiting;
  S.cc||={};
  for(const key in S.cc)if(S.cc[key]===destination)delete S.cc[key];
  S.cc[channel+':'+a]=destination;
  if(typeof knobs==='function')knobs().forEach(k=>{if(k.cc===a&&(k.channel??0)===channel){k.cc=null;k.channel=null}});
  S.pads.forEach(p=>{if(p.cc===a&&(p.channel??9)===channel)p.cc=null});
  waiting=null;waitingCandidate=null;save();fill();if(typeof draw==='function')draw();
  $('status').textContent='Fader '+destination.slice(1)+' vinculado ao CC '+a+' · canal '+(channel+1)+' · confirmado';
  return;
 }
 if(waiting){
  if((s&240)===128||((s&240)===144&&v===0)){midi1(e);return}
  waitingCandidate=null;$('status').textContent='Fader '+waiting.slice(1)+': sinal não-CC ignorado. Gire o controle físico para enviar MIDI CC.';return;
 }
 midi1(e);
};
const init1=init;init=async()=>{await init1();setup()};$('start').onclick=init;
document.querySelector('main').append(box);TABS.Tocar.push(box);show('Tocar');fill();

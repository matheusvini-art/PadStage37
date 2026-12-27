const FN={'Nenhuma':null,'Volume master':'master','Volume bateria':'drums','Volume teclado e pads':'pad','Delay':'delay','Reverb':'reverb','Ambiência':'ambiencia','Brilho do teclado':'bright','BPM':'bpm'};
const knobs=()=>S.knobs||=['master','delay','reverb','ambiencia','drums','pad','bright','bpm'].map(f=>({f,cc:null}));
let kwait=null;
const bright=v=>{if(bus.bright)bus.bright.frequency.value=300*60**v};
function turn(f,v){if(!f)return;
 if(f==='bpm'){S.bpm=Math.round(40+v*200);$('bpm').value=S.bpm;if(ac)bus.dtime.delayTime.value=45/S.bpm;info();save()}
 else if(f==='bright'){S.bright=v;bright(v);save()}
 else setMix(f,v)}
const kbox=el('section',{},el('h2',{textContent:'Controles físicos K1 a K8'}));kbox.className='control-surface knobs-panel';
const krows=[...Array(8)].map((_,i)=>{const sel=el('select'),b=el('button'),dial=el('input',{type:'range',min:0,max:1,step:.01,className:'knob-dial','aria-label':'Ajuste K'+(i+1)});dial.oninput=()=>turn(knobs()[i].f,+dial.value);sel.append(...Object.entries(FN).map(([n,f])=>new Option(n,f||'')));
 sel.onchange=()=>{knobs()[i].f=sel.value;save()};
 b.onclick=async()=>{await init();kwait=i;kfill();b.textContent='Gire o K'+(i+1)};
 kbox.append(el('label',{},'K'+(i+1),sel,dial,b));return {sel,b,dial}});
const kfill=()=>krows.forEach((o,i)=>{const k=knobs()[i];o.sel.value=k.f||'';o.dial.value=k.f==='bpm'?Math.max(0,Math.min(1,((S.bpm||90)-40)/200)):k.f==='bright'?(S.bright??1):(S.mix[k.f]??0);o.b.textContent=k.cc===null?'Aprender':'CC '+k.cc+' ✓'});
const draw2=draw;draw=()=>{draw2();kfill();bright(S.bright??1)};
const midi2=midi;midi=e=>{const [s,a,v]=e.data;if((s&240)===176){
 if(kwait!==null){knobs().forEach(k=>{if(k.cc===a)k.cc=null});delete S.cc[a];knobs()[kwait].cc=a;kwait=null;save();kfill();return}
 if(waiting){knobs().forEach(k=>{if(k.cc===a)k.cc=null});kfill()}
 else{const k=knobs().find(k=>k.cc===a);if(k)return turn(k.f,v/127)}}
 midi2(e)};
document.querySelector('main').append(kbox);TABS.Tocar.push(kbox);show('Tocar');kfill();

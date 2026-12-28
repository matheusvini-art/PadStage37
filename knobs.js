const FN={'Nenhuma':null,'Volume master':'master','Volume bateria':'drums','Volume teclado e pads':'pad','Delay':'delay','Reverb':'reverb','Ambiência':'ambiencia','Brilho do teclado':'bright','BPM':'bpm'};
const knobs=()=>S.knobs||=['master','delay','reverb','ambiencia','drums','pad','bright','bpm'].map(f=>({f,cc:null}));
let kwait=null;
const ccMotion=new Map();
const bright=v=>{if(bus.bright)bus.bright.frequency.value=300*60**v};
const knobValue=f=>f==='bpm'?Math.max(0,Math.min(1,((S.bpm||90)-40)/200)):f==='bright'?(S.bright??1):(S.mix[f]??0);
function turn(f,v){if(!f)return;v=Math.max(0,Math.min(1,v));
 if(f==='bpm'){S.bpm=Math.round(40+v*200);$('bpm').value=S.bpm;if(ac&&bus.dtime)bus.dtime.delayTime.value=45/S.bpm;info();save()}
 else if(f==='bright'){S.bright=v;bright(v);save()}
 else if($('m_'+f))setMix(f,v)}
const kbox=el('section',{},el('h2',{textContent:'Controles físicos K1 a K8'}));kbox.className='control-surface knobs-panel';
const krows=[...Array(8)].map((_,i)=>{const sel=el('select'),b=el('button'),dial=el('input',{type:'range',min:0,max:1,step:.01,className:'knob-dial','aria-label':'Ajuste K'+(i+1)});dial.oninput=()=>turn(knobs()[i].f,+dial.value);sel.append(...Object.entries(FN).map(([n,f])=>new Option(n,f||'')));
 sel.onchange=()=>{knobs()[i].f=sel.value;save();kfill()};
 b.onclick=async()=>{try{await init();if(kwait===i){kwait=null;$('learn').textContent='MIDI Learn';$('status').textContent='Aprendizado do K'+(i+1)+' cancelado'}else{kwait=i;waiting=null;learning=false;target=null;$('learn').classList.remove('on');$('learn').textContent='MIDI Learn';$('status').textContent='MIDI Learn: gire somente K'+(i+1)+' no SMK37'}kfill()}catch(e){$('status').textContent='Não foi possível iniciar áudio/MIDI: '+e.message}};
 kbox.append(el('label',{},'K'+(i+1),sel,dial,b));return {sel,b,dial}});
const kfill=()=>krows.forEach((o,i)=>{const k=knobs()[i];o.sel.value=k.f||'';o.dial.value=knobValue(k.f);o.b.textContent=kwait===i?'Gire K'+(i+1)+' agora':k.cc==null?'Aprender':'CC '+k.cc+' ✓'});
const draw2=draw;draw=()=>{draw2();kfill();bright(S.bright??1)};
// The main "Aprender MIDI" action also learns the next unassigned K control.
 // Non-CC messages are swallowed while learning so pitch/aftertouch/note data can never sound.
$('learn').onclick=async()=>{
 if(learning||kwait!==null){learning=false;target=null;kwait=null;$('learn').classList.remove('on');$('learn').textContent='MIDI Learn';kfill();$('status').textContent='MIDI Learn cancelado';return}
 try{
  await init();
  const next=knobs().findIndex(k=>k.cc==null);
  kwait=next<0?0:next;waiting=null;learning=true;target=null;
  $('learn').classList.add('on');$('learn').textContent='Cancelar MIDI Learn';
  $('status').textContent='Gire o controle físico K'+(kwait+1)+' no SMK37 para vinculá-lo ao K'+(kwait+1)+' do aplicativo.';
 }catch(e){kwait=null;learning=false;$('status').textContent='Não foi possível iniciar MIDI Learn: '+e.message}
};
const midi2=midi;
midi=e=>{
 const data=e&&e.data?Array.from(e.data):[];
 const s=(data[0]??0)&255,a=(data[1]??0)&127,v=(data[2]??0)&127;
 // During K learn, swallow all MIDI except CC: note/pitch messages must never reach the synth.
 if(kwait!==null){
  if((s&240)===176){
   const index=kwait;
   knobs().forEach(k=>{if(k.cc===a)k.cc=null});
   delete S.cc[a];knobs()[index].cc=a;kwait=null;ccMotion.delete(a);
   save();learning=false;target=null;$('learn').classList.remove('on');$('learn').textContent='MIDI Learn';kfill();
   $('status').textContent='K'+(index+1)+' vinculado ao CC '+a+' · nenhum som foi disparado';
  }else{
   const kind=({128:'Note Off',144:'Note On',160:'Poly Aftertouch',208:'Aftertouch',224:'Pitch Bend'})[s&240]||'sinal não-CC';
   $('status').textContent='K'+(kwait+1)+' enviou '+kind+'. Nenhum som foi disparado. Configure esse knob para enviar MIDI CC e tente novamente.';
  }
  return;
 }
 if((s&240)===176){
  if(waiting){knobs().forEach(k=>{if(k.cc===a)k.cc=null});kfill()}
  else{
   const index=knobs().findIndex(k=>k.cc===a);
   if(index>=0){
    const k=knobs()[index],old=ccMotion.get(a)||{candidate:0,relative:false};
    const relativeValue=(v===1||v===2||v===126||v===127);
    old.candidate=relativeValue?old.candidate+1:0;
    if(old.candidate>=2)old.relative=true;
    ccMotion.set(a,old);
    const current=knobValue(k.f);
    const next=old.relative?current+(v<=2?v/127:-(128-v)/127):v/127;
    turn(k.f,next);krows[index].dial.value=String(knobValue(k.f));kfill();
   }
  }
 }
 midi2(e);
};
document.querySelector('main').append(kbox);TABS.Tocar.push(kbox);show('Tocar');kfill();

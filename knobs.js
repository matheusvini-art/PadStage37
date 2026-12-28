const FN={'Nenhuma':null,'Volume master':'master','Volume bateria':'drums','Volume teclado e pads':'pad','Delay':'delay','Reverb':'reverb','Ambiência':'ambiencia','Brilho do teclado':'bright','BPM':'bpm'};
const knobs=()=>S.knobs||=['master','delay','reverb','ambiencia','drums','pad','bright','bpm'].map(f=>({f,cc:null,channel:null}));
let kwait=null,kwaitCandidate=null;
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
 b.onclick=async()=>{try{await init();if(kwait===i){kwait=null;kwaitCandidate=null;$('learn').textContent='MIDI Learn';$('status').textContent='Aprendizado do K'+(i+1)+' cancelado'}else{kwait=i;kwaitCandidate=null;waiting=null;learning=false;target=null;$('learn').classList.remove('on');$('learn').textContent='MIDI Learn';$('status').textContent='MIDI Learn: gire somente K'+(i+1)+' no SMK37'}kfill()}catch(e){$('status').textContent='Não foi possível iniciar áudio/MIDI: '+e.message}};
 kbox.append(el('label',{},'K'+(i+1),sel,dial,b));return {sel,b,dial}});
const kfill=()=>krows.forEach((o,i)=>{const k=knobs()[i];o.sel.value=k.f||'';o.dial.value=knobValue(k.f);o.b.textContent=kwait===i?'Gire K'+(i+1)+' agora':k.cc==null?'Aprender':'CC '+k.cc+' · CH '+((k.channel??0)+1)+' ✓'});
const draw2=draw;draw=()=>{draw2();kfill();bright(S.bright??1)};
// The main "Aprender MIDI" action also learns the next unassigned K control.
 // Non-CC messages are swallowed while learning so pitch/aftertouch/note data can never sound.
$('learn').onclick=async()=>{
 if(learning||kwait!==null){learning=false;target=null;kwait=null;kwaitCandidate=null;$('learn').classList.remove('on');$('learn').textContent='MIDI Learn';kfill();$('status').textContent='MIDI Learn cancelado';return}
 try{
  await init();
  const next=knobs().findIndex(k=>k.cc==null);
  kwait=next<0?0:next;kwaitCandidate=null;waiting=null;learning=true;target=null;
  $('learn').classList.add('on');$('learn').textContent='Cancelar MIDI Learn';
  $('status').textContent='Gire o controle físico K'+(kwait+1)+' no SMK37 para vinculá-lo ao K'+(kwait+1)+' do aplicativo.';
 }catch(e){kwait=null;learning=false;$('status').textContent='Não foi possível iniciar MIDI Learn: '+e.message}
};
const midi2=midi;
midi=e=>{
 const data=e&&e.data?Array.from(e.data):[];
 const s=(data[0]??0)&255,a=(data[1]??0)&127,v=(data[2]??0)&127;
 const channel=s&15;
 // During K learn, swallow all MIDI except CC: note/pitch messages must never reach the synth.
 if(kwait!==null){
  if((s&240)===176){
   const capture=PadStageMidiLearn.observe(kwaitCandidate,s,a,v,performance.now());
   kwaitCandidate=capture.state;
   if(!capture.accepted){
    $('status').textContent='K'+(kwait+1)+': sinal CC '+a+' recebido. Gire mais um pouco para confirmar o vínculo; nenhum som será disparado.';
    return;
   }
   const index=kwait,channel=s&15;
   knobs().forEach(k=>{if(k.cc===a&&(k.channel??0)===channel){k.cc=null;k.channel=null}});
   S.cc||={};delete S.cc[a];delete S.cc[channel+':'+a];
   S.pads.forEach(p=>{if(p.cc===a&&(p.channel??9)===channel)p.cc=null});
   knobs()[index].cc=a;knobs()[index].channel=channel;kwait=null;kwaitCandidate=null;ccMotion.delete(channel+':'+a);
   save();learning=false;target=null;$('learn').classList.remove('on');$('learn').textContent='MIDI Learn';kfill();
   $('status').textContent='K'+(index+1)+' vinculado ao CC '+a+' · canal '+(channel+1)+' · nenhum som foi disparado';
  }else{
   kwaitCandidate=null;
   const kind=({128:'Note Off',144:'Note On',160:'Poly Aftertouch',208:'Aftertouch',224:'Pitch Bend'})[s&240]||'sinal não-CC';
   $('status').textContent='K'+(kwait+1)+' enviou '+kind+'. Nenhum som será disparado. Configure o knob para enviar MIDI CC e tente novamente.';
  }
  return;
 }
 if(waiting){midi2(e);return;}
 if((s&240)===176){
  {
   const index=knobs().findIndex(k=>k.cc===a&&(k.channel??0)===(s&15));
   if(index>=0){
    const k=knobs()[index],motionKey=channel+':'+a,old=ccMotion.get(motionKey)||{candidate:0,relative:false};
    const relativeValue=(v===1||v===2||v===126||v===127);
    old.candidate=relativeValue?old.candidate+1:0;
    if(old.candidate>=2)old.relative=true;
    ccMotion.set(motionKey,old);
    const current=knobValue(k.f);
    const next=old.relative?current+(v<=2?v/127:-(128-v)/127):v/127;
    turn(k.f,next);krows[index].dial.value=String(knobValue(k.f));kfill();
   }
  }
 }
 midi2(e);
};
document.querySelector('main').append(kbox);TABS.Tocar.push(kbox);show('Tocar');kfill();

const FN={'Nenhuma':null,'Volume master':'master','Volume bateria':'drums','Volume teclado e pads':'pad','Principal · Fader 1':'f1','Camada 2 · Fader 2':'f2','Camada 3 · Fader 3':'f3','Camada 4 · Fader 4':'f4','Delay':'delay','Reverb':'reverb','Ambiência':'ambiencia','Brilho do teclado':'bright','BPM':'bpm'};
const knobs=()=>{
 const controls=S.knobs||=(['master','delay','reverb','ambiencia','drums','pad','bright','bpm'].map(f=>({f,cc:null,channel:null,source:null,mode:null})));
 controls.forEach(k=>{if(k.source===undefined)k.source=null;if(k.mode===undefined)k.mode=null});
 return controls;
};
let kwait=null,kwaitCandidate=null;
const ccMotion=new Map();
const bright=v=>{if(bus.bright)bus.bright.frequency.value=300*60**v};
const knobValue=f=>f==='bpm'?Math.max(0,Math.min(1,((S.bpm||90)-40)/200)):f==='bright'?(S.bright??1):/^f[1-4]$/.test(f)?(layers()[Number(f[1])-1]?.v??0):(S.mix[f]??0);
function turn(f,v){if(!f)return;v=Math.max(0,Math.min(1,v));
 if(f==='bpm')setBpm(Math.round(40+v*200))
 else if(f==='bright'){S.bright=v;bright(v);save()}
 else if(/^f[1-4]$/.test(f)||$('m_'+f))setMix(f,v)}
const kbox=el('section',{},el('h2',{textContent:'Controles físicos K1 a K8'}));kbox.className='control-surface knobs-panel';
const krows=[...Array(8)].map((_,i)=>{const sel=el('select'),b=el('button'),dial=el('input',{type:'range',min:0,max:1,step:.01,className:'knob-dial','aria-label':'Ajuste K'+(i+1)});dial.oninput=()=>turn(knobs()[i].f,+dial.value);sel.append(...Object.entries(FN).map(([n,f])=>new Option(n,f||'')));
 sel.onchange=()=>{knobs()[i].f=sel.value;save();kfill()};
 b.onclick=async()=>{try{await init();if(kwait===i){kwait=null;kwaitCandidate=null;$('learn').textContent='Aprender pads';$('status').textContent='Aprendizado do K'+(i+1)+' cancelado'}else{if(window.Android){Android.pitchBend(0);Android.aftertouch(0)}kwait=i;kwaitCandidate=null;waiting=null;if(typeof waitingCandidate!=='undefined')waitingCandidate=null;learning=false;target=null;$('learn').classList.remove('on');$('learn').textContent='Aprender pads';$('status').textContent='K'+(i+1)+' aguardando MIDI CC. Configure este encoder como CC no MIDI Suite; Pitch/Aftertouch não podem ser vinculados a volume.'}kfill()}catch(e){$('status').textContent='Não foi possível iniciar áudio/MIDI: '+e.message}};
 kbox.append(el('label',{},'K'+(i+1),sel,dial,b));return {sel,b,dial}});
const kfill=()=>krows.forEach((o,i)=>{const k=knobs()[i];o.sel.value=k.f||'';o.dial.value=knobValue(k.f);o.b.textContent=kwait===i?'Gire K'+(i+1)+' agora':k.cc==null?'Aprender':'CC '+k.cc+' · CH '+((k.channel??0)+1)+' · '+(k.mode==='relative'?'REL':k.mode==='absolute'?'ABS':'AUTO')+' ✓'});
const draw2=draw;draw=()=>{draw2();kfill();bright(S.bright??1)};
// K1-K8 are learned from their own buttons; the main Learn button belongs to pad mapping.
const midi2=midi;
midi=e=>{
 const data=e&&e.data?Array.from(e.data):[];
 const s=(data[0]??0)&255,a=(data[1]??0)&127,v=(data[2]??0)&127;
 const channel=s&15;
 // During K learn, swallow all MIDI except CC: note/pitch messages must never reach the synth.
 if(kwait!==null){
  if((s&240)===128||((s&240)===144&&v===0)){midi2(e);return}
  if((s&240)===176){
   const sourceName=e?.target?.name||e?.target?.id||null;
   const capture=PadStageMidiLearn.observe(kwaitCandidate,s,a,v,performance.now(),1500,sourceName);
   kwaitCandidate=capture.state;
   if(!capture.accepted){
    $('status').textContent='K'+(kwait+1)+': CC '+a+' recebido. Continue girando para confirmar; nenhum som será disparado durante o aprendizado.';
    return;
   }
   const index=kwait,channel=s&15,learnedMode=capture.mode||'absolute';
   knobs().forEach((k,i)=>{if(i!==index&&k.cc===a&&(k.channel??0)===channel&&(!k.source||k.source===sourceName)){k.cc=null;k.channel=null;k.source=null;k.mode=null}});
   S.cc||={};delete S.cc[a];delete S.cc[channel+':'+a];
   S.pads.forEach(p=>{if(p.cc===a&&(p.channel??9)===channel&&(!p.source||p.source===sourceName))p.cc=null});
   Object.assign(knobs()[index],{cc:a,channel,source:sourceName,mode:learnedMode});
   PadStageMidiLearn.armShield?.(sourceName,channel,performance.now(),650);
   if(window.Android){Android.pitchBend(0);Android.aftertouch(0)}
   kwait=null;kwaitCandidate=null;save();learning=false;target=null;$('learn').classList.remove('on');$('learn').textContent='Aprender pads';kfill();
   $('status').textContent='K'+(index+1)+' vinculado ao CC '+a+' · canal '+(channel+1)+' · '+(learnedMode==='relative'?'encoder relativo':'posição absoluta')+' · sem disparar som';
  }else{
   kwaitCandidate=null;
   const kind=({128:'Note Off',144:'Note On',160:'Poly Aftertouch',208:'Aftertouch',224:'Pitch Bend'})[s&240]||'sinal não-CC';
   $('status').textContent='K'+(kwait+1)+' enviou '+kind+'. O áudio foi bloqueado. No MIDI Suite, configure esse encoder para enviar MIDI CC e tente novamente.';
  }
  return;
 }
 if(waiting){midi2(e);return;}
 if((s&240)===176){
  {
   const sourceName=e?.target?.name||e?.target?.id||null;
   const index=knobs().findIndex(k=>k.cc===a&&(k.channel??0)===(s&15)&&(!k.source||k.source===sourceName));
   if(index>=0){
    const k=knobs()[index],delta=({1:.02,2:.04,126:-.02,127:-.04})[v];
    if(k.mode==='relative'){
     if(delta!==undefined)turn(k.f,knobValue(k.f)+delta);
    }else if(k.mode==='absolute'){
     turn(k.f,v/127);
    }else if(delta!==undefined){
     k.mode='relative';save();
    }else{
     k.mode='absolute';save();turn(k.f,v/127);
    }
    krows[index].dial.value=String(knobValue(k.f));kfill();
    return;
   }
  }
 }
 midi2(e);
};
document.querySelector('main').append(kbox);TABS.Tocar.push(kbox);show('Tocar');kfill();

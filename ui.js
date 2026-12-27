const SHORT={master:'Master',drums:'Bateria',pad:'Teclado',delay:'Delay',reverb:'Reverb',ambiencia:'Ambiência',bright:'Brilho',bpm:'BPM'};
const PAD_LABELS={kick:'BUMBO',snare:'CAIXA',clap:'PALMAS',hat:'CHIMBAL FECHADO',open:'CHIMBAL ABERTO',tom:'TOM',ride:'PRATO',808:'808'};
const SOUND_LABELS={kick:'Bumbo',snare:'Caixa',clap:'Palmas',hat:'Chimbal fechado',open:'Chimbal aberto',tom:'Tom',ride:'Prato',808:'808'};
const MIX_LABELS={master:'Master',drums:'Bateria',pad:'Teclado e pads',delay:'Delay',reverb:'Reverb',ambiencia:'Ambiência'};
const decoratePads=()=>{
  const current=S.pads.slice(bank*8,bank*8+8);
  [...$('drums').children].forEach((node,i)=>{
    const pad=current[i];if(!pad)return;
    node.textContent=(PAD_LABELS[pad.sound]&&(pad.name===pad.sound.toUpperCase()||pad.name===pad.sound))?PAD_LABELS[pad.sound]:pad.name;
  });
};
const div=(className,...children)=>el('div',{className},...children);
const action=(label,fn,kind='')=>el('button',{type:'button',textContent:label,className:kind,onclick:fn});
const valueFor=f=>f==='bpm'?Math.max(0,Math.min(1,((S.bpm||90)-40)/200)):f==='bright'?(S.bright??1):f&&S.mix[f]!=null?S.mix[f]:0;
const valueText=f=>f==='bpm'?(S.bpm||90)+' BPM':f==='bright'?Math.round((S.bright??1)*100)+'%':f&&S.mix[f]!=null?Math.round(S.mix[f]*100)+'%':'Sem função';

const trackBar=div('track-bar',
  div('track-identity',el('span',{className:'eyebrow',textContent:'SESSÃO ATUAL'}),$('song')),
  div('track-actions',action('‹',()=>move(-1),'icon-action'),el('span',{id:'quick-bpm',className:'bpm-chip',textContent:(S.bpm||90)+' BPM'}),action('›',()=>move(1),'icon-action'))
);

const knobWidgets=krows.map((control,i)=>{
  const oldLabel=control.sel.parentElement;
  const id=el('span',{className:'knob-id',textContent:'K'+(i+1)});
  const face=div('dial-face',div('dial-pointer'));
  const readout=el('output',{className:'knob-readout',textContent:valueText(knobs()[i].f)});
  control.sel.classList.add('knob-assignment');
  control.b.classList.add('knob-learn');
  control.b.textContent='Aprender';
  control.dial.classList.add('sr-only');
  control.dial.setAttribute('aria-label','Ajuste virtual do controle K'+(i+1));
  const widget=div('knob',id,control.sel,face,readout,control.b,control.dial);
  if(oldLabel&&oldLabel!==widget)oldLabel.remove();

  let startY=0,startValue=0;
  const update=value=>{
    const next=Math.max(0,Math.min(1,value));
    control.dial.value=String(next);
    turn(knobs()[i].f,next);
    refreshKnobs();
  };
  face.onpointerdown=e=>{
    if(e.button!==undefined&&e.button!==0)return;
    startY=e.clientY;
    startValue=valueFor(knobs()[i].f);
    face.setPointerCapture(e.pointerId);
  };
  face.onpointermove=e=>{
    if(face.hasPointerCapture(e.pointerId))update(startValue+(startY-e.clientY)/145);
  };
  face.onpointerup=e=>{if(face.hasPointerCapture(e.pointerId))face.releasePointerCapture(e.pointerId)};
  face.onpointercancel=e=>{if(face.hasPointerCapture(e.pointerId))face.releasePointerCapture(e.pointerId)};
  face.onwheel=e=>{e.preventDefault();update(valueFor(knobs()[i].f)+(e.deltaY<0?.025:-.025))};
  control.dial.addEventListener('input',refreshKnobs);
  widget.setAttribute('aria-label','Controle K'+(i+1));
  return {widget,face,readout,index:i};
});
const dialPanel=div('knob-bank',...knobWidgets.map(x=>x.widget));

const faderPanel=div('fader-bank');
faderPanel.append(div('fader-bank-heading',el('span',{textContent:'CAMADAS'}),el('small',{textContent:'Volume independente'})));
rows.forEach((row,i)=>{
  const oldLabel=row.sel.parentElement;
  const name=el('span',{className:'fader-name',textContent:layers()[i].t});
  const readout=el('output',{className:'fader-value',textContent:Math.round((+row.r.value||0)*100)+'%'});
  row.r.classList.add('vertical-fader');
  row.r.setAttribute('aria-label','Volume da camada '+(i+1));
  row.sel.classList.add('fader-assignment');
  row.learn.classList.add('fader-learn');
  row.learn.textContent='Aprender CC';
  row.r.addEventListener('input',()=>readout.textContent=Math.round((+row.r.value||0)*100)+'%');
  const cell=div('fader-cell',name,row.sel,readout,row.r,row.learn);
  if(oldLabel&&oldLabel!==cell)oldLabel.remove();
  faderPanel.append(cell);
});

const padsSection=secs[0];
padsSection.classList.add('drum-pad-card');
const deck=div('performance-deck',faderPanel,padsSection);
quick.hidden=true;lb.hidden=true;st.hidden=true;
const tools=div('play-tools',
  action('Tap tempo',()=>tap.click()),
  action('Metrônomo',()=>$('metro').click()),
  action('Gravar loop',()=>$('recb').click()),
  action('Parar tudo',()=>$('panic').click(),'danger-action')
);
const play=el('section',{id:'performance-console',className:'play-console'},trackBar,dialPanel,deck,tools);
document.querySelector('main').prepend(play);

function refreshKnobs(){
  knobWidgets.forEach(({face,readout,index})=>{
    const f=knobs()[index].f,v=valueFor(f);
    face.style.setProperty('--rotation',(-135+270*v)+'deg');
    readout.textContent=valueText(f);
    face.setAttribute('aria-label','K'+(index+1)+': '+(SHORT[f]||'Sem função')+', '+valueText(f));
  });
  [...faderPanel.querySelectorAll('.fader-cell')].forEach((node,i)=>{
    const layer=layers()[i];
    node.querySelector('.fader-name').textContent=layer.t;
    node.querySelector('.fader-value').textContent=Math.round((+layer.v||0)*100)+'%';
  });
  $('quick-bpm').textContent=(S.bpm||90)+' BPM';
}
const drawBase=draw;
draw=()=>{drawBase();decoratePads();refreshKnobs()};
setInterval(()=>{if(!play.hidden)refreshKnobs()},180);

const PAGES={
  Tocar:[play],
  Pads:[play,secs[1],box],
  Mixer:[secs[2]],
  Músicas:[secs[3],secs[4]],
  Ajustes:[cfg,diag]
};
const go2=name=>{
  document.querySelectorAll('main>section').forEach(section=>section.hidden=!PAGES[name].includes(section));
  document.body.dataset.page=name;
  [...nav.children].forEach(b=>b.classList.toggle('on',b.textContent===name));
  if(name==='Tocar'||name==='Pads')refreshKnobs();
};
[...nav.children].forEach(b=>b.onclick=()=>go2(b.textContent));
$('bpm').addEventListener('input',refreshKnobs);
$('set').addEventListener('change',refreshKnobs);
window.__padStageNavigate=go2;
go2('Tocar');
fill();kfill();
[...$('es').options].forEach(option=>option.textContent=SOUND_LABELS[option.value]||option.value);
[...$('mix').querySelectorAll('label')].forEach(label=>{
  const input=label.querySelector('input');const key=input&&input.id.slice(2);
  if(key&&MIX_LABELS[key]&&label.firstChild)label.firstChild.nodeValue=MIX_LABELS[key];
});
const openBase=open;
open=i=>{
  const pad=S.pads[i],before=pad&&pad.name;
  if(pad&&PAD_LABELS[pad.sound]&&(before===pad.sound.toUpperCase()||before===pad.sound))pad.name=PAD_LABELS[pad.sound];
  openBase(i);
  if(pad)pad.name=before;
};
decoratePads();refreshKnobs();

$('status').dataset.state='info';
const midiStatusBase=window.__midiStatus;
window.__midiStatus=message=>{
  midiStatusBase?.(message);
  const audio=window.Android?(Android.audioReady()?'Áudio ativo':'Áudio aguardando'):(ac?'Áudio local ativo':'Áudio não iniciado');
  $('status').textContent=message+' · '+audio;
  $('status').dataset.state=/conectado/i.test(message)?'connected':/falha|erro|não foi possível/i.test(message)?'error':'info';
};
const audioErrorBase=window.__audioError;
window.__audioError=message=>{
  audioErrorBase?.(message);
  $('status').textContent='Falha de áudio · '+message;
  $('status').dataset.state='error';
};

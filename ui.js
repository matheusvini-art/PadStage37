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
  div('track-actions',action('‹',()=>move(-1),'icon-action'),action('−',()=>setBpm((S.bpm||90)-1),'bpm-adjust'),el('span',{id:'quick-bpm',className:'bpm-chip',textContent:(S.bpm||90)+' BPM'}),action('+',()=>setBpm((S.bpm||90)+1),'bpm-adjust'),action('›',()=>move(1),'icon-action'))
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
secs[1].classList.add('continuous-pad-card');
padsSection.classList.add('drum-pad-card');
// The original fader scaffold only retains the channel-10 option after its
// controls are moved into the performance deck. Present it as MIDI input setup.
box.classList.add('midi-input-settings');
const midiHeading=box.querySelector('h2');if(midiHeading)midiHeading.textContent='Entrada MIDI';
[...box.querySelectorAll('label')].forEach(label=>{
  if(!label.querySelector('input[type="checkbox"]'))label.remove();
});
const keyboardChannelSelect=el('select',{id:'keyboard-midi-channel','aria-label':'Canal MIDI do teclado'});
for(let channel=0;channel<16;channel++)keyboardChannelSelect.append(new Option('Canal '+(channel+1),String(channel)));
keyboardChannelSelect.value=String(S.keyboardChannel??0);
keyboardChannelSelect.onchange=()=>{S.keyboardChannel=Number(keyboardChannelSelect.value)&15;save()};
box.append(el('label',{className:'keyboard-channel-setting'},'Canal do teclado (padrão: 1)',keyboardChannelSelect));
const deck=div('performance-deck',faderPanel,padsSection);
quick.hidden=true;lb.hidden=true;st.hidden=true;
const LCD_ANIMATION_MODES=[
  {value:0,label:'Pulse'},
  {value:1,label:'Wave'},
  {value:2,label:'Particles'},
  {value:3,label:'Spectrum'},
  {value:4,label:'Aurora'},
  {value:-1,label:'Original'}
];
const readLcdAnimation=()=>{
  try{
    const saved=localStorage.getItem('padstage37.lcdAnimation');
    if(saved===null)return -1;
    const value=Number(saved);
    return Number.isInteger(value)&&value>=-1&&value<=4?value:-1;
  }catch(_){return -1}
};
let selectedLcdAnimation=readLcdAnimation();
window.__padStageSessionState={connected:false,deviceName:'',model:'SMK-37 Pro',firmware:'not-reported',referenceFirmware:'V016'};
const lcdAnimationStatus=el('small',{
  className:'lcd-animation-status',
  textContent:'Aguardando SMK-37 Pro por USB. A LCD permanece sob controle do firmware original.'
});
const lcdAnimationButtons=LCD_ANIMATION_MODES.map(item=>{
  const button=action(item.label,()=>setLcdAnimationPreference(item.value),'lcd-animation-choice');
  button.dataset.mode=String(item.value);
  return button;
});
const lcdAnimationPanel=div('lcd-animation-panel',
  div('lcd-animation-heading',
    div('lcd-animation-title',
      el('span',{className:'eyebrow',textContent:'STOCK FIRMWARE · V016'}),
      el('strong',{textContent:'Sessão PadStage e preferências de animação'}),
      el('small',{textContent:'As cinco animações podem ser pré-selecionadas no app. O firmware Pro V016 ainda não tem uma interface gráfica externa comprovada para aplicá-las à LCD física.'})
    ),
    el('span',{className:'lcd-animation-badge',textContent:'SMK-37 PRO'})
  ),
  div('lcd-animation-options',...lcdAnimationButtons),
  lcdAnimationStatus
);
function paintLcdAnimationPreference(){
  lcdAnimationButtons.forEach(button=>{
    const active=Number(button.dataset.mode)===selectedLcdAnimation;
    button.classList.toggle('on',active);
    button.setAttribute('aria-pressed',String(active));
  });
}
function setLcdAnimationPreference(mode){
  const next=Number(mode);
  if(!Number.isInteger(next)||next < -1||next > 4)return;
  selectedLcdAnimation=next;
  try{localStorage.setItem('padstage37.lcdAnimation',String(next))}catch(_){}
  paintLcdAnimationPreference();
  const session=window.__padStageSessionState||{};
  lcdAnimationStatus.textContent=session.connected
    ?'SMK-37 Pro reconhecido. Preferência salva somente no PadStage; nenhum comando é enviado à LCD física.'
    :'Preferência salva somente no PadStage. Conecte o SMK-37 Pro para iniciar a sessão USB.';
  lcdAnimationStatus.dataset.state=session.connected?'stock-v016-safe':'waiting';
}
let selectedSmkIdentityDeviceId=null;
const lcdIdentityStatus=el('small',{
  className:'lcd-identity-status',
  textContent:'Consulta de identidade ainda não executada. Nenhuma mensagem foi enviada ao teclado.'
});
const lcdIdentityReply=el('pre',{
  className:'lcd-identity-reply',
  textContent:'A resposta SysEx, quando recebida, aparecerá aqui.'
});
const scanSmkButton=action('Buscar SMK-37 Pro',()=>{
  if(!window.Android?.scan){
    lcdIdentityStatus.textContent='Busca USB disponível somente no aplicativo Android.';
    return;
  }
  lcdIdentityStatus.textContent='Atualizando a lista de dispositivos MIDI USB…';
  Android.scan();
},'lcd-identity-scan');
const probeSmkButton=action('Consultar identidade (somente leitura)',()=>{
  if(!Number.isInteger(selectedSmkIdentityDeviceId)){
    lcdIdentityStatus.textContent='Nenhum SMK-37 Pro USB inequívoco foi identificado. Nenhuma mensagem foi enviada.';
    return;
  }
  if(!window.Android?.probeStockIdentity){
    lcdIdentityStatus.textContent='Consulta disponível somente no aplicativo Android.';
    return;
  }
  lcdIdentityStatus.textContent='Preparando consulta SysEx de identidade documentada…';
  Android.probeStockIdentity(selectedSmkIdentityDeviceId);
},'lcd-identity-probe');
probeSmkButton.disabled=true;
const lcdIdentityActions=div('lcd-identity-actions',scanSmkButton,probeSmkButton);
lcdAnimationPanel.append(lcdIdentityActions,lcdIdentityStatus,lcdIdentityReply);

window.__padStageLcdDevices=devices=>{
  const list=Array.isArray(devices)?devices:[];
  const candidates=list.filter(device=>
    device?.smk37ProCandidate===true &&
    device?.usb===true &&
    Number(device?.inputPorts)>0
  );
  const match=candidates.length===1?candidates[0]:null;
  selectedSmkIdentityDeviceId=match?Number(match.id):null;
  const connected=!!match;
  window.__padStageSessionState={
    connected,
    deviceName:connected?String(match.name||'SMK-37 Pro'):'',
    model:'SMK-37 Pro',
    firmware:'not-reported',referenceFirmware:'V016',
    displayProtocol:'unverified-stock-v016',
    midiInputPortNames:connected?(match.inputPortNames||[]):[]
  };
  probeSmkButton.disabled=!connected;
  lcdAnimationStatus.textContent=connected
    ?'SMK-37 Pro candidato identificado por USB. Versão do firmware ainda não confirmada; consulte a identidade.'
    :candidates.length>1
      ?'Mais de um dispositivo SMK-37 Pro aparece por USB. Consulta bloqueada para evitar escolher a porta errada.'
      :'Aguardando SMK-37 Pro por USB. A LCD continua sob controle do firmware original.';
  lcdAnimationStatus.dataset.state=connected?'candidate':'waiting';
  if(!connected){
    lcdIdentityStatus.textContent='Consulta desativada: ainda não há um dispositivo USB Pro único identificado.';
  }else{
    const portNames=(match.inputPortNames||[]).filter(Boolean).join(', ');
    lcdIdentityStatus.textContent='Dispositivo: '+match.name+' · entrada MIDI: '+(portNames||'nome não informado')+'. Firmware: não confirmado.';
  }
  window.dispatchEvent(new Event('padstage-session-change'));
};

window.__padStageProbeStatus=(deviceId,state,detail)=>{
  if(Number(deviceId)!==selectedSmkIdentityDeviceId)return;
  lcdIdentityStatus.textContent=String(detail||state||'');
  lcdIdentityStatus.dataset.state=String(state||'info');
};
window.__padStageIdentityReply=(deviceId,portIndex,bytes)=>{
  if(Number(deviceId)!==selectedSmkIdentityDeviceId)return;
  const data=Array.isArray(bytes)?bytes.map(value=>Number(value)&255):[];
  const hex=data.map(value=>value.toString(16).padStart(2,'0').toUpperCase()).join(' ');
  const parsed=window.PadStageIdentityProtocol
    ?window.PadStageIdentityProtocol.parseIdentitySysEx(data)
    :{valid:false,reason:'decoder-not-loaded'};
  lcdIdentityReply.textContent=
    'Porta MIDI de saída: '+portIndex+'\n'+
    'Bytes recebidos: '+data.length+'\n'+
    'HEX: '+(hex||'(vazio)')+'\n'+
    (parsed.valid
      ?'Identidade decodificada: '+parsed.identity+'\nModelo: '+parsed.model+'\nFirmware: '+parsed.firmware
      :'Resposta SysEx ainda não reconhecida: '+String(parsed.reason||'unknown'));
  const isV016=parsed.valid&&parsed.model==='SMK-37 Pro'&&parsed.firmware==='016';
  lcdIdentityStatus.textContent=isV016
    ?'Resposta recebida: identidade SMK-37 Pro V016 confirmada.'
    :parsed.valid
      ?'Identidade recebida: '+parsed.identity+'. Esta não é uma confirmação de controle gráfico da LCD.'
      :'Resposta SysEx recebida, mas a identidade não pôde ser validada pelo formato stock.';
  lcdIdentityStatus.dataset.state=isV016?'identity-confirmed':parsed.valid?'identity-received':'reply-received';
};
paintLcdAnimationPreference();

const tools=div('play-tools',
  action('Tap tempo',()=>tap.click()),
  action('Metrônomo',()=>$('metro').click()),
  action('Gravar loop',()=>$('recb').click()),
  action('Parar tudo',()=>$('panic').click(),'danger-action')
);
const KEY_ANIMATIONS=[
  {value:'pulse',label:'Pulso'},
  {value:'wave',label:'Onda'},
  {value:'particles',label:'Partículas'},
  {value:'spectrum',label:'Espectro'},
  {value:'aurora',label:'Aurora'}
];
if(!KEY_ANIMATIONS.some(item=>item.value===S.keyAnimation))S.keyAnimation='wave';
const keyAnimationSelect=el('select',{id:'key-animation-select','aria-label':'Animação ao tocar'});
KEY_ANIMATIONS.forEach(item=>keyAnimationSelect.append(new Option(item.label,item.value)));
keyAnimationSelect.value=S.keyAnimation;
const keyFeedback=div('key-feedback',
  div('key-feedback-visual',...Array.from({length:5},()=>el('i',{className:'key-feedback-bar'}))),
  div('key-feedback-copy',el('span',{textContent:'RESPOSTA MIDI'}),el('strong',{textContent:'Toque uma tecla'}),el('small',{textContent:'Aguardando entrada'}))
);
keyFeedback.dataset.animation=S.keyAnimation;
const keyFeedbackTitle=keyFeedback.querySelector('strong');
const keyFeedbackDetail=keyFeedback.querySelector('small');
const activeFeedbackNotes=new Map();
const updateKeyFeedback=(note,velocity,pressed,source='midi')=>{
  note=Number(note);
  if(!Number.isInteger(note)||note<0||note>127)return;
  let sources=activeFeedbackNotes.get(note);
  if(!sources){sources=new Map();activeFeedbackNotes.set(note,sources)}
  if(pressed){sources.delete(source);sources.set(source,Math.max(1,Math.min(127,Number(velocity)||100)))}
  else sources.delete(source);
  if(!sources.size)activeFeedbackNotes.delete(note);
  const entries=[...activeFeedbackNotes.entries()];
  const current=entries.length?entries[entries.length-1]:null;
  keyFeedback.dataset.animation=S.keyAnimation;
  if(!current){
    keyFeedback.classList.remove('is-active');
    keyFeedbackDetail.textContent='Aguardando entrada';
    return;
  }
  const currentNote=current[0],velocities=[...current[1].values()];
  const currentVelocity=velocities[velocities.length-1]||100;
  keyFeedbackTitle.textContent=virtualKeyLabel(currentNote);
  keyFeedbackDetail.textContent='VELOCITY '+currentVelocity+' · MIDI '+currentNote;
  if(pressed){
    keyFeedback.classList.remove('is-active');
    requestAnimationFrame(()=>keyFeedback.classList.add('is-active'));
  }else keyFeedback.classList.add('is-active');
};
keyAnimationSelect.onchange=()=>{
  S.keyAnimation=KEY_ANIMATIONS.some(item=>item.value===keyAnimationSelect.value)?keyAnimationSelect.value:'wave';
  keyFeedback.dataset.animation=S.keyAnimation;
  save();
};
const virtualKeyboardSection=div('virtual-keyboard-section',
  div('virtual-keyboard-heading',
    div('virtual-keyboard-title',el('span',{className:'eyebrow',textContent:'PERFORMANCE INPUT'}),el('strong',{textContent:'Teclado virtual'})),
    el('span',{className:'keyboard-range',textContent:'37 teclas · C3 — C6'}),
    el('span',{id:'physical-key-status',className:'physical-key-status','aria-live':'polite',textContent:'Aguardando teclas do SMK-37'}),
    div('key-animation-picker',el('span',{textContent:'ANIMAÇÃO'}),keyAnimationSelect)
  ),
  keyFeedback,
  div('virtual-keyboard-viewport')
);
const virtualKeyboardKeys=div('virtual-keyboard');
virtualKeyboardSection.querySelector('.virtual-keyboard-viewport').append(virtualKeyboardKeys);
const whiteKeys=[],blackKeys=[];
const activeVirtualSources=new Map(),pendingVirtualSources=new Set();
let keyboardStart=48,keyboardEnd=84;
const keyboardRange=virtualKeyboardSection.querySelector('.keyboard-range');
function virtualKeyboardLayout(start=48,end=start+36){
  const blackNotes=new Set([1,3,6,8,10]);let whiteBefore=0;const result=[];
  for(let note=start;note<=Math.min(127,end);note++){
    const black=blackNotes.has(note%12);
    result.push({note,black,whiteBefore});
    if(!black)whiteBefore++;
  }
  return result;
}
const virtualKeyLabel=note=>NOTES[note%12]+(Math.floor(note/12)-1);
const paintVirtualKey=(note,source,pressed)=>{
  let sources=activeVirtualSources.get(note);
  if(!sources){sources=new Set();activeVirtualSources.set(note,sources)}
  if(pressed)sources.add(source);else sources.delete(source);
  const key=virtualKeyboardKeys.querySelector('[data-note="'+note+'"]');
  if(key){const on=sources.size>0;key.classList.toggle('is-active',on);key.setAttribute('aria-pressed',String(on))}
  if(!sources.size)activeVirtualSources.delete(note);
};
const renderVirtualKeyboard=start=>{
  keyboardStart=Math.max(0,Math.min(91,Math.trunc(Number(start??keyboardStart))));
  keyboardEnd=Math.min(127,keyboardStart+36);
  const layout=virtualKeyboardLayout(keyboardStart,keyboardEnd);
  const whiteCount=layout.filter(key=>!key.black).length;
  const whiteWidth=100/Math.max(1,whiteCount);
  whiteKeys.length=0;blackKeys.length=0;
  const built=[];
  for(const entry of layout){
    const note=entry.note,black=entry.black,label=virtualKeyLabel(note);
    const key=el('button',{type:'button',className:'virtual-key '+(black?'black-key':'white-key'),textContent:black?'':(note%12===0?label:''),'aria-label':'Tocar nota '+label,'aria-pressed':'false'});
    key.dataset.note=String(note);
    if(black){
      key.style.left=(entry.whiteBefore*whiteWidth-whiteWidth*.31)+'%';
      key.style.width=(whiteWidth*.62)+'%';
      blackKeys.push(key);
    }else whiteKeys.push(key);
    key.addEventListener('pointerdown',event=>{
      if(event.button!==undefined&&event.button!==0)return;
      event.preventDefault();pressVirtualKey(note,'pointer-'+event.pointerId,key);
      try{key.setPointerCapture(event.pointerId)}catch{}
    });
    key.addEventListener('pointerup',event=>releaseVirtualKey('pointer-'+event.pointerId));
    key.addEventListener('pointercancel',event=>releaseVirtualKey('pointer-'+event.pointerId));
    key.addEventListener('lostpointercapture',event=>releaseVirtualKey('pointer-'+event.pointerId));
    key.addEventListener('keydown',event=>{
      if((event.key===' '||event.key==='Enter')&&!event.repeat){event.preventDefault();pressVirtualKey(note,'keyboard-'+note,key)}
    });
    key.addEventListener('keyup',event=>{
      if(event.key===' '||event.key==='Enter'){event.preventDefault();releaseVirtualKey('keyboard-'+note)}
    });
    key.addEventListener('blur',()=>releaseVirtualKey('keyboard-'+note));
    built.push(key);
  }
  virtualKeyboardKeys.replaceChildren(...whiteKeys,...blackKeys);
  keyboardRange.textContent='37 teclas · '+virtualKeyLabel(keyboardStart)+' — '+virtualKeyLabel(keyboardEnd);
  for(const [note,sources] of activeVirtualSources){
    const key=virtualKeyboardKeys.querySelector('[data-note="'+note+'"]');
    if(key&&sources.size){key.classList.add('is-active');key.setAttribute('aria-pressed','true')}
  }
};
window.__padStageVirtualKey=(note,source,pressed)=>{
  note=Number(note);
  if(pressed&&(note<keyboardStart||note>keyboardEnd)){
    const octaveStart=Math.floor(note/12)*12;
    renderVirtualKeyboard(Math.max(0,Math.min(91,octaveStart-12)));
  }
  paintVirtualKey(note,String(source),!!pressed);
};
window.__padStageMidiEvent=event=>{
  if(!event||!['noteOn','noteOff'].includes(event.type))return;
  const status=$('physical-key-status');if(!status)return;
  const name=NOTES[Number(event.note)%12]+(Math.floor(Number(event.note)/12)-1);
  status.textContent='SMK-37 · '+name+' · CH '+(Number(event.channel)+1);
  status.dataset.state=event.type==='noteOn'?'active':'idle';
  updateKeyFeedback(event.note,event.velocity,event.type==='noteOn',event.source||'smk-midi');
};
const heldVirtualSources=new Map();
const pressVirtualKey=async(note,source,key)=>{
  if(heldVirtualSources.has(source)||pendingVirtualSources.has(source))return;
  pendingVirtualSources.add(source);
  try{
    await init();
    if(!pendingVirtualSources.has(source))return;
    pendingVirtualSources.delete(source);
    const release=keyNote(note,.84);
    heldVirtualSources.set(source,{note,release,key});
    paintVirtualKey(note,source,true);
    updateKeyFeedback(note,107,true,source);
    const status=$('physical-key-status');if(status){status.textContent='Teclado virtual · '+virtualKeyLabel(note);status.dataset.state='active'}
  }catch(error){pendingVirtualSources.delete(source);console.warn('Falha ao tocar tecla virtual',error)}
};
const releaseVirtualKey=source=>{
  pendingVirtualSources.delete(source);
  const held=heldVirtualSources.get(source);if(!held)return;
  held.release(.12);heldVirtualSources.delete(source);paintVirtualKey(held.note,source,false);updateKeyFeedback(held.note,0,false,source);
};
window.__padStageReleaseVirtualKeys=()=>{
  pendingVirtualSources.clear();
  for(const source of [...heldVirtualSources.keys()])releaseVirtualKey(source);
};
renderVirtualKeyboard(48);
const play=el('section',{id:'performance-console',className:'play-console'},trackBar,lcdAnimationPanel,virtualKeyboardSection,dialPanel,deck,tools);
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
  keyboardChannelSelect.value=String(S.keyboardChannel??0);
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
const pageMeta={
  Tocar:['Performance','Controle principal · camadas, K1–K8 e pads.'],
  Pads:['Pads e disparos','Bancos, timbres contínuos e mapeamento MIDI.'],
  Mixer:['Mixer de palco','Níveis, efeitos e monitoramento do sinal.'],
  Músicas:['Repertório','Músicas, sets, anotações e cópias de segurança.'],
  Ajustes:['Configurações','Som, teclado, diagnóstico e preferências.']
};
const pageContext=div('page-context',
  div('page-context-copy',el('span',{className:'eyebrow',textContent:'PADSTAGE 37  /  STAGE WORKSPACE'}),
    el('h2',{id:'page-title',textContent:'Performance'}),
    el('p',{id:'page-description',textContent:'Controle principal · camadas, K1–K8 e pads.'})),
  div('page-context-right',el('span',{className:'workspace-live'},el('i'),el('b',{textContent:'LOCAL'})),el('span',{id:'workspace-clock',textContent:'--:--'}))
);
document.querySelector('main').prepend(pageContext);

// Companion stage display inside the app. This mirrors live app state; it does not write to the SMK-37 hardware LCD.
const deviceMiniDisplay=div('device-mini-display',
  div('device-mini-top',el('span',{textContent:'PADSTAGE DISPLAY'}),el('b',{id:'device-mini-link',textContent:'AGUARDANDO'})),
  el('strong',{id:'device-mini-scene',textContent:'SEM SET'}),
  div('device-mini-bottom',el('span',{id:'device-mini-bpm',textContent:(S.bpm||90)+' BPM'}),el('span',{id:'device-mini-level',textContent:'MASTER '+Math.round((S.mix.master||0)*100)+'%'})),
  el('small',{id:'device-mini-control',textContent:'CONTROLES PRONTOS'})
);
pageContext.querySelector('.page-context-right').append(deviceMiniDisplay);
const refreshDeviceMiniDisplay=()=>{
  const session=window.__padStageSessionState||{};
  const connected=!!session.connected;
  $('device-mini-link').textContent=connected?'SMK LINK':'STANDBY';
  $('device-mini-link').dataset.state=connected?'connected':'idle';
  $('device-mini-scene').textContent=$('set').value||'LIVE SESSION';
  $('device-mini-bpm').textContent=(S.bpm||90)+' BPM';
  $('device-mini-level').textContent='MASTER '+Math.round((S.mix.master||0)*100)+'%';
  const learningKnob=typeof kwait!=='undefined'&&kwait!==null?'APRENDENDO K'+(kwait+1):'K1–K8 · '+knobs().map(k=>k.cc==null?'—':'CC'+k.cc).join(' ');
  $('device-mini-control').textContent=learningKnob;
};
window.addEventListener('padstage-session-change',refreshDeviceMiniDisplay);
setInterval(refreshDeviceMiniDisplay,350);

const svgNs='http://www.w3.org/2000/svg';
const navPaths={
  Tocar:'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z',
  Pads:'M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z',
  Mixer:'M4 6h16 M4 12h16 M4 18h16 M8 3v6 M16 9v6 M10 15v6',
  Músicas:'M9 18V5l12-2v13 M9 18a3 3 0 1 1-3-3c1.66 0 3 1.34 3 3z M21 16a3 3 0 1 1-3-3c1.66 0 3 1.34 3 3z',
  Ajustes:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M4 12h2 M18 12h2 M12 4v2 M12 18v2 M6.3 6.3l1.4 1.4 M16.3 16.3l1.4 1.4 M17.7 6.3l-1.4 1.4 M7.7 16.3l-1.4 1.4'
};
[...nav.children].forEach(button=>{
  const name=button.textContent.trim();
  const svg=document.createElementNS(svgNs,'svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');
  svg.setAttribute('stroke-width','1.7');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');
  const path=document.createElementNS(svgNs,'path');path.setAttribute('d',navPaths[name]||'M5 12h14');svg.append(path);
  button.replaceChildren(svg,el('span',{textContent:name}));
  button.dataset.page=name;button.setAttribute('aria-label',name);button.setAttribute('title',name);
});
nav.setAttribute('aria-label','Navegação principal');
const headerActions=document.querySelector('.header-actions');
const audioChip=el('span',{id:'audio-state',className:'audio-state','aria-live':'polite'},el('i'),el('span',{textContent:'ÁUDIO OFF'}));
const midiLabel=el('span',{className:'status-label',textContent:'MIDI'});
headerActions.insertBefore(midiLabel,$('status'));
headerActions.insertBefore(audioChip,$('out'));
const refreshAudioState=()=>{
  let ready=false,route='';
  try{
    ready=!!(window.Android&&Android.audioReady());
    if(window.Android&&Android.routedOutputName)route=Android.routedOutputName()||'';
    if(!window.Android)ready=!!(ac&&ac.state==='running');
  }catch(_){}
  audioChip.dataset.state=ready?'ready':'off';
  audioChip.querySelector('span').textContent=ready?(route&&/usb|smk/i.test(route)?'USB AUDIO':'ÁUDIO ON'):'ÁUDIO OFF';
};
setInterval(()=>{
  const now=new Date();$('workspace-clock').textContent=now.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
  refreshAudioState();
},1200);
const go2=name=>{
  document.querySelectorAll('main>section').forEach(section=>section.hidden=!PAGES[name].includes(section));
  document.body.dataset.page=name;
  [...nav.children].forEach(b=>{
    const active=b.dataset.page===name;b.classList.toggle('on',active);
    if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
  });
  const meta=pageMeta[name]||pageMeta.Tocar;
  $('page-title').textContent=meta[0];$('page-description').textContent=meta[1];
  pageContext.dataset.page=name;
  if(name==='Tocar'||name==='Pads')refreshKnobs();
  refreshAudioState();
};
[...nav.children].forEach(b=>b.onclick=()=>go2(b.dataset.page));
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
// Stage shortcuts and explicit live controls.
tools.append(action('Modo palco',()=>$('stage').click(),'stage-action'));
tools.append(action('Editar pads',()=>$('edit').click(),'utility-action'));
tools.append(action('Aprender MIDI',()=>$('learn').click(),'utility-action'));
$('status').setAttribute('aria-label','Estado da conexão MIDI');
$('status').dataset.state='info';
$('start').textContent='Iniciar áudio';
$('lock').setAttribute('aria-label','Bloquear controles de edição');
$('lock').title='Bloqueio de controles para uso ao vivo';

// Visual performance preferences: CSS-only effects stay off the audio/MIDI execution path.
const padVisualPrefs=load('padVisualPrefs')||{mode:'aurora',intro:true};
const visualMode=el('select',{id:'pad-visual-mode','aria-label':'Animação dos drum pads'});
[['aurora','Aurora fluida'],['pulse','Pulso de cor'],['spectrum','Espectro'],['off','Sem animação']].forEach(([value,label])=>visualMode.append(new Option(label,value)));
visualMode.value=padVisualPrefs.mode||'aurora';
const visualIntro=el('input',{type:'checkbox',checked:padVisualPrefs.intro!==false,'aria-label':'Animar pads ao abrir o aplicativo'});
const visualCard=el('section',{className:'visual-settings-card'},el('h2',{textContent:'Animações de palco'}),el('label',{},'Estilo dos drum pads',visualMode),el('label',{},visualIntro,'Animação de entrada ao abrir o aplicativo'),el('p',{className:'visual-settings-note',textContent:'Os efeitos são exclusivamente visuais e independentes do áudio e da entrada MIDI.'}));
const applyPadVisualPrefs=()=>{
  document.documentElement.dataset.padVisual=padVisualPrefs.mode||'aurora';
  document.body.classList.remove('padstage-intro');
  if(padVisualPrefs.intro!==false&&!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){
    requestAnimationFrame(()=>{document.body.classList.add('padstage-intro');setTimeout(()=>document.body.classList.remove('padstage-intro'),1600)});
  }
};
visualMode.onchange=()=>{padVisualPrefs.mode=visualMode.value;store('padVisualPrefs',padVisualPrefs);applyPadVisualPrefs()};
visualIntro.onchange=()=>{padVisualPrefs.intro=visualIntro.checked;store('padVisualPrefs',padVisualPrefs);applyPadVisualPrefs()};
cfg.append(visualCard);
applyPadVisualPrefs();
window.__padStageNavigate=go2;

/* Opt-in raw MIDI monitor: supports protocol discovery without changing the audio path. */
const midiCaptureLabel=el('select',{'aria-label':'Controle que será testado'});
[
  ['Teclas (37)','Teclas (37)'],
  ['Pads 1–16','Pads 1–16'],
  ['Pads 17–32','Pad Bank 17–32'],
  ['Knobs K1–K8','Knobs K1–K8'],
  ['Knobs K9–K16','Knobs K9–K16'],
  ['Faders F1–F4','Faders F1–F4'],
  ['Faders F5–F8','Faders F5–F8'],
  ['Pitch / Mod','Pitch / Mod'],
  ['Pedal','Pedal'],
  ['Botões físicos','Botões físicos'],
  ['ARP / Note Repeat / Scale / Chord','ARP / Note Repeat / Scale / Chord'],
  ['Patch / PARA / FX / SEQ','Patch / PARA / FX / SEQ'],
  ['Outro','Outro']
].forEach(([value,label])=>midiCaptureLabel.append(new Option(label,value)));
const midiCaptureState=el('p',{className:'midi-capture-state','aria-live':'polite',textContent:'Captura desligada · nenhum evento está sendo registrado.'});
const midiCaptureLog=el('pre',{className:'midi-capture-log',textContent:'Conecte o SMK-37 Pro, escolha um grupo e inicie uma captura.'});
const midiCaptureCard=el('section',{className:'midi-capture-card'},
  el('h2',{textContent:'Monitor MIDI do SMK-37 Pro'}),
  el('p',{textContent:'Ferramenta de diagnóstico. Registra bytes MIDI brutos somente enquanto a captura estiver ligada; não altera notas, volumes nem o caminho de áudio. Capture um grupo de controles por vez.'}),
  el('label',{},'Grupo em teste',midiCaptureLabel),
  el('div',{className:'midi-capture-actions'},
    action('Iniciar captura',()=>{window.PadStageMidiMonitor?.start(midiCaptureLabel.value);refreshMidiCapture()}),
    action('Finalizar',()=>{window.PadStageMidiMonitor?.stop();refreshMidiCapture()}),
    action('Exportar JSON',()=>exportMidiCapture()),
    action('Limpar',()=>{window.PadStageMidiMonitor?.clear();refreshMidiCapture()})
  ),
  midiCaptureState,
  midiCaptureLog
);
function refreshMidiCapture(){
  const monitor=window.PadStageMidiMonitor;
  if(!monitor){midiCaptureState.textContent='Monitor MIDI indisponível nesta versão.';return}
  monitor.setLabel(midiCaptureLabel.value);
  const state=monitor.status(),snapshot=monitor.snapshot();
  midiCaptureState.textContent=(state.active?'CAPTURANDO':'Captura parada')+
    ' · '+state.count+' eventos'+
    (state.droppedEvents?' · '+state.droppedEvents+' eventos antigos descartados':'')+
    ' · '+(state.durationMs/1000).toFixed(1)+' s';
  const rows=snapshot.events.slice(-18).map((event,index)=>{
    const hex=event.bytes.map(value=>value.toString(16).padStart(2,'0').toUpperCase()).join(' ');
    return (snapshot.events.length- Math.min(18,snapshot.events.length)+index+1)+
      '  +'+event.elapsedMs+' ms  '+event.captureLabel+'  '+event.sourceName+
      '  '+event.kind+(event.channel?' CH'+event.channel:'')+'  ['+hex+']';
  });
  midiCaptureLog.textContent=rows.length?rows.join('\n'):'Nenhum evento capturado ainda.';
}
function exportMidiCapture(){
  const monitor=window.PadStageMidiMonitor;
  if(!monitor){alert('Monitor MIDI indisponível.');return}
  const snapshot=monitor.snapshot();
  if(!snapshot.eventCount){alert('Ainda não há eventos para exportar.');return}
  const json=JSON.stringify(snapshot,null,2);
  const filename='padstage-smk37-midi-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';
  if(window.Android&&typeof Android.saveFile==='function'){
    const bytes=new TextEncoder().encode(json);let binary='';
    for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,Math.min(bytes.length,i+0x8000)));
    Android.saveFile(btoa(binary),filename,'application/json');
    return;
  }
  const url=URL.createObjectURL(new Blob([json],{type:'application/json'}));
  const link=el('a',{href:url,download:filename});document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
midiCaptureLabel.onchange=refreshMidiCapture;
cfg.append(midiCaptureCard);
setInterval(refreshMidiCapture,350);
refreshMidiCapture();

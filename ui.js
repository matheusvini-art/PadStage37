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
secs[1].classList.add('continuous-pad-card');
padsSection.classList.add('drum-pad-card');
// The original fader scaffold only retains the channel-10 option after its
// controls are moved into the performance deck. Present it as MIDI input setup.
box.classList.add('midi-input-settings');
const midiHeading=box.querySelector('h2');if(midiHeading)midiHeading.textContent='Entrada MIDI';
[...box.querySelectorAll('label')].forEach(label=>{
  if(!label.querySelector('input[type="checkbox"]'))label.remove();
});
const deck=div('performance-deck',faderPanel,padsSection);
quick.hidden=true;lb.hidden=true;st.hidden=true;
const executionActions=div('play-tools-group',
  div('play-tools-heading',el('span',{className:'eyebrow',textContent:'EXECUÇÃO'})),
  div('play-tools-actions',
    action('Tap tempo',()=>tap.click()),
    action('Metrônomo',()=>$('metro').click()),
    action('Gravar loop',()=>$('recb').click()),
    action('Parar tudo',()=>$('panic').click(),'danger-action')
  )
);
const stageActions=div('play-tools-group',
  div('play-tools-heading',el('span',{className:'eyebrow',textContent:'CONTROLES DE PALCO'})),
  div('play-tools-actions',
    action('Modo palco',()=>$('stage').click(),'stage-action'),
    action('Editar pads',()=>$('edit').click(),'utility-action'),
    action('MIDI Learn',()=>$('learn').click(),'utility-action')
  )
);
const tools=div('play-tools',executionActions,stageActions);
const virtualKeyboardSection=div('virtual-keyboard-section',
  div('virtual-keyboard-heading',
    div('virtual-keyboard-title',el('span',{className:'eyebrow',textContent:'PERFORMANCE INPUT'}),el('strong',{textContent:'Teclado virtual'})),
    el('span',{className:'keyboard-range',textContent:'37 teclas · C3 — C6'})
  ),
  div('virtual-keyboard-viewport')
);
const virtualKeyboardKeys=div('virtual-keyboard');
virtualKeyboardSection.querySelector('.virtual-keyboard-viewport').append(virtualKeyboardKeys);
const whiteKeys=[],blackKeys=[];
const activeVirtualSources=new Map(),pendingVirtualSources=new Set();
function virtualKeyboardLayout(start=48,end=84){
  const blackNotes=new Set([1,3,6,8,10]);let whiteBefore=0;const result=[];
  for(let note=start;note<=end;note++){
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
window.__padStageVirtualKey=(note,source,pressed)=>paintVirtualKey(Number(note),String(source),!!pressed);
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
  }catch(error){pendingVirtualSources.delete(source);console.warn('Falha ao tocar tecla virtual',error)}
};
const releaseVirtualKey=source=>{
  pendingVirtualSources.delete(source);
  const held=heldVirtualSources.get(source);if(!held)return;
  held.release(.12);heldVirtualSources.delete(source);paintVirtualKey(held.note,source,false);
};
for(const layout of virtualKeyboardLayout()){
  const note=layout.note,black=layout.black,label=virtualKeyLabel(note);
  const key=el('button',{type:'button',className:'virtual-key '+(black?'black-key':'white-key'),textContent:black?'':label, 'aria-label':'Tocar nota '+label,'aria-pressed':'false'});
  key.dataset.note=String(note);
  if(black){const whiteWidth=100/22;key.style.left=(layout.whiteBefore*whiteWidth-whiteWidth*.31)+'%';key.style.width=(whiteWidth*.62)+'%';blackKeys.push(key)}
  else{whiteKeys.push(key)}
  key.addEventListener('pointerdown',event=>{if(event.button!==undefined&&event.button!==0)return;event.preventDefault();pressVirtualKey(note,'pointer-'+event.pointerId,key);try{key.setPointerCapture(event.pointerId)}catch{}});
  key.addEventListener('pointerup',event=>releaseVirtualKey('pointer-'+event.pointerId));
  key.addEventListener('pointercancel',event=>releaseVirtualKey('pointer-'+event.pointerId));
  key.addEventListener('lostpointercapture',event=>releaseVirtualKey('pointer-'+event.pointerId));
  key.addEventListener('keydown',event=>{if((event.key===' '||event.key==='Enter')&&!event.repeat){event.preventDefault();pressVirtualKey(note,'keyboard-'+note,key)}});
  key.addEventListener('keyup',event=>{if(event.key===' '||event.key==='Enter'){event.preventDefault();releaseVirtualKey('keyboard-'+note)}});
  key.addEventListener('blur',()=>releaseVirtualKey('keyboard-'+note));
}
virtualKeyboardKeys.append(...whiteKeys,...blackKeys);
const play=el('section',{id:'performance-console',className:'play-console'},trackBar,virtualKeyboardSection,dialPanel,deck,tools);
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
const pageMeta={
  Tocar:['Performance','Instrumentos, camadas e controles de palco em um só lugar.'],
  Pads:['Pads de performance','Dispare sons, organize bancos e configure seus controles MIDI.'],
  Mixer:['Mixer de palco','Ajuste níveis, monitore o sinal e controle Mute e Solo.'],
  Músicas:['Repertório','Organize músicas, sets, anotações e cópias de segurança.'],
  Ajustes:['Preferências','Configure áudio, MIDI, aparência e comportamento do aplicativo.']
};
const UI_PREFERENCES_KEY='padstage-ui-preferences';
const uiPreferences=load(UI_PREFERENCES_KEY)||{};
const validOrientations=new Set(['auto','portrait','landscape']);
const orientationSelect=el('select',{id:'orientation-mode','aria-label':'Orientação da tela'});
orientationSelect.append(
  new Option('Automática','auto'),
  new Option('Vertical','portrait'),
  new Option('Horizontal','landscape')
);
const orientationDescription=el('p',{className:'orientation-description',textContent:'Automática acompanha a rotação permitida pelo aparelho. Vertical e Horizontal fixam a posição até você alterar esta opção.'});
const orientationCard=div('orientation-settings-card',
  div('orientation-settings-copy',
    el('span',{className:'eyebrow',textContent:'EXIBIÇÃO'}),
    el('h3',{textContent:'Orientação da tela'}),
    orientationDescription
  ),
  orientationSelect
);
cfg.append(orientationCard);
const applyOrientationMode=mode=>{
  const selected=validOrientations.has(mode)?mode:'auto';
  orientationSelect.value=selected;
  document.body.dataset.orientationPreference=selected;
  try{
    if(window.Android&&typeof window.Android.setOrientation==='function'){
      window.Android.setOrientation(selected);
    }
  }catch(error){
    console.warn('Não foi possível aplicar a orientação da tela',error);
  }
};
applyOrientationMode(uiPreferences.orientation||'auto');
orientationSelect.addEventListener('change',()=>{
  uiPreferences.orientation=validOrientations.has(orientationSelect.value)?orientationSelect.value:'auto';
  store(UI_PREFERENCES_KEY,uiPreferences);
  applyOrientationMode(uiPreferences.orientation);
});

const pageContext=div('page-context',
  div('page-context-copy',el('span',{className:'eyebrow',textContent:'PADSTAGE 37  /  STAGE WORKSPACE'}),
    el('h2',{id:'page-title',textContent:'Performance'}),
    el('p',{id:'page-description',textContent:'Controle principal · camadas, K1–K8 e pads.'})),
  div('page-context-right',el('span',{className:'workspace-live'},el('i'),el('b',{textContent:'LOCAL'})),el('span',{id:'workspace-clock',textContent:'--:--'}))
);
document.querySelector('main').prepend(pageContext);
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
let audioErrorMessage='';
headerActions.insertBefore(midiLabel,$('status'));
headerActions.insertBefore(audioChip,$('out'));
const refreshAudioState=()=>{
  let ready=false,route='';
  try{
    ready=!!(window.Android&&Android.audioReady());
    if(window.Android&&Android.routedOutputName)route=Android.routedOutputName()||'';
    if(!window.Android)ready=!!(ac&&ac.state==='running');
  }catch(_){}
  if (ready) audioErrorMessage='';
  if (audioErrorMessage) {
    audioChip.dataset.state='error';
    audioChip.querySelector('span').textContent='FALHA DE ÁUDIO';
    audioChip.title=audioErrorMessage;
    audioChip.setAttribute('aria-label','Falha de áudio: '+audioErrorMessage);
    return;
  }
  audioChip.dataset.state=ready?'ready':'off';
  audioChip.querySelector('span').textContent=ready?(route&&/usb|smk/i.test(route)?'USB AUDIO':'ÁUDIO ON'):'ÁUDIO OFF';
  audioChip.title=route?'Saída de áudio ativa: '+route:(ready?'Motor de áudio ativo':'Motor de áudio desligado');
  audioChip.setAttribute('aria-label',audioChip.title);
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

let midiStatusMessage='Aguardando controlador MIDI';
$('status').textContent=midiStatusMessage;
$('status').dataset.state='info';
const midiStatusBase=window.__midiStatus;
window.__midiStatus=message=>{
  midiStatusBase?.(message);
  midiStatusMessage=String(message||'Aguardando controlador MIDI');
  $('status').textContent=midiStatusMessage;
  $('status').dataset.state=/conectado/i.test(midiStatusMessage)?'connected':/falha|erro|não foi possível|indisponível/i.test(midiStatusMessage)?'error':'info';
};
const audioErrorBase=window.__audioError;
window.__audioError=message=>{
  audioErrorBase?.(message);
  audioErrorMessage=String(message||'Não foi possível iniciar o áudio.');
  $('status').textContent=midiStatusMessage;
  $('status').dataset.state=/conectado/i.test(midiStatusMessage)?'connected':/indisponível/i.test(midiStatusMessage)?'error':'info';
  refreshAudioState();
};
// Performance actions are grouped by task in the console.
$('status').setAttribute('aria-label','Estado da conexão MIDI');
$('status').dataset.state='info';
$('start').textContent='Iniciar áudio';
$('lock').setAttribute('aria-label','Bloquear controles de edição');
$('lock').title='Bloqueio de controles para uso ao vivo';
window.__padStageNavigate=go2;


/* PadStage 37 — hierarchy-first workspace. Reorganizes existing controls only. */
setTimeout(() => {
  try {
    const main = document.querySelector('#main-content');
    const section = (className, title, description, ...children) => {
      const header = div('task-panel-heading',
        el('span', { className: 'task-panel-kicker', textContent: title }),
        description ? el('p', { className: 'task-panel-description', textContent: description }) : null
      );
      return div('task-panel ' + (className || ''), header, ...children.filter(Boolean));
    };

    const normalizeFieldLabel = label => {
      if (!label) return;
      const captionNode = [...label.childNodes].find(node =>
        node.nodeType === Node.TEXT_NODE && node.textContent.trim()
      );
      if (captionNode) {
        const caption = el('span', {
          className: 'field-caption',
          textContent: captionNode.textContent.trim()
        });
        label.replaceChild(caption, captionNode);
      }
      label.classList.add('settings-field');
    };

    /* Separate the two signal directions and their actions. */
    const headerActionsNode = document.querySelector('.header-actions');
    const lockButton = $('lock');
    const statusNode = $('status');
    const outputNode = $('out');
    const startButton = $('start');
    const audioNode = $('audio-state');
    const oldMidiLabel = headerActionsNode?.querySelector('.status-label');
    oldMidiLabel?.remove();

    const inputCard = div('connection-card connection-midi',
      div('connection-card-heading',
        el('span', { className: 'connection-card-kicker', textContent: 'ENTRADA' }),
        el('strong', { textContent: 'MIDI · controlador' })
      ),
      statusNode,
      el('p', { className: 'connection-card-hint', textContent: 'Sinal recebido do teclado conectado por USB.' })
    );
    const outputCard = div('connection-card connection-audio',
      div('connection-card-heading',
        el('span', { className: 'connection-card-kicker', textContent: 'SAÍDA' }),
        el('strong', { textContent: 'Áudio do dispositivo' })
      ),
      audioNode,
      outputNode,
      el('p', { className: 'connection-card-hint', textContent: 'A seleção de outras saídas aparece quando o sistema as disponibiliza.' })
    );
    const connectionActions = div('connection-actions', startButton, lockButton);
    const connectionPanel = div('connection-panel', inputCard, outputCard, connectionActions);
    headerActionsNode?.remove();
    /* lockButton is already attached to connectionActions above; keep it visible. */
    main.insertBefore(connectionPanel, pageContext.nextSibling);

    /* Give pad-bank actions a dedicated toolbar instead of squeezing them into the title. */
    const padHeading = secs[0].querySelector('h2');
    const padToolbar = div('pad-management-toolbar', $('bank'), $('learn'), $('edit'));
    $('learn').textContent = 'Aprender MIDI';
    $('edit').textContent = 'Editar pads';
    padHeading.after(padToolbar);

    /* Move the continuous-pad timbre selector into a properly labeled field. */
    const continuousHeading = secs[1].querySelector('h2');
    const timbreField = el('label', { className: 'field-label', htmlFor: 'timbre' },
      el('span', { textContent: 'Timbre' }), $('timbre')
    );
    continuousHeading.after(timbreField);

    /* Mixer: channels, performance actions and output monitoring are separate groups. */
    const mixerTitle = secs[2].querySelector('h2');
    const channelNames = [...$('mix').querySelectorAll('label')];
    const updateMixerReadouts = () => {
      channelNames.forEach(label => {
        const input = label.querySelector('input[type="range"]');
        const value = label.querySelector('output');
        if (input && value) value.textContent = Math.round((Number(input.value) || 0) * 100) + '%';
      });
    };
    channelNames.forEach(label => {
      const input = label.querySelector('input[type="range"]');
      if (!input) return;
      const key = input.id.replace(/^m_/, '');
      const name = MIX_LABELS[key] || label.textContent.trim();
      const title = el('span', { className: 'mixer-channel-name', textContent: name });
      const readout = el('output', { className: 'mixer-channel-value', textContent: '0%' });
      label.className = 'mixer-channel';
      label.replaceChildren(title, input, readout);
      input.setAttribute('aria-label', name);
      input.addEventListener('input', updateMixerReadouts);
    });
    const mixerChannels = section('mixer-channels-panel', 'CANAIS DE VOLUME', 'Ajuste cada parte da mixagem.',
      $('mix')
    );
    const channelButtons = [...chan.querySelectorAll('button')];
    if (channelButtons.length >= 4) {
      channelButtons[0].textContent = 'Silenciar bateria';
      channelButtons[1].textContent = 'Solo bateria';
      channelButtons[2].textContent = 'Silenciar teclado';
      channelButtons[3].textContent = 'Solo teclado';
      chan.replaceChildren(
        div('mixer-action-pair', channelButtons[0], channelButtons[1]),
        div('mixer-action-pair', channelButtons[2], channelButtons[3])
      );
    }
    const mixerActions = section('mixer-actions-panel', 'MUTE E SOLO', 'Controles rápidos por grupo.',
      chan
    );
    const mixerOutput = section('mixer-output-panel', 'MONITOR DE SAÍDA', 'Acompanhe o nível geral e evite distorção.',
      warn, meter
    );
    secs[2].replaceChildren(mixerTitle, div('mixer-workspace', mixerChannels, mixerActions, mixerOutput));
    updateMixerReadouts();
    const setMixBaseForReadout = setMix;
    setMix = (key, value) => { setMixBaseForReadout(key, value); updateMixerReadouts(); };
    const drawBaseForReadout = draw;
    draw = (...args) => { const result = drawBaseForReadout(...args); updateMixerReadouts(); return result; };

    /* Session page: tempo, set selection, recording and emergency stop are explicit groups. */
    secs[3].classList.add('session-management-card');
    const sessionTitle = secs[3].querySelector('h2');
    const bpmLabel = $('bpm').closest('label');
    bpmLabel.classList.add('field-label');
    normalizeFieldLabel(bpmLabel);
    const tempoPanel = section('session-panel tempo-panel', 'ANDAMENTO', 'Defina o BPM da música.',
      bpmLabel,
      div('session-inline-actions', $('metro'), tap)
    );
    const setPanel = section('session-panel set-panel', 'MÚSICA ATUAL', 'Carregue uma música salva ou registre as alterações.',
      div('session-field-row', $('set'), $('save'))
    );
    const recordPanel = section('session-panel capture-panel', 'GRAVAÇÃO', 'Registre a execução quando necessário.',
      rb
    );
    const stopPanel = section('session-panel stop-panel', 'AÇÃO DE EMERGÊNCIA', 'Interrompe as notas e os processos de execução.',
      $('panic')
    );
    secs[3].replaceChildren(sessionTitle, div('session-workspace', tempoPanel, setPanel, recordPanel, stopPanel));

    /* Stage tools are grouped by intent rather than presented as one long button list. */
    secs[4].classList.add('stage-tools-card');
    const stageTitle = secs[4].querySelector('h2');
    const backupLabel = $('imp').closest('label');
    backupLabel.classList.add('file-action');
    const stageSelectPanel = section('stage-subpanel', 'MODO DE PALCO', 'Escolha o banco e entre na visualização de apresentação.',
      div('stage-inline-actions', $('kit'), $('stage'))
    );
    const loopPanel = section('stage-subpanel', 'LOOP', 'Grave, reproduza ou limpe a sequência.',
      div('stage-action-grid', $('recb'), $('play'), $('clear'))
    );
    const repertoirePanel = section('stage-subpanel', 'NAVEGAÇÃO DO REPERTÓRIO', 'Avance entre as músicas do set.',
      div('stage-action-grid', $('prev'), $('next'), $('del'))
    );
    const backupPanel = section('stage-subpanel backup-panel', 'BACKUP', 'Exporte ou restaure seus dados locais.',
      div('stage-action-grid', $('exp'), backupLabel)
    );
    secs[4].replaceChildren(stageTitle, div('stage-workspace', stageSelectPanel, loopPanel, repertoirePanel, backupPanel));

    /* Field labels are normalized before they are grouped into settings panels. */

    /* Add readable value names and space to every sound-setting field. */
    const soundHeading = soundCard.querySelector(':scope > h2');
    const soundFields = [...soundCard.querySelectorAll(':scope > label')];
    const resetSound = soundCard.querySelector(':scope > button');
    soundFields.forEach(normalizeFieldLabel);
    const keyboardSettings = section('settings-group keyboard-settings', 'TECLADO',
      'Resposta, transposição e divisão de notas.', ...soundFields.slice(0, 5));
    const outputSettings = section('settings-group output-settings', 'SAÍDA E EQUALIZAÇÃO',
      'Formato de saída e equilíbrio tonal.', ...soundFields.slice(5, 9));
    const effectSettings = section('settings-group effect-settings', 'EFEITOS',
      'Ajuste o tempo e a intensidade dos efeitos.', ...soundFields.slice(9, 12));
    const loopSettings = section('settings-group loop-settings', 'LOOP',
      'Escolha o tamanho padrão da gravação.', ...soundFields.slice(12));
    if (resetSound) resetSound.classList.add('settings-reset-action');
    soundCard.replaceChildren(soundHeading, div('settings-workspace',
      keyboardSettings, outputSettings, effectSettings, loopSettings
    ), ...(resetSound ? [resetSound] : []));

    /* Appearance, display orientation and help become separate settings groups. */
    const cfgTitle = cfg.querySelector(':scope > h2');
    const colorField = cfg.querySelector(':scope > label input[type="color"]')?.closest('label');
    const logoField = cfg.querySelector(':scope > label input[type="file"]')?.closest('label');
    const orientationCard = cfg.querySelector(':scope > .orientation-settings-card');
    const helpButton = $('help');
    const supportLinks = [...cfg.querySelectorAll(':scope > p')].find(node => node.querySelector('button'));
    const assistantButton = [...cfg.querySelectorAll(':scope > button')].find(node => node !== helpButton);
    normalizeFieldLabel(colorField);
    normalizeFieldLabel(logoField);
    const appearanceGroup = section('settings-group appearance-group', 'APARÊNCIA',
      'Personalize a identidade visual do aplicativo.', colorField, logoField);
    const displayGroup = section('settings-group display-group', 'TELA',
      'Ajuste a orientação conforme seu dispositivo.', orientationCard);
    const supportGroup = section('settings-group support-group', 'AJUDA E SUPORTE',
      'Acesse as instruções e os recursos de assistência.', helpButton, assistantButton, supportLinks);
    cfg.replaceChildren(cfgTitle, div('settings-workspace', appearanceGroup, displayGroup, supportGroup));

    /* Put the repertoire first and keep diagnostic information in its own page area. */
    main.insertBefore(setCard, secs[3]);
    main.insertBefore(soundCard, cfg);
    cfg.after(diag);
    diag.classList.add('diagnostic-card');

    /* The small octave/note utilities added by the existing runtime get their own panel. */
    const utilityChildren = [...tools.children].slice(2);
    if (utilityChildren.length) {
      const utilityPanel = section('play-tools-group play-tools-utility', 'AJUSTES RÁPIDOS',
        'Recursos auxiliares de execução.', ...utilityChildren);
      tools.replaceChildren(executionActions, stageActions, utilityPanel);
    }

    /* Consistent titles and labels on the continuous MIDI input page. */
    box.classList.add('midi-input-settings');
    const midiHeading = box.querySelector('h2');
    if (midiHeading) midiHeading.textContent = 'Entrada MIDI';
    const midiChannelLabel = box.querySelector('label');
    normalizeFieldLabel(midiChannelLabel);

    /* Better helper text and affordances for controls that already exist. */
    rows.forEach((row, index) => {
      row.learn.textContent = 'Aprender';
      row.learn.title = 'Associar o fader ' + (index + 1) + ' a uma mensagem MIDI CC';
    });
    $('out').setAttribute('aria-label', 'Selecionar saída de áudio');
    $('lock').setAttribute('aria-label', 'Bloquear ou desbloquear controles de edição');
    $('lock').title = 'Bloqueio de edição para uso ao vivo';
  } catch (error) {
    console.error('Falha ao organizar a interface PadStage 37:', error);
  }
}, 0);

/* Stateful MIDI note router: ownership is bound to channel + pitch until Note Off. */
(function(root){
  'use strict';
  function keyOf(channel,note){
    return (Number(channel)&15)+':'+(Number(note)&127);
  }
  function learnNote(pads,index,note,channel){
    if(!Array.isArray(pads)||!Number.isInteger(index)||!pads[index]||!Number.isInteger(note)||note<0||note>127||!Number.isInteger(channel)||channel<0||channel>15)return false;
    pads.forEach((pad,i)=>{if(i!==index&&pad&&pad.note===note&&(pad.channel??9)===channel)pad.note=null});
    pads[index].note=note;pads[index].cc=null;pads[index].channel=channel;
    return true;
  }
  function learnCC(pads,index,controller,channel){
    if(!Array.isArray(pads)||!Number.isInteger(index)||!pads[index]||!Number.isInteger(controller)||controller<0||controller>127||!Number.isInteger(channel)||channel<0||channel>15)return false;
    pads.forEach((pad,i)=>{if(i!==index&&pad&&pad.cc===controller&&(pad.channel??9)===channel)pad.cc=null});
    pads[index].cc=controller;pads[index].note=null;pads[index].channel=channel;
    return true;
  }
  function createRouter(){
    const active=new Map();
    return {
      noteOn(event,pads,padsEnabled){
        const key=keyOf(event.channel,event.note);
        const previous=active.get(key)||null;
        const padIndex=padsEnabled
          ? pads.findIndex(p=>p&&p.note===event.note&&(p.channel??9)===event.channel)
          : -1;
        const route={key,kind:padIndex>=0?'pad':'keyboard',padIndex,channel:event.channel,note:event.note};
        active.set(key,route);
        return {...route,previous};
      },
      noteOff(event){
        const key=keyOf(event.channel,event.note);
        const route=active.get(key)||null;
        if(route)active.delete(key);
        return route;
      },
      clear(){
        const routes=[...active.values()];
        active.clear();
        return routes;
      },
      size(){return active.size;}
    };
  }
  root.PadStageMidiRouting={keyOf,learnNote,learnCC,createRouter};
})(globalThis);

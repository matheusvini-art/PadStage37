/* MIDI note ownership and pad mapping. Events are keyed by source, channel and pitch. */
(function(root){
  'use strict';
  function sourceKey(source){
    if(source===undefined||source===null)return null;
    const value=String(source).trim();
    return value||null;
  }
  function keyOf(channel,note,source){
    const base=(Number(channel)&15)+':'+(Number(note)&127);
    const origin=sourceKey(source);
    return origin?origin+'|'+base:base;
  }
  function learnNote(pads,index,note,channel,source){
    if(!Array.isArray(pads)||!Number.isInteger(index)||!pads[index]||!Number.isInteger(note)||note<0||note>127||!Number.isInteger(channel)||channel<0||channel>15)return false;
    const origin=sourceKey(source);
    pads.forEach((pad,i)=>{if(i!==index&&pad&&pad.note===note&&(pad.channel??9)===channel&&(pad.source??null)===origin)pad.note=null});
    pads[index].note=note;pads[index].cc=null;pads[index].channel=channel;pads[index].source=origin;
    return true;
  }
  function learnCC(pads,index,controller,channel,source){
    if(!Array.isArray(pads)||!Number.isInteger(index)||!pads[index]||!Number.isInteger(controller)||controller<0||controller>127||!Number.isInteger(channel)||channel<0||channel>15)return false;
    const origin=sourceKey(source);
    pads.forEach((pad,i)=>{if(i!==index&&pad&&pad.cc===controller&&(pad.channel??9)===channel&&(pad.source??null)===origin)pad.cc=null});
    pads[index].cc=controller;pads[index].note=null;pads[index].channel=channel;pads[index].source=origin;
    return true;
  }
  function findPadNote(pads,event,source){
    const origin=sourceKey(source);
    const matches=pad=>pad&&pad.note===event.note&&(pad.channel??9)===event.channel;
    if(origin!==null){
      const exact=pads.findIndex(pad=>matches(pad)&&sourceKey(pad.source)===origin);
      if(exact>=0)return exact;
    }
    return pads.findIndex(pad=>matches(pad)&&sourceKey(pad.source)===null);
  }
  function findPadCC(pads,event,source){
    const origin=sourceKey(source);
    const matches=pad=>pad&&pad.cc===event.controller&&(pad.channel??9)===event.channel;
    if(origin!==null){
      const exact=pads.findIndex(pad=>matches(pad)&&sourceKey(pad.source)===origin);
      if(exact>=0)return exact;
    }
    return pads.findIndex(pad=>matches(pad)&&sourceKey(pad.source)===null);
  }
  function createRouter(){
    const active=new Map();
    return {
      noteOn(event,pads,padsEnabled,source,keyboardChannel=0){
        const origin=sourceKey(source);
        const key=keyOf(event.channel,event.note,origin);
        const previous=active.get(key)||null;
        const isKeyboardChannel=(Number(event.channel)&15)===(Number(keyboardChannel)&15);
        const padIndex=padsEnabled&&!isKeyboardChannel?findPadNote(pads,event,origin):-1;
        const route={key,kind:padIndex>=0?'pad':'keyboard',padIndex,channel:event.channel,note:event.note,source:origin};
        active.set(key,route);
        return {...route,previous};
      },
      noteOff(event,source){
        const key=keyOf(event.channel,event.note,source);
        const route=active.get(key)||null;
        if(route)active.delete(key);
        return route;
      },
      clearSource(source){
        const origin=sourceKey(source);
        if(origin===null)return [];
        const released=[];
        for(const [key,route] of active){
          if(route.source===origin){
            released.push(route);
            active.delete(key);
          }
        }
        return released;
      },
      clear(){
        const routes=[...active.values()];
        active.clear();
        return routes;
      },
      size(){return active.size;}
    };
  }
  root.PadStageMidiRouting={keyOf,sourceKey,learnNote,learnCC,findPadNote,findPadCC,createRouter};
})(globalThis);

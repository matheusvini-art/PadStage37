/* Stateful MIDI note router: ownership is bound to channel + pitch until Note Off. */
(function(root){
  'use strict';
  function keyOf(channel,note){
    return (Number(channel)&15)+':'+(Number(note)&127);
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
  root.PadStageMidiRouting={keyOf,createRouter};
})(globalThis);

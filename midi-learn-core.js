/* Pure MIDI Learn capture guard. A control is accepted only after a second,
 * changed CC value from the same controller/channel within the capture window. */
(function(root){
  'use strict';
  function observe(previous,status,controller,value,now,windowMs){
    const type=(Number(status)||0)&0xf0;
    const channel=(Number(status)||0)&0x0f;
    const cc=Number(controller),v=Number(value),time=Number(now);
    const window=Number.isFinite(windowMs)?windowMs:1500;
    if(type!==0xb0||!Number.isInteger(cc)||cc<0||cc>127||!Number.isInteger(v)||v<0||v>127||!Number.isFinite(time))
      return {accepted:false,state:null,reason:'invalid-or-non-cc'};
    if(!previous||previous.controller!==cc||previous.channel!==channel||time<previous.firstAt||time-previous.firstAt>window){
      return {accepted:false,state:{controller:cc,channel,firstValue:v,lastValue:v,firstAt:time},reason:'confirm-with-second-movement'};
    }
    if(previous.lastValue===v){
      return {accepted:false,state:previous,reason:'value-unchanged'};
    }
    return {accepted:true,state:null,reason:'confirmed'};
  }
  root.PadStageMidiLearn={observe};
})(globalThis);

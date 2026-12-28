/* MIDI Learn capture guard with source isolation and post-learn protection. */
(function(root){
  'use strict';
  const isRelativeStep=value=>value===1||value===2||value===126||value===127;
  let shield=null;
  function observe(previous,status,controller,value,now,windowMs,source){
    const type=(Number(status)||0)&240;
    const channel=(Number(status)||0)&15;
    const cc=Number(controller),v=Number(value),time=Number(now);
    const duration=Number.isFinite(windowMs)?windowMs:1500;
    const origin=source==null?null:String(source);
    if(type!==176||!Number.isInteger(cc)||cc<0||cc>127||!Number.isInteger(v)||v<0||v>127||!Number.isFinite(time))
      return {accepted:false,state:null,reason:'invalid-or-non-cc'};
    if(!previous||previous.controller!==cc||previous.channel!==channel||previous.source!==origin||time<previous.firstAt||time-previous.firstAt>duration)
      return {accepted:false,state:{controller:cc,channel,source:origin,firstValue:v,lastValue:v,firstAt:time},reason:'confirm-with-second-movement'};
    const relative=isRelativeStep(v)&&isRelativeStep(previous.lastValue);
    if(previous.lastValue===v&&!isRelativeStep(v))
      return {accepted:false,state:previous,reason:'value-unchanged'};
    return {accepted:true,state:null,mode:relative?'relative':'absolute',reason:relative?'confirmed-relative':'confirmed-absolute'};
  }
  function armShield(source,channel,now,durationMs){
    if(source==null||String(source)==='')return false;
    const time=Number(now),duration=Number(durationMs);
    if(!Number.isFinite(time)||!Number.isFinite(duration)||duration<=0)return false;
    shield={source:String(source),channel:Number(channel)&15,expiresAt:time+Math.min(1500,duration)};
    return true;
  }
  function clearShield(){shield=null}
  function shouldSuppressPerformanceEvent(eventType,mode,source,channel,now){
    const type=String(eventType||'');
    if(type==='noteOff')return false;
    if(mode){
      if(mode==='pad')return type!=='noteOn'&&type!=='controlChange';
      if(mode==='knob'||mode==='fader'||mode==='mix')return type!=='controlChange';
      return true;
    }
    if(shield){
      const time=Number(now);
      if(!Number.isFinite(time)||time>shield.expiresAt){shield=null;return false}
      const protectedType=['pitchBend','channelPressure','polyAftertouch'].includes(type);
      if(protectedType&&String(source??'')===shield.source&&(Number(channel)&15)===shield.channel)return true;
    }
    return false;
  }
  root.PadStageMidiLearn={observe,armShield,clearShield,shouldSuppressPerformanceEvent};
})(globalThis);

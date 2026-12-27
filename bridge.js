if(window.Android){const inputs=new Map();let handler=null;const access={inputs,onstatechange:null};
 navigator.requestMIDIAccess=async()=>{setTimeout(()=>Android.scan(),0);return access};
 window.__devices=names=>{inputs.clear();names.forEach((name,i)=>inputs.set(i,{name,set onmidimessage(f){handler=f}}));access.onstatechange?.()};
 window.__midi=data=>handler?.({data})}

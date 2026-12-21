"use strict";
importScripts("./audio-mp4.js","./audio.js");
self.onmessage=({data})=>{
 const {id,type,bytes,rate,options}=data;
 try{
   if(type==="extract"){const result=MeydenAudioMP4.extract(bytes);self.postMessage({id,result},[result.bytes.buffer]);return;}
   if(type==="analyse"){
     const result=MeydenAudio.analyse(new Float32Array(bytes),rate,{...options,onProgress:progress=>self.postMessage({id,progress})});
     self.postMessage({id,result},[result.filtered.buffer]);return;
   }
   throw new Error("Opération audio inconnue.");
 }catch(e){self.postMessage({id,error:String(e?.message||e)});}
};

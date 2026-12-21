"use strict";
importScripts("./audio-mp4.js","./audio.js","./voice-focus.js");
self.onmessage=({data})=>{
 const {id,type,bytes,rate,options}=data;
 try{
   if(type==="extract"){const result=MeydenAudioMP4.extract(bytes);self.postMessage({id,result},[result.bytes.buffer]);return;}
   if(type==="focus-test"){
     const f=MeydenVoiceFocus.selfTest(),analysis=MeydenAudio.analyse(f.pcm,16000,{thresholdDb:-45});
     const result={analysis,pcm:f.pcm,metrics:f.metrics,improvementDb:f.improvementDb,passed:f.passed};
     self.postMessage({id,result},[result.pcm.buffer,result.analysis.filtered.buffer]);return;
   }
   if(type==="focus"){
     const f=MeydenVoiceFocus.enhance(bytes.map(b=>new Float32Array(b)),rate,{onProgress:p=>self.postMessage({id,progress:p*.65})});
     const analysis=MeydenAudio.analyse(f.pcm,f.sampleRate,{...options,onProgress:p=>self.postMessage({id,progress:65+p*.35})});
     const result={analysis,pcm:f.pcm,metrics:f.metrics};self.postMessage({id,result},[result.pcm.buffer,result.analysis.filtered.buffer]);return;
   }
   if(type==="analyse"){
     const result=MeydenAudio.analyse(new Float32Array(bytes),rate,{...options,onProgress:progress=>self.postMessage({id,progress})});
     self.postMessage({id,result},[result.filtered.buffer]);return;
   }
   throw new Error("Opération audio inconnue.");
 }catch(e){self.postMessage({id,error:String(e?.message||e)});}
};

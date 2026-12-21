"use strict";
importScripts("./audio.js","./phonetics.js","./voice-engine.js");
self.onmessage=e=>{
 try{
   if(e.data.test){self.postMessage({type:"done",result:MeydenVoiceEngine.selfTest()});return;}
   const {pcm,rate,reference,referenceRate}=e.data,onProgress=p=>self.postMessage({type:"progress",...p});
   const s=reference?MeydenVoiceEngine.reference(pcm,rate,reference,referenceRate,{onProgress}):MeydenVoiceEngine.blind(pcm,rate,{onProgress});
   const timeline=MeydenPhonetics.timeline(MeydenAudio.analyse(s.voice,s.sampleRate));
   const accepted=timeline.frames.filter((f,i)=>f.score>=.15&&timeline.poses[i].weight>0).length;
   self.postMessage({type:"done",result:{...s,timeline,accepted,total:timeline.frames.length}},[s.voice.buffer,s.backing.buffer]);
 }catch(e){self.postMessage({type:"error",error:e.message});}
};

"use strict";
importScripts("./audio.js","./phonetics.js");
self.onmessage=e=>{
 try{
   const {pcm,rate}=e.data;if(!(pcm instanceof Float32Array))throw Error("PCM invalide.");
   const a=MeydenAudio.analyse(pcm,rate),timeline=MeydenPhonetics.timeline(a);
   self.postMessage({ok:true,timeline,accepted:timeline.poses.filter(x=>x.weight>0).length,total:timeline.poses.length});
 }catch(e){self.postMessage({ok:false,error:e.message});}
};

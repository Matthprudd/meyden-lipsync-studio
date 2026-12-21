"use strict";
importScripts("./audio.js?v=1.0.0","./phonetics.js?v=1.0.0");
self.onmessage=({data})=>{
 const {id,type,analysis,options}=data;
 try{
   const result=type==="selftest"?MeydenPhonetics.selfTest():type==="timeline"?MeydenPhonetics.timeline(analysis,options):null;
   if(!result)throw new Error("Action phonétique inconnue.");
   if(type==="selftest")self.postMessage({id,result},[result.pcm.buffer,result.analysis.filtered.buffer]);
   else self.postMessage({id,result});
 }catch(e){self.postMessage({id,error:String(e.message||e)});}
};

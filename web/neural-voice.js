/* MEYDEN neural voice adapter. HTDemucs inference is provided by the pinned MIT model. */
"use strict";
(function(root){
 const MODEL=Object.freeze({name:"HTDemucs 4 stems (FP16 weights)",revision:"d54ed9eb60e258ea82131c6ee14578628816456a",sha256:"d05c269d0178d2a72ad484b10b11dd370193fc923201c3b27a99f848745db70a",bytes:165612636,url:"https://huggingface.co/StemSplitio/htdemucs-onnx/resolve/d54ed9eb60e258ea82131c6ee14578628816456a/htdemucs_fp16weights.onnx",license:"MIT"});
 const RATE=44100,N=343980,OVERLAP=Math.floor(N/4),STRIDE=N-OVERLAP;
 function assert(c,m){if(!c)throw Error(m);}
 async function verifyModel(bytes){assert(bytes instanceof ArrayBuffer&&bytes.byteLength===MODEL.bytes,"Taille du modèle ONNX incorrecte.");const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),v=>v.toString(16).padStart(2,"0")).join("");assert(hash===MODEL.sha256,"Empreinte SHA-256 du modèle incorrecte.");return bytes;}
 async function separate(left,right,run,{onProgress=()=>{},cancelled=()=>false,window=N,overlap=OVERLAP}={}){
   assert(left instanceof Float32Array&&right instanceof Float32Array&&left.length===right.length&&left.length>0&&left.length<=RATE*181,"PCM stéréo invalide ou supérieur à 3 min.");
   assert(Number.isInteger(window)&&Number.isInteger(overlap)&&window>overlap*2&&overlap>0,"Fenêtre invalide.");
   const stride=window-overlap,len=left.length,total=Math.max(1,Math.ceil((len-window)/stride)+1),voice=new Float32Array(len),backing=new Float32Array(len),weights=new Float32Array(len),chunk=new Float32Array(2*window);
   for(let j=0;j<total;j++){
     if(cancelled())throw Error("Séparation interrompue.");
     const start=j*stride,count=Math.min(window,len-start);chunk.fill(0);
     chunk.set(left.subarray(start,start+count));chunk.set(right.subarray(start,start+count),window);
     const output=await run(chunk,window);
     assert(output instanceof Float32Array&&output.length===8*window,"Sortie HTDemucs invalide (4 pistes stéréo attendues).");
     for(let i=0;i<count;i++){
       const l=output[6*window+i],r=output[7*window+i];assert(Number.isFinite(l)&&Number.isFinite(r),"Sortie HTDemucs non finie.");
       const w=Math.min(1,(i+1)/(overlap+1),(window-i)/(overlap+1));
       voice[start+i]+=(l+r)*.5*w;weights[start+i]+=w;
     }
     onProgress({phase:"inférence neuronale",done:j+1,total});
   }
   let e=0,v=0,closure=0;
   for(let i=0;i<len;i++){assert(weights[i]>0,"Échantillon non couvert.");const mix=(left[i]+right[i])*.5;voice[i]/=weights[i];backing[i]=mix-voice[i];e+=mix*mix;v+=voice[i]*voice[i];closure=Math.max(closure,Math.abs(mix-voice[i]-backing[i]));}
   return {voice,backing,sampleRate:RATE,metrics:{method:"htdemucs-onnx",applied:true,voiceEnergyFraction:e>0?v/e:0,closurePeak:closure,warning:"Séparation neuronale estimée ; écoutez la voix avant utilisation. L’accompagnement est le mix moins la voix, pas une mesure de qualité."}};
 }
 const api={MODEL,RATE,N,OVERLAP,STRIDE,verifyModel,separate};
 if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.MeydenNeuralVoice=Object.freeze(api);
})(globalThis);

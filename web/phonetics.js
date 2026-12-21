/* MEYDEN Phonetics V1 — local experimental acoustic classifier and viseme editor.
   Synthetic source-filter references, NOT a trained speech recognizer. */
"use strict";
(function(root){
 const A=typeof module!=="undefined"&&module.exports?require("./audio.js"):root.MeydenAudio;
 const HOP=10,MAX_FRAMES=60000,clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),round=(v,n=3)=>+v.toFixed(n);
 const shapes=Object.freeze({
  KEEP:{label:"Conserver / incertain",ipa:"?",open:0,width:1,round:0,teeth:0,weight:0,color:"#5c606b"},
  REST:{label:"Repos / faible activité",ipa:"sil",open:0,width:1,round:0,teeth:0,weight:0,color:"#333740"},
  A:{label:"A · ouverture",ipa:"a ɑ",open:.88,width:1.04,round:.05,teeth:.15,weight:1,color:"#ff815c"},
  E:{label:"É / È · étiré",ipa:"e ɛ",open:.49,width:1.22,round:.05,teeth:.38,weight:1,color:"#eaae67"},
  I:{label:"I · sourire",ipa:"i",open:.22,width:1.46,round:0,teeth:.62,weight:1,color:"#f5cd78"},
  O:{label:"O · arrondi",ipa:"o ɔ",open:.56,width:.78,round:.78,teeth:.08,weight:1,color:"#aa91e9"},
  U:{label:"OU · resserré",ipa:"u",open:.24,width:.52,round:.96,teeth:0,weight:1,color:"#7c9ee7"},
  Y:{label:"U · arrondi frontal",ipa:"y",open:.18,width:.64,round:.9,teeth:0,weight:1,color:"#85becb"},
  EU:{label:"EU / E muet · arrondi",ipa:"ø œ ə",open:.36,width:.86,round:.66,teeth:.08,weight:1,color:"#6cc9a2"},
  M:{label:"M / B / P · lèvres jointes",ipa:"m b p",open:0,width:1.01,round:.06,teeth:0,weight:1,color:"#df878c"},
  F:{label:"F / V · dents-lèvre",ipa:"f v",open:.15,width:1.12,round:.05,teeth:.7,weight:1,color:"#ea93b9"},
  S:{label:"S / Z · dents rapprochées",ipa:"s z",open:.13,width:1.22,round:.02,teeth:.8,weight:1,color:"#c3d87f"},
  SH:{label:"CH / J · projection",ipa:"ʃ ʒ",open:.24,width:.86,round:.65,teeth:.22,weight:1,color:"#b3a4d9"},
  L:{label:"L / T / D / N · lingual",ipa:"l t d n",open:.31,width:1.1,round:.04,teeth:.45,weight:1,color:"#e2b8a1"},
  K:{label:"K / G / R · arrière",ipa:"k g ʁ",open:.38,width:1,round:.07,teeth:.22,weight:1,color:"#9bb4cc"}
 });
 // Design priors, not empirical population averages. F1, F2, F3 in Hz.
 const vowels=Object.freeze({A:[[750,1350,2550]],E:[[450,2150,2850],[600,1900,2700]],I:[[290,2450,3150]],O:[[430,850,2500],[570,980,2450]],U:[[310,730,2300]],Y:[[300,1650,2350]],EU:[[425,1400,2400],[580,1500,2500]]});
 const keys=Object.keys(shapes);
 function feature(f){
   if(!f||!Array.isArray(f.logMelDb)||f.logMelDb.length!==24||!f.logMelDb.every(Number.isFinite))throw new TypeError("Bandes log-mel invalides.");
   const m=Math.max(...f.logMelDb),x=f.logMelDb.map(v=>clamp(v-m,-65,0));
   // Small amount of frequency smoothing; zero mean removes recording gain.
   const s=x.map((v,i)=>(x[Math.max(0,i-1)]+2*v+x[Math.min(23,i+1)])/4);
   const mean=s.reduce((a,b)=>a+b,0)/s.length;return s.map(v=>v-mean);
 }
 const dist=(a,b)=>Math.sqrt(a.reduce((n,x,i)=>n+(x-b[i])**2,0)/a.length);
 function synth(formants,f0,scale=1,seconds=.24){
   // Additive periodic glottal source with three broad resonant filters.
   // Deterministic, no recorded voices, no external model.
   const rate=16000,n=Math.round(rate*seconds),x=new Float32Array(n);
   for(let h=1;h*f0<7200;h++){
     const f=h*f0;let amp=1/Math.pow(h,.65);
     for(let j=0;j<3;j++){const F=formants[j]*scale,B=[95,130,190][j]*scale; amp*=1/Math.sqrt(1+((f*f-F*F)/(Math.max(1,B*f)))**2);}
     for(let i=0;i<n;i++)x[i]+=amp*Math.sin(2*Math.PI*f*i/rate+.23*h);
   }
   let peak=0;for(const v of x)peak=Math.max(peak,Math.abs(v));
   for(let i=0;i<n;i++)x[i]=x[i]/Math.max(1e-12,peak)*.72*Math.min(1,i/240,(n-1-i)/240);
   return x;
 }
 let bankCache;
 function references(){
   if(bankCache)return bankCache;
   const bank=[];
   for(const [key,list] of Object.entries(vowels))for(const formants of list)for(const f0 of [100,145,205,270])for(const scale of [.88,1,1.12]){
     const r=A.analyse(synth(formants,f0,scale,.16),16000,{thresholdDb:-55});
     bank.push({key,feature:feature(r.frames[8]),source:"synthetic"});
   }
   bankCache=bank;return bank;
 }
 function validateAudio(a){
   if(!a||a.hopMs!==HOP||!Number.isFinite(a.durationMs)||a.durationMs<=0||a.durationMs>600000||
      !Number.isFinite(a.offsetMs)||Math.abs(a.offsetMs)>5000||!Array.isArray(a.frames)||!a.frames.length||
      a.frames.length>MAX_FRAMES||a.frames.length!==Math.ceil(a.durationMs/HOP))throw new TypeError("Analyse MEYDEN Audio V1 invalide.");
   for(let i=0;i<a.frames.length;i++){const f=a.frames[i];if(Math.abs(f.timeMs-(i*HOP+a.offsetMs))>.001||typeof f.active!=="boolean"||!Number.isFinite(f.bandDb)||!Number.isFinite(f.zeroCrossing)||!Number.isFinite(f.centroidHz))throw new TypeError("Horodatage ou trame audio invalide.");feature(f);}
 }
 function classify(f,bank){
   if(!f.active)return {key:"REST",candidate:"REST",score:0,reason:"low-activity"};
   // A pure tone is not a vowel. Require several populated mel bands.
   const max=Math.max(...f.logMelDb),pop=f.logMelDb.filter(x=>x>max-22).length;
   if(pop<4||f.bandDb<-65)return {key:"KEEP",candidate:"KEEP",score:0,reason:"insufficient-spectrum"};
   const x=feature(f),best={};
   for(const b of bank){const d=dist(x,b.feature);if(!best[b.key]||d<best[b.key].d)best[b.key]={d,source:b.source};}
   const ranked=Object.entries(best).sort((a,b)=>a[1].d-b[1].d),[candidate,match]=ranked[0],margin=(ranked[1]?.[1].d??60)-match.d;
   const calibrated=match.source==="calibration",limit=calibrated?10:8.5;
   const score=round(clamp((limit-match.d)/limit,0,1)*clamp(margin/4,0,1));
   // Distances/margins are engineering heuristics, not probabilities.
   if(match.d>limit||margin<(calibrated?.65:1.2)||score<.09)return {key:"KEEP",candidate,score,reason:"ambiguous"};
   return {key:candidate,candidate,score,reason:calibrated?"calibrated-match":"synthetic-match"};
 }
 function calibration(a,startMs,endMs,key){
   validateAudio(a);
   if(!shapes[key]?.weight||!Number.isFinite(startMs)||!Number.isFinite(endMs)||endMs-startMs<60||endMs-startMs>2000||
      startMs<a.offsetMs||endMs>a.offsetMs+a.durationMs+.001)throw new RangeError("Sélectionnez entre 60 et 2 000 ms d’un phonème actif.");
   const selected=a.frames.filter(f=>f.timeMs>=startMs&&f.timeMs<endMs&&f.active);
   if(selected.length<5)throw new Error("Au moins cinq trames actives sont nécessaires.");
   // Three representative local references; never uploads audio or labels.
   return [0.25,.5,.75].map(p=>({key,source:"calibration",feature:feature(selected[Math.floor((selected.length-1)*p)])}));
 }
 function segments(frames,endMs){
   const out=[];
   for(let i=0;i<frames.length;i++){
     const f=frames[i],end=Math.min(endMs,f.timeMs+HOP),last=out.at(-1);
     if(end<=f.timeMs)continue;
     if(last&&last.key===f.key&&last.origin===f.origin&&Math.abs(last.endMs-f.timeMs)<.001){last.endMs=end;last.scoreSum+=f.score;last.count++;}
     else out.push({key:f.key,startMs:f.timeMs,endMs:end,origin:f.origin,scoreSum:f.score,count:1});
   }
   return out.map(({scoreSum,count,...s})=>({...s,ipa:shapes[s.key].ipa,score:round(scoreSum/count)}));
 }
 function timeline(a,{calibrations=[],overrides=[]}={}){
   validateAudio(a);
   if(calibrations.length>120||calibrations.some(c=>!shapes[c.key]?.weight||c.source!=="calibration"||!Array.isArray(c.feature)||c.feature.length!==24||!c.feature.every(Number.isFinite)))throw new TypeError("Références personnalisées invalides.");
   if(overrides.length>1000)throw new RangeError("Trop de corrections.");
   for(const o of overrides)if(!keys.includes(o.key)||!Number.isFinite(o.startMs)||!Number.isFinite(o.endMs)||o.endMs<=o.startMs||o.startMs<a.offsetMs||o.endMs>a.offsetMs+a.durationMs+.001)throw new RangeError("Correction hors piste.");
   const bank=[...references(),...calibrations],raw=a.frames.map(f=>classify(f,bank));
   // Remove isolated <30 ms guesses, not silence/uncertainty. Never fill an uncertain gap.
   const frames=raw.map((r,i)=>{
     let key=r.key;
     if(shapes[key].weight){let n=1;for(let j=i-1;j>=Math.max(0,i-2)&&raw[j].key===key;j--)n++;for(let j=i+1;j<Math.min(raw.length,i+3)&&raw[j].key===key;j++)n++;if(n<3)key="KEEP";}
     return {timeMs:a.frames[i].timeMs,key,candidate:r.candidate,score:r.score,origin:key==="KEEP"?"uncertain":key==="REST"?"quiet":r.reason};
   });
   for(const o of overrides){const lo=Math.max(0,Math.ceil((o.startMs-a.offsetMs)/HOP)),hi=Math.min(frames.length,Math.ceil((o.endMs-a.offsetMs)/HOP));for(let i=lo;i<hi;i++)frames[i]={timeMs:frames[i].timeMs,key:o.key,candidate:o.key,score:1,origin:"manual"};}
   const seg=segments(frames,a.offsetMs+a.durationMs),counts={};
   for(const f of frames)counts[f.key]=(counts[f.key]||0)+1;
   // Pose curves, bounded and conservative. Uncertain/quiet frames have weight=0:
   // any downstream compositor must preserve those original pixels.
   const poses=frames.map((f,i)=>{
     const shape=shapes[f.key];let open=shape.open,width=shape.width,roundness=shape.round,teeth=shape.teeth;
     if(shape.weight&&f.origin!=="manual"&&f.key!=="M"){let n=1;for(const j of [i-1,i+1])if(frames[j]&&shapes[frames[j].key].weight){const p=shapes[frames[j].key];open+=p.open*.3;width+=p.width*.3;roundness+=p.round*.3;teeth+=p.teeth*.3;n+=.3;}
      open/=n;width/=n;roundness/=n;teeth/=n;}
     return {timeMs:f.timeMs,viseme:f.key,open:round(open),width:round(width),roundness:round(roundness),teeth:round(teeth),weight:shape.weight?(f.origin==="manual"?1:.65):0};
   });
   return {version:"1.0.0",method:"synthetic-acoustic-reference + optional local calibration + manual correction",hopMs:HOP,durationMs:a.durationMs,offsetMs:a.offsetMs,referenceCount:bank.length,calibrationCount:calibrations.length,counts,segments:seg,frames,poses,warning:"Approximate candidates, not a validated phoneme recognizer. Music/noise may cause false matches. Scores are not probabilities. KEEP and REST require preserving source pixels. Negative timestamps are permitted; renderer must clip to video duration."};
 }
 function demo(){
   const step=3600,x=new Float32Array(step*9);
   const expected=["A","I","U","E","O","Y","EU"],ranges=[];
   for(let i=0;i<expected.length;i++){const key=expected[i],f=vowels[key][0];x.set(synth(f,155,1.035,step/16000),step*(i+1));ranges.push({key,timeMs:(i+1.5)*step/16});}
   return {pcm:x,expected:ranges};
 }
 function selfTest(){
   const d=demo(),a=A.analyse(d.pcm,16000,{thresholdDb:-48}),r=timeline(a);
   const matched=d.expected.filter(e=>r.frames[Math.round(e.timeMs/HOP)]?.key===e.key).length;
   const quiet=r.frames[6].key==="REST"&&r.poses[6].weight===0;
   const tone=Float32Array.from({length:16000},(_,i)=>.4*Math.sin(2*Math.PI*440*i/16000));
   const t=timeline(A.analyse(tone,16000,{thresholdDb:-45}));
   const rejected=t.frames.slice(10,-10).every(f=>f.key==="KEEP");
   const passed=matched>=5&&quiet&&rejected;
   return {passed,matched,total:d.expected.length,quiet,rejected,analysis:a,timeline:r,pcm:d.pcm,expected:d.expected};
 }
 const api={version:"1.0.0",shapes,vowels,feature,references,synth,validateAudio,calibration,timeline,demo,selfTest};
 if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.MeydenPhonetics=Object.freeze(api);
})(globalThis);

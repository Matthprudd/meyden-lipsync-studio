"use strict";
(()=>{
 const $=id=>document.getElementById(id),P=MeydenPhonetics,A=MeydenAudio,player=$("audioPlayer"),demoPlayer=$("phonDemoPlayer"),canvas=$("phonTimeline"),ctx=canvas.getContext("2d"),mouth=$("phonMouth"),mc=mouth.getContext("2d");
 let lastAudio=null,source=null,info=null,result=null,calibrations=[],overrides=[],busy=false,worker=null,generation=0,serial=0,job=null,demoURL=null,isDemo=false;
 const fmt=t=>(t<0?"−":"")+(Math.abs(t)/1000).toFixed(2)+" s";
 const status=s=>$("phonState").textContent=s;
 const message=(s,good=false,bad=false)=>{$("phonMessage").textContent=s;$("phonMessage").className="audio-message"+(good?" ok":bad?" err":"");};
 function stopWorker(){if(worker){worker.terminate();worker=null;}if(job){const j=job;job=null;j.reject(new Error("Calcul annulé."));}}
 function releaseDemo(){demoPlayer.pause();demoPlayer.removeAttribute("src");demoPlayer.hidden=true;demoPlayer.load();if(demoURL)URL.revokeObjectURL(demoURL);demoURL=null;}
 function controls(){
   $("phonRun").disabled=!source||busy;$("phonResume").disabled=!lastAudio||busy||!isDemo;$("phonSelfTest").disabled=busy;$("phonStop").disabled=!busy;
   for(const id of ["phonSeek","phonStart","phonEnd","phonLabel","phonApply","phonCalibrate","phonMarkStart","phonMarkEnd","phonExport"])$(id).disabled=!result||busy;
   $("phonUndo").disabled=!overrides.length||busy;$("phonResetCal").disabled=!calibrations.length||busy;
 }
 function reset(a=null,i=null,demo=false){
   window.dispatchEvent(new CustomEvent("meyden:phonetics",{detail:null}));generation++;stopWorker();busy=false;releaseDemo();source=a;info=i;result=null;overrides=[];calibrations=[];isDemo=demo;
   $("phonResults").hidden=true;$("phonProgress").hidden=true;status(a?"Analyse audio prête":"Aucune analyse audio");
   message(a?"Piste : "+i.name+". Lancez la projection acoustique.":"Commencez par Analyser le son dans MEYDEN Audio, ou essayez la démonstration.");
   controls();
 }
 window.addEventListener("meyden:audio-analysis",e=>{const d=e.detail;lastAudio=d;reset(d?.analysis||null,d?.info||null,false);});
 $("phonResume").onclick=()=>{if(!busy&&lastAudio)reset(lastAudio.analysis,lastAudio.info,false);};
 function compact(a){return {durationMs:a.durationMs,offsetMs:a.offsetMs,hopMs:a.hopMs,frames:a.frames.map(({timeMs,active,bandDb,zeroCrossing,centroidHz,logMelDb})=>({timeMs,active,bandDb,zeroCrossing,centroidHz,logMelDb}))};}
 function task(type,analysis,options){
   if(!worker&&typeof Worker==="function")try{worker=new Worker("./phonetics-worker.js?v=1.0.0");worker.onmessage=({data})=>{if(job?.id!==data.id)return;const j=job;job=null;data.error?j.reject(new Error(data.error)):j.resolve(data.result);};worker.onerror=()=>stopWorker();}catch{}
   if(!worker)return new Promise((resolve,reject)=>setTimeout(()=>{try{resolve(type==="selftest"?P.selfTest():P.timeline(analysis,options));}catch(e){reject(e);}},0));
   const id=++serial;return new Promise((resolve,reject)=>{job={id,resolve,reject};try{worker.postMessage({id,type,analysis,options});}catch(e){job=null;reject(e);}});
 }
 function progress(on){busy=on;$("phonProgress").hidden=!on;controls();}
 function current(){return Number($("phonSeek").value);}
 function clampTime(t){return Math.min(source.offsetMs+source.durationMs,Math.max(source.offsetMs,t));}
 function seek(t,moveAudio=true){
   if(!result)return;t=clampTime(t);$("phonSeek").value=t;
   if(moveAudio){const p=isDemo?demoPlayer:player;if(Number.isFinite(p.duration)&&p.duration>0)p.currentTime=Math.max(0,Math.min(p.duration,(t-source.offsetMs)/1000));}
   draw();
 }
 function render(r,keep=false){
   result=r;$("phonResults").hidden=false;
   const offset=r.offsetMs,end=offset+r.durationMs,slider=$("phonSeek");
   slider.min=offset;slider.max=end;slider.step="any";if(!keep)slider.value=offset;
   for(const id of ["phonStart","phonEnd"]){$(id).min=offset;$(id).max=end;}
   if(!keep){$("phonStart").value=offset;$("phonEnd").value=Math.min(offset+200,end);}
   const uncertain=(r.counts.KEEP||0)+(r.counts.REST||0),total=r.frames.length;
   $("phonCoverage").textContent=((total-uncertain)/total*100).toFixed(1)+" %";
   $("phonPreserve").textContent=(uncertain/total*100).toFixed(1)+" %";
   $("phonRefs").textContent=r.referenceCount.toLocaleString("fr-CA");
   $("phonSegments").textContent=r.segments.length.toLocaleString("fr-CA");
   $("phonManualCount").textContent=overrides.length+" correction(s) · "+calibrations.length+" référence(s) personnalisée(s)";
   draw();controls();window.dispatchEvent(new CustomEvent("meyden:phonetics",{detail:{timeline:r,info}}));
 }
 function draw(){
   if(!result)return;const W=1000,H=145;canvas.width=W;canvas.height=H;ctx.fillStyle="#101114";ctx.fillRect(0,0,W,H);
   const L=20,R=20,top=18,barH=68,plot=W-L-R,off=result.offsetMs,dur=result.durationMs;
   const X=t=>L+(t-off)/dur*plot;
   for(const s of result.segments){const x=X(s.startMs),w=Math.max(.5,X(s.endMs)-x);ctx.fillStyle=P.shapes[s.key].color;ctx.fillRect(x,top,w,barH);if(w>27){ctx.fillStyle="#101114";ctx.font="bold 16px system-ui";ctx.textAlign="center";ctx.fillText(s.key,x+w/2,top+42);}}
   ctx.fillStyle="#9c9da4";ctx.font="14px system-ui";ctx.textAlign="center";
   for(let i=0;i<=4;i++){const t=off+dur*i/4,x=X(t);ctx.fillText(fmt(t),Math.max(35,Math.min(W-35,x)),H-17);}
   const t=current(),x=X(t);ctx.strokeStyle="#fff";ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,3);ctx.lineTo(x,top+barH+13);ctx.stroke();
   const index=Math.max(0,Math.min(result.frames.length-1,Math.floor((t-off)/10))),f=result.frames[index],pose=result.poses[index],shape=P.shapes[f.key];
   $("phonTime").textContent=fmt(t);$("phonCurrent").textContent=shape.label;
   $("phonEvidence").textContent=f.origin==="manual"?"Correction manuelle":f.key==="KEEP"?(f.candidate!=="KEEP"?"Candidat non retenu : "+P.shapes[f.candidate].label:"Aucun candidat fiable"):f.key==="REST"?"Signal peu actif : conserver la source":f.origin==="calibrated-match"?"Correspondance personnalisée (approx.)":"Correspondance synthétique (approx.)";
   // Diagram only: no human image or video modified.
   mouth.width=420;mouth.height=230;mc.fillStyle="#101114";mc.fillRect(0,0,420,230);
   if(pose.weight===0){mc.strokeStyle="#555963";mc.setLineDash([5,5]);mc.strokeRect(100,80,220,70);mc.setLineDash([]);mc.fillStyle="#aaaeb8";mc.font="16px system-ui";mc.textAlign="center";mc.fillText("Conserver la bouche originale",210,121);return;}
   const w=93*pose.width,h=8+49*pose.open,y=113;
   mc.fillStyle="#9e5148";mc.beginPath();mc.moveTo(210-w,y);mc.bezierCurveTo(210-w*.55,y-h-16,210-w*.25,y-h-14,210,y-h-4);mc.bezierCurveTo(210+w*.25,y-h-14,210+w*.55,y-h-16,210+w,y);mc.bezierCurveTo(210+w*.45,y+h+18,210-w*.45,y+h+18,210-w,y);mc.closePath();mc.fill();
   mc.fillStyle="#351c20";mc.beginPath();mc.ellipse(210,y,Math.max(1,w-12),Math.max(1,h-4),0,0,Math.PI*2);mc.fill();
   if(pose.teeth>.05&&h>7){mc.save();mc.beginPath();mc.ellipse(210,y,w-12,h-4,0,0,Math.PI*2);mc.clip();mc.fillStyle="#e6d7cd";mc.fillRect(210-w,y-h+4,2*w,Math.max(2,h*pose.teeth));mc.restore();}
   if(pose.open===0){mc.strokeStyle="#532d2b";mc.lineWidth=2;mc.beginPath();mc.moveTo(210-w,y);mc.quadraticCurveTo(210,y+3,210+w,y);mc.stroke();}
 }
 async function run(keep=false){
   if(!source||busy)return;const g=generation;progress(true);status("Projection en cours");message("Comparaison acoustique locale et génération des poses…");
   try{const r=await task("timeline",compact(source),{calibrations,overrides});if(g!==generation)return;render(r,keep);status("Chronologie prête");message(r.frames.every(f=>f.key==="KEEP"||f.key==="REST")?"Aucune forme suffisamment distincte. La chronologie conserve intégralement l’original. Essayez une piste vocale isolée ou des corrections manuelles.":"Chronologie expérimentale prête. Vérifiez les candidats avant de modifier la vidéo. Les zones grises préservent la source.",true);}
   catch(e){if(g===generation){status("Erreur");message(e.message,false,true);}}
   finally{if(g===generation)progress(false);}
 }
 function selection(){
   if(!result)throw new Error("Lancez une analyse.");
   const startMs=Number($("phonStart").value),endMs=Number($("phonEnd").value),key=$("phonLabel").value;
   if(!$("phonStart").value||!$("phonEnd").value||!Number.isFinite(startMs)||!Number.isFinite(endMs)||endMs<=startMs||endMs-startMs<10||startMs<source.offsetMs||endMs>source.offsetMs+source.durationMs+.001)throw new Error("Choisissez un intervalle valide de 10 ms minimum sur la piste.");
   return {startMs,endMs,key};
 }
 $("phonRun").onclick=()=>run();
 $("phonStop").onclick=()=>{generation++;stopWorker();progress(false);status(result?"Chronologie prête":"Interrompu");message("Calcul interrompu. Aucun média modifié.");};
 $("phonSelfTest").onclick=async()=>{
   if(busy)return;reset(null,null,true);const g=generation;progress(true);status("Autotest");message("Synthèse de sept voyelles et d’une tonalité témoin…");
   try{const d=await task("selftest");if(g!==generation)return;source=d.analysis;info={name:"Voyelles synthétiques",kind:"test",fixture:true};isDemo=true;
     demoURL=URL.createObjectURL(new Blob([A.wav(d.pcm)],{type:"audio/wav"}));demoPlayer.src=demoURL;demoPlayer.hidden=false;
     render(d.timeline);status(d.passed?"Autotest validé":"Autotest à revoir");message(d.matched+" / "+d.total+" voyelles synthétiques retrouvées au centre; silence "+(d.quiet?"préservé":"non préservé")+"; tonalité pure "+(d.rejected?"rejetée":"non rejetée")+". Ce test ne mesure pas la précision sur une voix réelle.",d.passed,!d.passed);
   }catch(e){if(g===generation){status("Autotest échoué");message(e.message,false,true);}}finally{if(g===generation)progress(false);}
 };
 $("phonSeek").oninput=()=>seek(current());
 canvas.onclick=e=>{if(!result)return;const b=canvas.getBoundingClientRect();seek(source.offsetMs+source.durationMs*Math.min(1,Math.max(0,((e.clientX-b.left)/b.width*1000-20)/960)));};
 for(const p of [player,demoPlayer])p.addEventListener("timeupdate",()=>{if(result&&p===(isDemo?demoPlayer:player))seek(p.currentTime*1000+source.offsetMs,false);});
 $("phonMarkStart").onclick=()=>{$("phonStart").value=Math.round(current());};
 $("phonMarkEnd").onclick=()=>{$("phonEnd").value=Math.min(source.offsetMs+source.durationMs,Math.round(current()));};
 $("phonApply").onclick=()=>{if(busy)return;try{if(overrides.length>=1000)throw new Error("Limite de corrections atteinte.");overrides.push(selection());run(true);}catch(e){message(e.message,false,true);}};
 $("phonUndo").onclick=()=>{if(busy||!overrides.length)return;overrides.pop();run(true);};
 $("phonCalibrate").onclick=()=>{if(busy)return;try{if(calibrations.length>=120)throw new Error("Limite de références atteinte.");const s=selection();calibrations.push(...P.calibration(source,s.startMs,s.endMs,s.key));run(true);}catch(e){message(e.message,false,true);}};
 $("phonResetCal").onclick=()=>{if(busy)return;calibrations=[];run(true);};
 $("phonExport").onclick=()=>{
   if(!result||busy)return;const payload={...result,analysis:{name:info.name,kind:info.kind,fixture:info.fixture},overrides,calibrations,shapes:P.shapes};
   const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:"application/json"})),a=document.createElement("a");a.href=url;a.download=isDemo?"MEYDEN_Phonetics_Autotest.json":"MEYDEN_Phonetics_Visemes.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
 };
 for(const [key,s] of Object.entries(P.shapes)){const o=document.createElement("option");o.value=key;o.textContent=s.label;$("phonLabel").append(o);}
 reset();
})();

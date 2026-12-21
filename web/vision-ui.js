"use strict";
(()=>{
 const $=id=>document.getElementById(id), V=MeydenVision, canvas=$("visionCanvas"), ctx=canvas.getContext("2d");
 const v=document.createElement("video");v.preload="auto";v.muted=true;v.playsInline=true;
 const captureCanvas=document.createElement("canvas"),captureCtx=captureCanvas.getContext("2d",{willReadFrequently:true});
 let source=null,url=null,generation=0,busy=false,cancelled=false,current=null,frame=null,manual=false,dragStart=null,rows=new Map(),worker=null,seq=0,pending=new Map();
 const labels={"candidate":"Zone proposée — à vérifier","no-face":"Visage non détecté","multiple-faces":"Plusieurs visages possibles — sélection manuelle","no-mouth":"Visage détecté, bouche non localisée","manual":"Zone sélectionnée manuellement","tracked":"Zone suivie — à vérifier","lost":"Suivi interrompu faute de correspondance","selected":"Image prête"};
 const key=t=>Math.round(t*1000);
 const fmt=t=>Math.floor(t/60)+":"+String(Math.floor(t%60)).padStart(2,"0")+"."+Math.floor((t%1)*10);
 const message=(s,kind="")=>{$("visionMessage").textContent=s;$("visionMessage").className="vision-message"+(kind?" "+kind:"")};
 function buttons(){
   const ready=source&&Number.isFinite(v.duration)&&v.duration>0;
   $("visionAnalyse").disabled=!ready||busy;$("visionScan").disabled=!ready||busy;$("visionTime").disabled=!ready||busy;
   $("visionManual").disabled=!frame||busy;$("visionApprove").disabled=!current?.mouth||current.approved||busy;
   $("visionTrack").disabled=!current?.approved||busy||!frame||current.time+.15>=v.duration;
   $("visionStop").disabled=!busy;$("visionExport").disabled=rows.size===0||busy;
   $("visionSelfTest").disabled=busy;$("visionSamples").disabled=busy||!rows.size;
 }
 function status(s){$("visionState").textContent=s;}
 function createWorker(){
   if(worker)return worker;
   if(typeof Worker!=="function")return null;
   try{
     worker=new Worker("./vision-worker.js?v=1.0.0");
     worker.onmessage=({data})=>{const p=pending.get(data.id);if(!p)return;pending.delete(data.id);data.error?p.reject(new Error(data.error)):p.resolve(data.result)};
     worker.onerror=()=>{const old=worker;worker=null;old?.terminate();for(const p of pending.values())p.reject(new Error("Worker interrompu."));pending.clear();};
     return worker;
   }catch{return null}
 }
 async function compute(kind,f,p=null,region=null){
   const w=createWorker();
   if(w){
     const cur=f.data.slice().buffer,prev=p?.data.slice().buffer,id=++seq;
     try{return await new Promise((resolve,reject)=>{
       pending.set(id,{resolve,reject});
       try{w.postMessage({id,kind,width:f.width,height:f.height,current:cur,previous:prev,region},prev?[cur,prev]:[cur]);}
       catch(e){pending.delete(id);reject(e);}
     })}catch(e){if(worker===w){w.terminate();worker=null;}}
   }
   await new Promise(r=>setTimeout(r,0));
   return kind==="track"?V.matchRegion(p.data,f.data,f.width,f.height,region):V.analyse(f.data,f.width,f.height);
 }
 function waitEvent(target,event,timeout=15000){
   return new Promise((resolve,reject)=>{
     const timer=setTimeout(()=>{clear();reject(new Error("Délai de lecture vidéo dépassé."));},timeout);
     const clear=()=>{clearTimeout(timer);target.removeEventListener(event,ok);target.removeEventListener("error",fail);};
     const ok=()=>{clear();resolve();},fail=()=>{clear();reject(new Error("Le navigateur ne peut pas décoder ce fichier vidéo."));};
     target.addEventListener(event,ok,{once:true});target.addEventListener("error",fail,{once:true});
   });
 }
 async function capture(time,g){
   if(g!==generation)throw new Error("Source changée.");
   if(v.readyState<2)await waitEvent(v,"loadeddata");
   const target=Math.max(0,Math.min(time,Math.max(0,v.duration-.04)));
   if(Math.abs(v.currentTime-target)>.015||v.seeking){const p=waitEvent(v,"seeked");v.currentTime=target;await p;}
   if(g!==generation)throw new Error("Source changée.");
   const k=Math.min(1,768/Math.max(v.videoWidth,v.videoHeight));
   captureCanvas.width=Math.max(1,Math.round(v.videoWidth*k));captureCanvas.height=Math.max(1,Math.round(v.videoHeight*k));
   captureCtx.drawImage(v,0,0,captureCanvas.width,captureCanvas.height);
   return captureCtx.getImageData(0,0,captureCanvas.width,captureCanvas.height);
 }
 function draw(temp=null){
   if(!frame)return;
   canvas.width=frame.width;canvas.height=frame.height;ctx.putImageData(frame,0,0);
   const stroke=(r,color,ellipse)=>{if(!r)return;const b=V.denormalize(r,frame.width,frame.height);ctx.strokeStyle=color;ctx.lineWidth=Math.max(1.5,frame.width/260);ctx.beginPath();
      if(ellipse){ctx.ellipse(b.x+b.w/2,b.y+b.h/2,b.w/2,b.h/2,0,0,Math.PI*2);ctx.fillStyle="rgba(255,110,48,.18)";ctx.fill();}
      else ctx.rect(b.x,b.y,b.w,b.h);ctx.stroke();};
   if(current?.face)stroke(current.face,"#74dba5",false);
   else for(const f of current?.faces||[])stroke(f,"#9299a2",false);
   if(temp)stroke(temp,"#ffbd7d",true);else if(current?.mouth)stroke(current.mouth,current.approved?"#74dba5":"#ff7938",true);
 }
 function refresh(){
   const list=[...rows.values()].sort((a,b)=>a.time-b.time);
   const counts={samples:list.length,faces:list.filter(r=>r.face).length,candidates:list.filter(r=>r.mouth).length,approved:list.filter(r=>r.approved).length};
   $("visionCount").textContent=counts.samples;
   $("visionFaces").textContent=counts.faces;
   $("visionCandidates").textContent=counts.candidates;
   $("visionApproved").textContent=counts.approved;
   const sel=$("visionSamples");sel.replaceChildren(new Option("Choisir une image analysée",""));
   for(const r of list)sel.add(new Option(fmt(r.time)+" · "+(r.approved?"Validée":labels[r.status]||r.status),String(key(r.time))));
   if(current&&rows.has(key(current.time)))sel.value=String(key(current.time));
   buttons();
 }
 function put(r,f,{save=true}={}){
   current=r;frame=f;
   $("visionCanvas").hidden=false;$("visionEmpty").hidden=true;
   $("visionTime").value=String(r.time);$("visionTimeText").textContent=fmt(r.time);
   $("visionManual").textContent="Sélectionner la bouche";
   manual=false;dragStart=null;canvas.classList.remove("selecting");
   if(save)rows.set(key(r.time),r);
   draw();
   status(r.approved?"Zone validée":labels[r.status]||"Image prête");
   refresh();
   // Send the exact native decoded image only when the current region was explicitly approved.
   let detail=null;
   if(r.approved&&r.mouth&&source&&v.readyState>=2&&Math.abs(v.currentTime-r.time)<.085){
     if(v.videoWidth*v.videoHeight<=2073600){
       const native=document.createElement("canvas");native.width=v.videoWidth;native.height=v.videoHeight;
       const nctx=native.getContext("2d",{willReadFrequently:true});nctx.drawImage(v,0,0);
       detail={image:nctx.getImageData(0,0,native.width,native.height),region:{x:r.mouth.x,y:r.mouth.y,w:r.mouth.w,h:r.mouth.h},time:r.time,approved:true,sourceName:source.name};
     }else detail={unsupported:true};
   }
   window.dispatchEvent(new CustomEvent("meyden:vision-region",{detail}));
 }
 async function loadSource(file){
   generation++;cancelled=true;const g=generation;
   source=file;rows.clear();current=null;frame=null;manual=false;busy=false;
   if(url)URL.revokeObjectURL(url);v.pause();url=URL.createObjectURL(file);
   $("visionCanvas").hidden=true;$("visionEmpty").hidden=false;status("Chargement");
   $("visionTime").max="0";$("visionTime").value="0";$("visionTimeText").textContent="0:00.0";refresh();
   try{
     const p=waitEvent(v,"loadedmetadata");v.src=url;v.load();await p;
     if(g!==generation)return;
     if(!Number.isFinite(v.duration)||v.duration<=0)throw new Error("Durée vidéo indéterminée.");
     $("visionTime").max=String(Math.max(0,v.duration-.05));$("visionTime").value="0";
     status("Source prête");message("Choisissez une image à analyser ou lancez le balayage. Toutes les propositions de masque doivent être vérifiées.");
   }catch(e){if(g===generation){source=null;status("Lecture impossible");message(e.message,"err");}}
   buttons();
 }
 window.addEventListener("meyden:source",e=>loadSource(e.detail.file));
 $("visionTime").addEventListener("input",()=>{$("visionTimeText").textContent=fmt(Number($("visionTime").value))});
 function begin(){busy=true;cancelled=false;manual=false;canvas.classList.remove("selecting");buttons();}
 function finish(g){if(g===generation){busy=false;buttons();}}
 $("visionAnalyse").onclick=async()=>{
   const g=generation,t=Number($("visionTime").value);begin();message("Analyse locale du visage et de la bouche…");status("Analyse");
   try{const f=await capture(t,g),r=await compute("analyse",f);if(g!==generation||cancelled)return;
     put({...r,time:t,approved:false},f);
     message(r.mouth?"Vérifiez que l’ellipse orange couvre la bouche. Corrigez-la manuellement au besoin, puis validez.": "Aucune zone fiable proposée. Sélectionnez précisément la bouche sur l’image si elle est visible.");
   }catch(e){if(g===generation)message(e.message,"err");}finally{finish(g)}
 };
 $("visionScan").onclick=async()=>{
   if(!source||busy)return;const g=generation;begin();status("Balayage");
   const step=Math.max(2,Math.ceil(v.duration/120));const total=Math.min(120,Math.ceil(v.duration/step));const tracker=new V.Tracker();let done=0;
   try{
     for(let i=0;i<total;i++){
       if(cancelled||g!==generation)break;
       const t=Math.min(i*step,v.duration-.05);message("Analyse "+(i+1)+"/"+total+" · "+fmt(t)+" (une image tous les "+step+" s)");
       const f=await capture(t,g),r=await compute("analyse",f);if(cancelled||g!==generation)break;
       const row={...tracker.update(r,t),approved:false};
       if(!rows.get(key(t))?.approved)rows.set(key(t),row);done++;
       if(i===0)put(rows.get(key(t)),f);else refresh();
     }
     if(g!==generation)return;
     const first=[...rows.values()].find(r=>r.mouth)||[...rows.values()][0];
     if(first&&!cancelled)put(first,await capture(first.time,g));
     status(cancelled?"Balayage arrêté":"Balayage terminé");
     message(done+" images examinées. Les résultats sont des échantillons, pas une analyse image par image. Ouvrez chaque proposition pour la vérifier.");
   }catch(e){if(g===generation){status("Balayage interrompu");message(e.message,"err");}}finally{finish(g)}
 };
 $("visionStop").onclick=()=>{cancelled=true;message("Arrêt demandé, fin du calcul en cours…")};
 $("visionSamples").onchange=async()=>{
   const val=$("visionSamples").value;if(!val)return;const r=rows.get(Number(val));if(!r||busy)return;const g=generation;begin();
   try{const f=await capture(r.time,g);if(g===generation&&!cancelled)put(r,f,{save:false});}catch(e){if(g===generation)message(e.message,"err");}finally{finish(g)}
 };
 $("visionManual").onclick=()=>{
   if(!frame||busy)return;manual=!manual;dragStart=null;canvas.classList.toggle("selecting",manual);
   $("visionManual").textContent=manual?"Annuler la sélection":"Sélectionner la bouche";
   message(manual?"Encadrez uniquement les lèvres : maintenez et glissez sur l’image.":"Sélection manuelle annulée.");draw();
 };
 const coords=e=>{const r=canvas.getBoundingClientRect();return{x:Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))}};
 const rect=(a,b)=>({x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(a.x-b.x),h:Math.abs(a.y-b.y)});
 canvas.addEventListener("pointerdown",e=>{if(!manual||busy||!frame)return;e.preventDefault();dragStart=coords(e);canvas.setPointerCapture(e.pointerId)});
 canvas.addEventListener("pointermove",e=>{if(dragStart)draw(rect(dragStart,coords(e)))});
 canvas.addEventListener("pointercancel",()=>{dragStart=null;draw()});
 canvas.addEventListener("pointerup",e=>{
   if(!dragStart||!manual)return;const r=rect(dragStart,coords(e));dragStart=null;
   if(r.w*frame.width<8||r.h*frame.height<5){message("Sélection trop petite. Entourez les lèvres.","err");draw();return;}
   if(r.w>.55||r.h>.40){message("Sélection trop large. Ciblez uniquement les lèvres.","err");draw();return;}
   const row={...current,mouth:{...r,method:"manual",status:"candidate"},status:"manual",approved:false};
   put(row,frame);message("Zone manuelle prête. Validez-la après vérification.");
 });
 $("visionApprove").onclick=()=>{
   if(!current?.mouth||busy||current.approved)return;
   put({...current,approved:true,status:current.status},frame);
   message("Zone validée pour cette image seulement. Le fichier original n’a pas été modifié.");
 };
 $("visionTrack").onclick=async()=>{
   if(!current?.approved||!frame||busy)return;
   const g=generation,seed=current;let prev=frame,region=current.mouth,last=seed,traced=0;begin();status("Suivi");
   try{
     for(let step=1;step<=10;step++){
       const t=seed.time+step*.2;if(t>=v.duration-.04||cancelled||g!==generation)break;
       message("Suivi "+step+"/10 · "+fmt(t)+" — propositions non validées");
       const f=await capture(t,g),r=await compute("track",f,prev,region);if(cancelled||g!==generation)break;
       if(!r){rows.set(key(t),{time:t,face:null,faces:[],mouth:null,status:"lost",approved:false});break;}
       const row={time:t,face:null,faces:[],mouth:r,status:"tracked",approved:false};if(!rows.get(key(t))?.approved)rows.set(key(t),row);
       last=rows.get(key(t));traced++;prev=f;region=r;
     }
     if(g!==generation)return;
     if(traced)put(last,prev,{save:false});else draw();
     status(cancelled?"Suivi arrêté":"Suivi terminé");
     message(traced+" zones mesurées à partir du point validé. Le suivi s’arrête à la première correspondance incertaine. Validez chaque proposition.");
     refresh();
   }catch(e){if(g===generation){status("Suivi interrompu");message(e.message,"err");}}finally{finish(g)}
 };
 $("visionExport").onclick=()=>{
   const payload={version:V.version,source:source.name,width:v.videoWidth,height:v.videoHeight,duration:v.duration,coordinates:"normalized-0-to-1",note:"Regions proposed from sampled frames; only approved:true signifies manual validation, not verified lip sync.",frames:[...rows.values()].sort((a,b)=>a.time-b.time)};
   const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="MEYDEN_Vision_Analyse.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 $("visionSelfTest").onclick=async()=>{
   const g=generation;begin();status("Autotest");message("Vérification du détecteur sur image uniforme et du masque…");
   try{
     const w=96,h=96,f=new ImageData(w,h);f.data.fill(127);
     for(let i=3;i<f.data.length;i+=4)f.data[i]=255;
     const r=await compute("analyse",f);
     const m=V.makeMask(w,h,{x:35,y:45,w:26,h:16});let outside=0,inside=0;
     for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(m[y*w+x]){if(x<35||x>=61||y<45||y>=61)outside++;else inside++;}
     if(r.status!=="no-face"||outside||!inside)throw new Error("Échec du contrôle de référence.");
     if(g!==generation||cancelled)return;
     status("Autotest validé");message("Contrôle réussi : aucun visage inventé sur une image uniforme, "+inside+" pixels dans le masque synthétique, zéro hors zone. Importez une vidéo pour tester les détections réelles.","ok");
   }catch(e){if(g===generation){status("Autotest échoué");message(e.message,"err");}}finally{finish(g)}
 };
 buttons();
})();

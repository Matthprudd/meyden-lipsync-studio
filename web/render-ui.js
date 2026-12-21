"use strict";
(()=>{
 const $=id=>document.getElementById(id),M=MeydenRenderMP4,R=MeydenRender,Loss=MeydenLossless,video=$("renderVideo");
 let source=null,parsed=null,entries=[],result=null,url=null,previewUrl=null,busy=false,generation=0,stopped=false;
 const status=s=>$("renderState").textContent=s,message=(s,kind="")=>{$("renderMessage").textContent=s;$("renderMessage").className="audio-message"+(kind?" "+kind:"");};
 const count=n=>n.toLocaleString("fr-CA");
 function controls(){
   $("renderStart").disabled=busy||!parsed||!entries.length||!$("renderConsent").checked;$("renderCopy").disabled=busy||!source;
   $("lossStart").disabled=busy||!parsed||!entries.length;$("lossTest").disabled=busy;$("lossInterpolate").disabled=busy;$("renderTest").disabled=busy;$("renderCancel").disabled=!busy;$("renderConsent").disabled=busy;$("renderDownload").disabled=busy||!result;
   $("renderPlanExport").disabled=busy||!entries.length;$("renderPlanImport").disabled=busy||!parsed;
   $("renderPlanClear").disabled=busy||!entries.length;
   $("renderPlanCount").textContent=entries.length+" retouche(s) validée(s)";
 }
 function clearOutput(){result=null;if(url)URL.revokeObjectURL(url);url=null;if(previewUrl)URL.revokeObjectURL(previewUrl);previewUrl=null;$("lossPreview").hidden=true;$("lossPreview").removeAttribute("src");video.pause();video.removeAttribute("src");video.load();video.hidden=true;$("renderStats").hidden=true;controls();}
 function list(){
   $("renderList").replaceChildren();
   entries.sort((a,b)=>a.time-b.time);
   for(const e of entries){const li=document.createElement("li"),span=document.createElement("span"),remove=document.createElement("button");
     span.textContent=e.time.toFixed(3)+" s · "+(e.label||e.pose.viseme||"Pose manuelle");remove.textContent="Retirer";remove.className="secondary";remove.disabled=busy;remove.onclick=()=>{entries=entries.filter(x=>x!==e);clearOutput();list();message("Plan mis à jour.");};li.append(span,remove);$("renderList").append(li);}
   $("renderEmpty").hidden=entries.length>0;controls();
 }
 async function load(file){
   generation++;stopped=true;busy=false;source=file;parsed=null;entries=[];clearOutput();list();$("renderConsent").checked=false;
   const g=generation;status("Inspection MP4");message("Lecture locale des pistes et de la chronologie…");$("renderSourceInfo").textContent=file.name;
   try{if(file.size>M.MAX_BYTES)throw new Error("Limite de traitement MP4 : 128 Mo.");
     const a=new Uint8Array(await file.arrayBuffer());if(g!==generation)return;parsed=M.parse(a);
     status("Source compatible");$("renderSourceInfo").textContent=parsed.width+" × "+parsed.height+" · "+count(parsed.samples.length)+" images · "+parsed.seconds.toFixed(3)+" s · "+count(parsed.audio.metadata.packets)+" paquets AAC";
     message("Préparez vos retouches dans Vision et LipMotion, puis ajoutez-les au plan. Sans retouche, vous pouvez copier le fichier original intact.");
   }catch(e){if(g===generation){status("Format non compatible");message(e.message+" La copie originale reste disponible.","err");}}
   if(g===generation)controls();
 }
 window.addEventListener("meyden:source",e=>load(e.detail.file));
 window.addEventListener("meyden:render-plan-add",e=>{
   if(busy||!parsed||e.detail.file!==source){message("Source non prête ou rendu en cours. Recommencez après inspection.","err");return;}
   try{
     const item=e.detail.entry,i=R.indexAt(parsed,item.time),next=entries.filter(q=>R.indexAt(parsed,q.time)!==i);
     next.push(item);R.planMap(parsed,next);entries=next;clearOutput();list();status("Plan prêt");message("Image "+(i+1)+" ajoutée. Les images sans correction restent intactes avant l’encodage.","ok");
   }catch(err){message(err.message,"err");}
 });
 $("renderPlanClear").onclick=()=>{if(busy)return;entries=[];clearOutput();list();message("Plan vidé. La source n’a pas été modifiée.");};
 $("renderConsent").onchange=controls;
 function progress(p){$("renderProgress").hidden=false;$("renderProgress").max=p.total;$("renderProgress").value=p.done;message("Image "+count(p.done)+" / "+count(p.total)+" · "+count(p.edited)+" retouche(s) · "+count(p.skipped)+" ignorée(s)."+(p.bytes?" · "+(p.bytes/1048576).toFixed(1)+" Mo PNG":""));}
 function show(r,fixture=false){
   clearOutput();result=r;result.fixture=fixture;
   const blob=r.blob||new Blob([r.bytes],{type:r.originalExact&&source?.type?source.type:"video/mp4"});
   url=URL.createObjectURL(blob);
   if(r.lossless){if(r.preview){previewUrl=URL.createObjectURL(r.preview);$("lossPreview").src=previewUrl;$("lossPreview").hidden=false;}}
   else{video.src=url;video.hidden=false;video.load();}
   $("renderStats").hidden=false;
   $("renderFrames").textContent=count(r.frames??0)||(source?"—":"0");
   $("renderEdited").textContent=count(r.framesEdited??0);
   $("renderSkipped").textContent=count(r.framesSkipped??0);
   $("renderAAC").textContent=r.audioExact?(r.audioPackets?count(r.audioPackets)+" paquets identiques":"Copie fichier intégrale"):"—";
   $("renderBeforeAudit").textContent=r.originalExact?"Fichier identique":count(r.changedOutside??0)+" pixel(s) hors masque modifié(s)";
   $("renderPostAudit").textContent=r.originalExact?"Fichier identique":r.lossless?"0 sur "+count(r.outsideChecked)+" pixels hors masque · "+count(r.verifiedFrames)+" images vérifiées":r.postEncodeSample?.outsideChanged!=null?count(r.postEncodeSample.outsideChanged)+" / "+count(r.postEncodeSample.outside)+" pixels hors masque différents (image 1)":r.postEncodeSample?.error?"Diagnostic non disponible":"Non mesuré";
   $("renderSize").textContent=(blob.size/1048576).toFixed(2)+" Mo";
   $("renderFormat").textContent=r.originalExact?"Original non réencodé":r.lossless?"MOV PNG/AAC sans perte":"MP4 AVC/AAC";
   controls();
 }
 function begin(label){busy=true;stopped=false;clearOutput();list();status(label);$("renderProgress").hidden=false;$("renderProgress").value=0;controls();return generation;}
 function finish(g){if(g===generation){busy=false;$("renderProgress").hidden=true;list();controls();}}
 $("renderStart").onclick=async()=>{
   if(!parsed||!entries.length||!$("renderConsent").checked||busy)return;
   const g=begin("Rendu local");
   try{
     const r=await R.render(parsed.a,entries.slice(),{allowReencode:true,onProgress:p=>{if(g===generation)progress(p)},cancelled:()=>g!==generation||stopped});
     if(g!==generation||stopped)return;show(r);status(r.originalExact?"Original conservé":"MP4 assemblé");message(r.warning,r.originalExact?"ok":"");
   }catch(e){if(g===generation){status(stopped?"Interrompu":"Rendu refusé");message(e.message,"err");}}finally{finish(g);}
 };
 async function runLoss(fixture=false){
   if(busy||!fixture&&(!parsed||!entries.length))return;
   const g=begin(fixture?"Autotest sans perte":"Rendu PNG sans perte");
   const options={interpolate:$("lossInterpolate").checked,onProgress:p=>{if(g===generation)progress(p);},cancelled:()=>g!==generation||stopped};
   try{
     const r=fixture?await Loss.selfTest(Uint8Array.from(atob(MeydenRenderFixture),c=>c.charCodeAt(0)),options.onProgress,options.cancelled):await Loss.render(parsed.a,entries.slice(),options);
     if(g!==generation||stopped)return;
     show({...r,lossless:true},fixture);status(fixture?"Autotest strict validé":"MOV strict assemblé");message(r.warning+" "+count(r.interpolated)+" image(s) interpolée(s) / "+count(r.interpolationProposed)+" proposée(s). L’aperçu est une image PNG vérifiée, non la lecture du MOV.","ok");
   }catch(e){if(g===generation){status(stopped?"Interrompu":"Rendu strict refusé");message(e.message,"err");}}finally{finish(g);}
 }
 $("lossStart").onclick=()=>runLoss(false);
 $("lossTest").onclick=()=>runLoss(true);
 $("renderCopy").onclick=()=>{
   if(!source||busy)return;
   show({blob:source,frames:parsed?.samples.length??0,framesEdited:0,framesSkipped:0,audioPackets:parsed?.audio.metadata.packets??0,audioExact:true,originalExact:true});
   status("Copie originale prête");message("Le téléchargement reprend le fichier importé sans modifier un seul octet.","ok");
 };
 $("renderTest").onclick=async()=>{
   if(busy)return;const g=begin("Autotest Render");
   try{
     const fixture=Uint8Array.from(atob(MeydenRenderFixture),c=>c.charCodeAt(0)),r=await R.selfTest(fixture,p=>{if(g===generation)progress(p)},()=>g!==generation||stopped);
     if(g!==generation||stopped)return;
     if(r.codecPassed){show(r.result,true);status("Autotest complet validé");message("MP4 synthétique : "+r.frames+" images, "+r.audioPackets+" paquets AAC conservés, une image retouchée. Contrôle RGBA hors masque avant encodage réussi. Le diagnostic après encodage porte sur l’image 1.","ok");}
     else{show({...r.muxResult,framesEdited:0,framesSkipped:0,changedOutside:0,originalExact:false},true);status("Remux validé · encodeur non validé");message("Assemblage MP4 vérifié : "+r.frames+" images et "+r.audioPackets+" paquets AAC identiques. Encodage WebCodecs non validé : "+(r.codecError||"Le test n’a produit aucune retouche vérifiée."),"err");}
   }catch(e){if(g===generation){status("Autotest échoué");message(e.message,"err");}}finally{finish(g);}
 };
 $("renderCancel").onclick=()=>{stopped=true;status("Arrêt demandé");message("Arrêt du traitement dès la prochaine opération terminée.");};
 $("renderDownload").onclick=()=>{if(!url||!result||busy)return;const a=document.createElement("a");a.href=url;a.download=result.lossless?(result.fixture?"MEYDEN_Lossless_Autotest.mov":"MEYDEN_Render_Lossless.mov"):result.fixture?"MEYDEN_Render_Autotest.mp4":result.originalExact?source.name:"MEYDEN_Render_V1.mp4";a.click();};
 const downloadPlan=async()=>{
   if(!parsed||busy||!entries.length)return;const g=generation,bytes=await crypto.subtle.digest("SHA-256",parsed.a);
   if(g!==generation)return;
   const sha=Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,"0")).join(""),payload={version:"1.0.0",sourceSha256:sha,width:parsed.width,height:parsed.height,entries};
   const link=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:"application/json"})),a=document.createElement("a");a.href=link;a.download="MEYDEN_Render_Plan.json";a.click();setTimeout(()=>URL.revokeObjectURL(link),2000);
 };
 $("renderPlanExport").onclick=()=>downloadPlan().catch(e=>message(e.message,"err"));
 $("renderPlanImport").onchange=async()=>{
   const file=$("renderPlanImport").files[0];$("renderPlanImport").value="";if(!file||!parsed||busy)return;const g=generation;
   try{if(file.size>4*1024*1024)throw new Error("Plan trop volumineux.");const p=JSON.parse(await file.text()),sha=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",parsed.a)),x=>x.toString(16).padStart(2,"0")).join("");
     if(g!==generation)return;if(p.version!=="1.0.0"||p.sourceSha256!==sha)throw new Error("Le plan n’appartient pas à cette vidéo.");
     R.planMap(parsed,p.entries);entries=p.entries;clearOutput();list();status("Plan importé");message("Plan vérifié par empreinte SHA-256 de la source. Vérifiez les corrections avant de lancer le rendu.","ok");
   }catch(e){if(g===generation)message(e.message,"err");}
 };
 video.addEventListener("error",()=>{if(result)message("Fichier assemblé, mais la lecture de prévisualisation a échoué sur cet appareil.","err");});
 list();
})();

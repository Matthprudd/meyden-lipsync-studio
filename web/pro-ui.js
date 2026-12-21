"use strict";
(()=>{
 const $=id=>document.getElementById(id),P=MeydenProMedia,T=MeydenProTile,S=MeydenProStream,R=MeydenRender,Ph=MeydenPhonetics,Auto=MeydenProAuto,Words=MeydenTimedLyrics;
 let file=null,info=null,prepared=null,busy=false,stopped=false,generation=0,previewUrl=null,frame=null,region=null,drag=null,plan=[],output=null,streamPreviewUrl=null,vocals=null,timeline=null,autoPlan=null,lyrics=null,instrumental=null,separated=null,voiceUrls=[];
 const fmt=n=>n.toLocaleString("fr-CA"),size=n=>n>=1024**3?(n/1024**3).toFixed(2)+" Gio":(n/1024**2).toFixed(2)+" Mio";
 const status=(s,m,kind="")=>{$("proState").textContent=s;$("proMessage").textContent=m;$("proMessage").className="audio-message"+(kind?" "+kind:"");};
 function controls(){
   const available=typeof window.showSaveFilePicker==="function"||typeof navigator.storage?.getDirectory==="function";
   $("proNeuralRun").disabled=busy||!prepared||!$("proNeuralConsent").checked;$("proNeuralModel").disabled=busy;$("proNeuralConsent").disabled=busy;$("proAudio").disabled=busy||!prepared;$("proVoiceRun").disabled=busy||!prepared;$("proVoiceTest").disabled=busy;$("proVoiceClear").disabled=busy||!instrumental;$("proInstrumental").disabled=busy;$("proVoiceUse").disabled=busy||!separated?.accepted||!!vocals;$("proVoiceSave").disabled=busy||!separated;$("proVocals").disabled=busy;$("proClearVocals").disabled=busy||!vocals;$("proGuide").disabled=busy||!timeline;$("proStreamTest").disabled=busy;$("proCapture").disabled=busy||!prepared||$("proVideo").readyState<2||$("proVideo").hidden;
   $("proAdd").disabled=busy||!frame||!region||!prepared;$("proPreviewPose").disabled=$("proAdd").disabled;
   $("proClear").disabled=busy||!plan.length;$("proRender").disabled=busy||!prepared||(!plan.length&&!autoPlan?.approved)||!available;
   $("proAuto").disabled=busy||!prepared;$("proLyrics").disabled=busy;$("proLyricsClear").disabled=busy||!lyrics;$("proAutoTest").disabled=busy;$("proAutoClear").disabled=busy||!autoPlan;$("proAutoApprove").disabled=busy||!autoPlan?.entries.size;$("proAutoSample").disabled=busy;$("proDownload").disabled=busy||!output;
   $("proPose").disabled=busy;$("proOpen").disabled=busy;$("proStrength").disabled=busy;$("proInterpolate").disabled=busy;
   $("proPlanCount").textContent=plan.length+" pose(s) validée(s)";
   $("proFile").disabled=busy;$("proProbe").disabled=busy||!info;$("proCopy").disabled=busy||!file||file.size>P.MAX_FILE||typeof window.showSaveFilePicker!=="function";
   $("proTest").disabled=busy;$("proCancel").disabled=!busy;
   $("proDisk").textContent=typeof window.showSaveFilePicker==="function"?"Écriture directe vers un fichier disponible dans ce navigateur.":typeof navigator.storage?.getDirectory==="function"?"Écriture dans le stockage privé du navigateur, sous réserve du quota.":"Aucun stockage progressif compatible ; inspection et autotests restent disponibles.";
 }
 function clear(){clearAuto();clearVoice();instrumental=null;$("proInstrumental").value="";$("proInstrumentalName").textContent="Instrumental du même morceau · facultatif";lyrics=null;$("proLyrics").value="";$("proLyricsName").textContent="Paroles françaises horodatées (SRT/VTT) · facultatif";info=null;prepared=null;timeline=null;vocals=null;$("proVocals").value="";$("proVocalsName").textContent="Audio de la vidéo · voix isolée facultative";$("proGuide").checked=false;$("proAudioInfo").textContent="Aucune analyse audio Pro.";frame=null;region=null;drag=null;plan=[];listPlan();clearStream();$("proFrame").hidden=true;$("proPosePreview").hidden=true;$("proFrameInfo").textContent="Aucune image capturée.";$("proStats").hidden=true;$("proTestStats").hidden=true;$("proTracks").replaceChildren();if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=null;}$("proVideo").removeAttribute("src");$("proVideo").hidden=true;}
 async function load(f){
   if(!f||busy)return;const g=++generation;clear();file=f;busy=true;stopped=false;controls();$("proName").textContent=f.name+" · "+size(f.size);status("Inspection","Lecture des en-têtes et tables d’index, sans charger la vidéo entière…");
   try{
     const r=await P.inspect(f);if(g!==generation||stopped)return;info=r;let reason="";try{prepared=S.prepare(r);}catch(e){reason=e.message;}const v=r.tracks.find(t=>t.type==="vide");$("proSize").textContent=size(r.size);$("proDims").textContent=v.width+" × "+v.height; $("proDuration").textContent=v.presentationSeconds.toFixed(3)+" s";$("proFrames").textContent=fmt(v.samples);$("proRate").textContent=v.framesPerSecond.toFixed(2)+" i/s";$("proCodec").textContent=v.codec;$("proMeta").textContent=fmt(r.metadataBytes)+" octets";$("proOffsets").textContent=r.tracks.some(t=>t.offset64)?"64 bits (co64)":"32 bits (stco)";
     for(const t of r.tracks){const li=document.createElement("li");li.textContent=(t.type==="vide"?"Vidéo":t.type==="soun"?"Audio":t.type)+" · "+t.codec+" · "+fmt(t.samples)+" échantillons · "+size(t.totalBytes);$("proTracks").append(li);}
     $("proStats").hidden=false;status(prepared?"Source Pro compatible":"Inspection uniquement",prepared?"Index prêt pour le rendu progressif. Lancez AutoSync pour proposer les retouches sur tout le clip, ou créez des poses manuelles ciblées.":reason,""+(prepared?"ok":""));
     previewUrl=URL.createObjectURL(f);$("proVideo").src=previewUrl;$("proVideo").hidden=false;
   }catch(e){if(g===generation&&!stopped)status("Inspection refusée",e.message,"err");}finally{if(g===generation){busy=false;controls();}}
 }
 $("proFile").onchange=()=>load($("proFile").files[0]);
 window.addEventListener("meyden:pro-source",e=>{load(e.detail.file);$("proPanel").scrollIntoView({block:"start",behavior:"smooth"});});
 $("proProbe").onclick=async()=>{if(!info||busy)return;const g=generation;busy=true;stopped=false;controls();try{
   const logs=[];for(let i=0;i<info.tracks.length;i++){const t=info.tracks[i];for(const j of [...new Set([0,Math.floor(t.samples/2),t.samples-1])]){if(stopped)throw Error("Lecture interrompue.");const s=t.sample(j),data=await info.readSample(i,j);if(data.length!==s.size)throw Error("Paquet incomplet.");logs.push(t.codec+" #"+(j+1)+" : "+fmt(data.length)+" octets à "+fmt(s.offset));}}
   if(g===generation)status("Paquets vérifiés",logs.join(" · "),"ok");
 }catch(e){if(g===generation)status("Lecture refusée",e.message,"err");}finally{if(g===generation){busy=false;controls();}}};
 $("proTest").onclick=async()=>{if(busy)return;busy=true;stopped=false;controls();status("Autotest 4K","Compositing d’une zone buccale synthétique dans une image native 3 840 × 2 160…");try{
   const t=await T.selfTest();if(stopped)return;$("proTestStats").hidden=false; $("proTestTile").textContent=t.tile.w+" × "+t.tile.h;$("proTestOutside").textContent=fmt(t.audit.outside);$("proTestChanged").textContent=fmt(t.audit.outsideChanged);$("proTestInside").textContent=fmt(t.audit.insideChanged);$("proTestBackend").textContent=t.backend;
   status(t.passed?"Image 4K validée":"Autotest échoué","Test d’une image synthétique uniquement : "+fmt(t.audit.insideChanged)+" pixels modifiés dans le masque, "+fmt(t.audit.outsideChanged)+" à l’extérieur. Pas un encodage de vidéo 4K complète.",t.passed?"ok":"err");
 }catch(e){status("Autotest échoué",e.message,"err");}finally{busy=false;controls();}};
 $("proCopy").onclick=async()=>{if(!file||busy||typeof window.showSaveFilePicker!=="function")return;const src=file;busy=true;stopped=false;controls();try{
   const h=await window.showSaveFilePicker({suggestedName:"COPIE_ORIGINALE_"+src.name,types:[{description:"Vidéo originale",accept:{"video/mp4":[".mp4"],"video/quicktime":[".mov"]}}]});
   const writer=await h.createWritable();$("proProgress").hidden=false;$("proProgress").max=src.size;
   await P.streamCopy(src,writer,{cancelled:()=>stopped,onProgress:p=>{$("proProgress").value=p.done;status("Copie directe",size(p.done)+" / "+size(p.total));}});
   const dest=await h.getFile();if(dest.size!==src.size)throw Error("Taille de copie différente.");
   status("Copie originale terminée","Écriture directe terminée : "+size(dest.size)+". Aucun réencodage vidéo. Taille contrôlée ; le contenu a été copié par blocs, sans audit cryptographique global.","ok");
 }catch(e){status(stopped?"Interrompu":"Copie non terminée",e.name==="AbortError"?"Sélection annulée.":e.message,"err");}finally{busy=false;$("proProgress").hidden=true;controls();}};
 $("proCancel").onclick=()=>{stopped=true;status("Arrêt demandé","Arrêt après la prochaine opération de lecture.");};
 $("proVideo").addEventListener("error",()=>{$("proVideo").hidden=true;controls();});
 $("proVideo").addEventListener("loadeddata",controls);
 function listPlan(){
   const list=$("proPlanList");list.replaceChildren();plan.sort((a,b)=>a.time-b.time);
   for(const e of plan){const li=document.createElement("li"),span=document.createElement("span"),button=document.createElement("button");span.textContent=e.time.toFixed(3)+" s · "+e.label;button.textContent="Retirer";button.className="secondary";button.disabled=busy;button.onclick=()=>{if(!busy){plan=plan.filter(x=>x!==e);listPlan();controls();}};li.append(span,button);list.append(li);}
   $("proPlanCount").textContent=plan.length+" pose(s) validée(s)";
 }
 function clearStream(){output=null;$("proStreamStats").hidden=true;$("proStreamPreview").hidden=true;if(streamPreviewUrl){URL.revokeObjectURL(streamPreviewUrl);streamPreviewUrl=null;}$("proStreamPreview").removeAttribute("src");}
 $("proVocals").onchange=()=>{clearAuto();$("proVoiceUse").checked=false;vocals=$("proVocals").files[0]||null;timeline=null;$("proGuide").checked=false;$("proVocalsName").textContent=vocals?vocals.name:"Audio de la vidéo · voix isolée facultative";$("proAudioInfo").textContent="Relancez l’analyse audio.";controls();};
 $("proClearVocals").onclick=()=>{clearAuto();vocals=null;timeline=null;$("proVocals").value="";$("proGuide").checked=false;$("proVocalsName").textContent="Audio de la vidéo · voix isolée facultative";$("proAudioInfo").textContent="Relancez l’analyse audio.";controls();};
 $("proAudio").onclick=async()=>{if(busy||!prepared)return;clearAuto();busy=true;stopped=false;timeline=null;$("proGuide").checked=false;controls();status("Analyse audio","Extraction AAC par plages et analyse acoustique locale…");try{const r=$("proVoiceUse").checked&&separated&&!vocals?separated:await S.analyseAudio(file,prepared,{vocals,cancelled:()=>stopped});if(stopped)return;timeline=r.timeline;$("proAudioInfo").textContent=fmt(r.accepted)+" / "+fmt(r.total)+" trames avec proposition acoustique (non validée). Le chant et la musique peuvent rendre les propositions erronées. Les trames incertaines seront protégées.";status("Analyse audio prête",r.accepted?"Propositions expérimentales disponibles.":"Aucune forme fiable retenue par le modèle.","ok");}catch(e){status("Analyse audio refusée",e.message,"err");}finally{busy=false;controls();}};
 function clearVoice(){
   separated=null;$("proVoiceUse").checked=false;$("proVoicePreview").hidden=true;
   for(const u of voiceUrls)URL.revokeObjectURL(u);voiceUrls=[];
   for(const id of ["proVoiceAudio","proBackingAudio"]){$(id).pause();$(id).removeAttribute("src");$(id).load();}
   $("proVoiceInfo").textContent="Résultat réservé à l’analyse : l’AAC original reste intact à l’export.";
 }
 function changeInstrumental(f){
   clearVoice();clearAuto();timeline=null;$("proGuide").checked=false;instrumental=f;
   $("proInstrumentalName").textContent=f?f.name:"Instrumental du même morceau · facultatif";controls();
 }
 $("proInstrumental").onchange=()=>changeInstrumental($("proInstrumental").files[0]||null);
 $("proVoiceClear").onclick=()=>{$("proInstrumental").value="";changeInstrumental(null);};
 $("proVoiceUse").onchange=()=>{clearAuto();timeline=null;$("proGuide").checked=false;controls();};
 function wavURL(pcm,rate){
   // Attenuate only the listening copy if necessary. The analysis keeps the raw PCM.
   let peak=0;for(const v of pcm)peak=Math.max(peak,Math.abs(v));const x=peak>1?Float32Array.from(pcm,v=>v/peak):pcm;
   const u=URL.createObjectURL(new Blob([MeydenAudio.wav(x,rate)],{type:"audio/wav"}));voiceUrls.push(u);return u;
 }
 $("proVoiceRun").onclick=async()=>{
   if(busy||!prepared)return;clearVoice();clearAuto();timeline=null;$("proGuide").checked=false;busy=true;stopped=false;controls();
   try{
     status("Voice Engine","Extraction AAC et calcul local de la piste d’analyse…");
     const r=await S.separateAudio(file,prepared,{instrumental,cancelled:()=>stopped,onProgress:p=>{$("proProgress").hidden=false;$("proProgress").max=p.total;$("proProgress").value=p.done;status("Voice Engine · "+p.phase,fmt(p.done)+" / "+fmt(p.total));}});
     if(stopped)return;separated=r;
     const m=r.metrics,desc=m.method==="reference-cancellation"?"Instrumental apparié · décalage "+m.delayMs+" ms · corrélation "+m.correlation+" · "+m.matchedBlocks+"/"+m.totalBlocks+" blocs cohérents.":m.applied?"Répétitions comparables dans "+Math.round(m.coverage*100)+" % des groupes.":"Pas assez de répétitions : aucune séparation appliquée.";
     $("proVoiceInfo").textContent=desc+" Énergie du résidu : "+Math.round(m.voiceEnergyFraction*100)+" % de l’énergie mixée (pas un score de qualité). "+fmt(r.accepted)+" / "+fmt(r.total)+" formes acoustiques au-dessus du seuil. "+m.warning;
     $("proVoiceAudio").src=wavURL(r.voice,r.sampleRate);$("proBackingAudio").src=wavURL(r.backing,r.sampleRate);$("proVoicePreview").hidden=false;
     status("Pistes d’analyse prêtes",r.accepted?"Écoutez et vérifiez les pistes, puis activez l’analyse vocale si elle est pertinente.":"Résidu calculé, mais aucune forme acoustique fiable retenue. AutoSync ne forcera pas de correction.","ok");
   }catch(e){clearVoice();status(stopped?"Interrompu":"Séparation refusée",e.message,"err");}
   finally{busy=false;$("proProgress").hidden=true;controls();}
 };
 $("proNeuralConsent").onchange=controls;
 $("proNeuralRun").onclick=async()=>{
   if(busy||!prepared||!$("proNeuralConsent").checked)return;
   clearVoice();clearAuto();timeline=null;$("proGuide").checked=false;busy=true;stopped=false;controls();
   try{
     status("HTDemucs · pilote","Extraction de l’AAC original et préparation du moteur local…");
     const r=await S.separateNeural(file,prepared,{model:$("proNeuralModel").files[0]||null,cancelled:()=>stopped,onProgress:p=>{$("proProgress").hidden=false;$("proProgress").max=p.total;$("proProgress").value=p.done;status("HTDemucs · "+p.phase,fmt(p.done)+" / "+fmt(p.total));}});
     if(stopped)return;separated=r;
     $("proVoiceAudio").src=wavURL(r.voice,r.sampleRate);$("proBackingAudio").src=wavURL(r.backing,r.sampleRate);$("proVoicePreview").hidden=false;
     $("proVoiceInfo").textContent="HTDemucs ONNX · "+r.metrics.backend+" · "+fmt(r.accepted)+" / "+fmt(r.total)+" propositions acoustiques. "+r.metrics.warning;
     status("Piste neuronale prête",r.accepted?"Écoutez le résultat avant de le sélectionner pour AutoSync.":"Aucune forme phonétique retenue : la synchronisation automatique reste bloquée.","ok");
   }catch(e){clearVoice();status(stopped?"Interrompu":"Essai neuronal refusé",e.message,"err");}
   finally{busy=false;$("proProgress").hidden=true;controls();}
 };
 $("proVoiceSave").onclick=()=>{if(!separated||!voiceUrls[0]||busy)return;const a=document.createElement("a");a.href=voiceUrls[0];a.download="MEYDEN_residu_vocal_analyse.wav";a.click();};
 $("proVoiceTest").onclick=async()=>{
   if(busy)return;busy=true;stopped=false;controls();
   try{status("Autotest Voice Engine","Mix synthétique de 12 secondes avec voix et accompagnement connus…");const r=await S.voiceWorker({test:true},{cancelled:()=>stopped});
     if(!r.passed)throw Error("Critères synthétiques non satisfaits.");
     const fixture=MeydenProFixture,src=new Blob([Uint8Array.from(atob(fixture.base64),x=>x.charCodeAt(0))]),p=S.prepare(await P.inspect(src));
     const decoded=await S.separateAudio(src,p,{cancelled:()=>stopped});if(decoded.metrics.applied||Math.abs(decoded.voice.length/decoded.sampleRate-p.seconds)>.2||decoded.metrics.closurePeak>1e-6)throw Error("Contrôle du décodage AAC court échoué.");
     $("proVoiceInfo").textContent="Test synthétique uniquement : gain SI-SDR sans référence "+r.improvementDb+" dB ; annulation avec instrumental exact "+r.referenceDb+" dB SI-SDR ; erreur maximale mix-résidu-accompagnement "+r.blindMetrics.closurePeak.toExponential(2)+". Pas une mesure de qualité sur un vrai chant.";
     status("Autotest séparation réussi","Pistes synthétiques reconstruites et décodage AAC vérifié. Les performances réelles restent à valider.","ok");
   }catch(e){status(stopped?"Interrompu":"Autotest refusé",e.message,"err");}finally{busy=false;controls();}
 };
 function clearAuto(){autoPlan=null;$("proAutoApprove").checked=false;$("proAutoSample").replaceChildren();$("proAutoPreview").hidden=true;$("proAutoInfo").textContent="Aucun plan automatique analysé.";}
 async function autoPreview(){
   const e=autoPlan?.samples[Number($("proAutoSample").value)];if(!e)return;
   const w=autoPlan.w,h=autoPlan.h,b=$("proAutoBefore"),a=$("proAutoAfter");b.width=a.width=w;b.height=a.height=h;
   const ctx=b.getContext("2d");ctx.putImageData(new ImageData(new Uint8ClampedArray(e.data),w,h),0,0);ctx.strokeStyle="#ff815c";ctx.lineWidth=2;ctx.strokeRect(e.region.x*w,e.region.y*h,e.region.w*w,e.region.h*h);
   const r=await T.apply(e.data,w,h,e.region,e.pose,{sourceOpen:e.sourceOpen,strength:e.strength,approved:true});a.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(r.output),w,h),0,0);
 }
 $("proAutoSample").onchange=()=>autoPreview().catch(e=>status("Aperçu refusé",e.message,"err"));
 $("proAutoApprove").onchange=()=>{if(autoPlan)autoPlan.approved=$("proAutoApprove").checked;controls();};
 $("proAutoClear").onclick=()=>{clearAuto();controls();};
 $("proLyrics").onchange=()=>{clearAuto();lyrics=$("proLyrics").files[0]||null;$("proLyricsName").textContent=lyrics?lyrics.name:"Paroles françaises horodatées (SRT/VTT) · facultatif";controls();};
 $("proLyricsClear").onclick=()=>{clearAuto();lyrics=null;$("proLyrics").value="";$("proLyricsName").textContent="Paroles françaises horodatées (SRT/VTT) · facultatif";controls();};
 $("proAuto").onclick=async()=>{if(busy||!prepared)return;clearAuto();busy=true;stopped=false;controls();
   try{status("AutoSync · audio","Analyse locale de l’audio et recherche des propositions vocales…");
     let guide;if(lyrics){if(lyrics.size>256000)throw Error("Sous-titres trop volumineux.");guide=Words.timeline(await lyrics.text(),prepared.seconds*1000);$("proAudioInfo").textContent=fmt(guide.cueCount)+" sous-titres · "+fmt(guide.usable)+" trames approximatives issues des paroles chronométrées. Pas de reconnaissance acoustique.";}else{const audio=$("proVoiceUse").checked&&separated&&!vocals?separated:await S.analyseAudio(file,prepared,{vocals,cancelled:()=>stopped});timeline=audio.timeline;guide=timeline;$("proAudioInfo").textContent=fmt(audio.accepted)+" / "+fmt(audio.total)+" trames acoustiques proposées.";if(!audio.accepted)throw Error("Aucune forme acoustique retenue. Importez la voix isolée ou des paroles SRT/VTT chronométrées.");}
     status("AutoSync · suivi","Décodage progressif et suivi du visage. Les passages ambigus sont conservés.");
     const r=await Auto.scan(file,prepared,guide,{decode:S.decodeFrames,cancelled:()=>stopped,onProgress:p=>{$("proProgress").hidden=false;$("proProgress").max=p.total;$("proProgress").value=p.done;status("AutoSync · suivi",fmt(p.done)+" / "+fmt(p.total)+" images analysées · "+fmt(p.proposed)+" propositions");}});
     if(stopped)return;autoPlan=r;const n=r.entries.size,total=r.frameCount;
     $("proAutoInfo").textContent=fmt(n)+" / "+fmt(total)+" images proposées ("+(100*n/total).toFixed(1)+" %). "+fmt(total-n)+" conservées. "+Object.entries(r.counts).map(([k,v])=>({proposal:"Propositions","no-face":"Sans visage",lost:"Suivi perdu","multiple-or-uncertain":"Visages ambigus",acquiring:"Acquisition","mouth-uncertain":"Bouche incertaine","audio-uncertain":"Audio incertain","near-target":"Déjà proche"}[k]||k)+": "+fmt(v)).join(" · ")+"."; 
     for(let j=0;j<r.samples.length;j++){const o=document.createElement("option");o.value=String(j);o.textContent=r.samples[j].time.toFixed(3)+" s";$("proAutoSample").append(o);}
     if(r.samples.length){$("proAutoPreview").hidden=false;await autoPreview();}
     status(n?"Plan automatique prêt":"Aucune proposition retenue",n?"Vérifiez les aperçus puis confirmez le plan global. Les autres images restent intactes.":"La détection ou l’audio ne sont pas assez fiables. Essayez une voix isolée ou des poses manuelles.",n?"ok":"");
   }catch(e){clearAuto();status(stopped?"Interrompu":"AutoSync refusé",e.message,"err");}
   finally{busy=false;$("proProgress").hidden=true;controls();}
 };
 $("proAutoTest").onclick=async()=>{if(busy)return;busy=true;stopped=false;controls();clearStream();try{
   status("Autotest AutoSync","Test du chemin de rendu automatique sur 4 images synthétiques, incluant une proposition de contrôle.");
   const fixture=MeydenProFixture,src=new Blob([Uint8Array.from(atob(fixture.base64),v=>v.charCodeAt(0))]),r=await S.selfTestAuto(src,fixture.region,{onProgress:progress,cancelled:()=>stopped});
   showStream(r,r.blob);status("Autotest AutoSync vérifié","Contrôle synthétique : "+r.autoEdited+" image retouchée par une proposition de test, "+r.audioPackets+" paquets AAC vérifiés, aucun pixel hors masque modifié. Ce test ne mesure pas la reconnaissance du chant.","ok");
 }catch(e){status(stopped?"Interrompu":"Autotest AutoSync refusé",e.message,"err");}finally{busy=false;$("proProgress").hidden=true;controls();}};
 const captureCanvas=$("proFrame"),captureCtx=captureCanvas.getContext("2d",{willReadFrequently:true});
 for(const [key,shape] of Object.entries(Ph.shapes)){if(!shape.weight)continue;const o=document.createElement("option");o.value=key;o.textContent=shape.label;$("proPose").append(o);}
 $("proPose").value="A";
 function drawRegion(){
   if(!frame)return;captureCtx.putImageData(frame.image,0,0);if(region){captureCtx.strokeStyle="#ff815c";captureCtx.lineWidth=Math.max(2,frame.image.width/450);captureCtx.strokeRect(region.x*frame.image.width,region.y*frame.image.height,region.w*frame.image.width,region.h*frame.image.height);}
 }
 $("proCapture").onclick=()=>{
   if(busy||!prepared)return;const v=$("proVideo");try{v.pause();if(v.readyState<2||v.videoWidth!==prepared.width||v.videoHeight!==prepared.height)throw Error("Image native non disponible ou dimensions incompatibles.");
     captureCanvas.width=v.videoWidth;captureCanvas.height=v.videoHeight;captureCtx.drawImage(v,0,0);
     const i=R.indexAt(prepared,Math.min(v.currentTime,prepared.seconds-1e-6)),s=prepared.presentation[i];frame={image:captureCtx.getImageData(0,0,v.videoWidth,v.videoHeight),time:s.pts/prepared.v.scale,index:i};region=null;captureCanvas.hidden=false;$("proPosePreview").hidden=true;$("proFrameInfo").textContent="Image "+(i+1)+" · "+frame.time.toFixed(3)+" s. Dessinez uniquement la région buccale.";
     status("Image capturée","Glissez sur la bouche de l’image capturée, puis choisissez la pose.");
   }catch(e){status("Capture refusée",e.message,"err");}controls();
 };
 function point(e){const b=captureCanvas.getBoundingClientRect();return {x:Math.max(0,Math.min(1,(e.clientX-b.left-1)/(b.width-2))),y:Math.max(0,Math.min(1,(e.clientY-b.top-1)/(b.height-2)))};}
 function updateRegion(e){if(!drag)return;const p=point(e);region={x:Math.min(drag.x,p.x),y:Math.min(drag.y,p.y),w:Math.abs(p.x-drag.x),h:Math.abs(p.y-drag.y)};drawRegion();$("proPosePreview").hidden=true;}
 captureCanvas.onpointerdown=e=>{if(!frame||busy)return;drag=point(e);captureCanvas.setPointerCapture(e.pointerId);e.preventDefault();};
 captureCanvas.onpointermove=e=>{if(drag)updateRegion(e)};
 captureCanvas.onpointerup=e=>{if(!drag)return;updateRegion(e);drag=null;try{T.regionTile(frame.image.width,frame.image.height,region);status("Zone sélectionnée","Vérifiez que le rectangle englobe seulement les lèvres.");}catch(err){region=null;drawRegion();status("Zone refusée",err.message,"err");}controls();};
 captureCanvas.onpointercancel=()=>{drag=null;region=null;drawRegion();controls();};
 for(const id of ["proOpen","proStrength"]){$(id).oninput=()=>{$("proOpenValue").textContent=Math.round(Number($("proOpen").value)*100)+" %";$("proStrengthValue").textContent=Math.round(Number($("proStrength").value)*100)+" %";$("proPosePreview").hidden=true;};}
 $("proPose").onchange=()=>{$("proPosePreview").hidden=true;};
 function entry(){
   if(!frame||!region||!prepared)throw Error("Capture ou zone manquante.");
   const shape=Ph.shapes[$("proPose").value];if(!shape?.weight)throw Error("Pose invalide.");
   return {time:frame.time,width:prepared.width,height:prepared.height,approved:true,region:{...region},signature:R.signature(frame.image.data,prepared.width,prepared.height,region),pose:{...shape},sourceOpen:Number($("proOpen").value),strength:Number($("proStrength").value),label:shape.label};
 }
 $("proPreviewPose").onclick=async()=>{if(busy)return;busy=true;controls();try{const e=entry(),r=await T.apply(frame.image.data,e.width,e.height,e.region,e.pose,{sourceOpen:e.sourceOpen,strength:e.strength,approved:true});const c=$("proPosePreview");c.width=e.width;c.height=e.height;c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(r.output),e.width,e.height),0,0);c.hidden=false;status("Aperçu contrôlé",fmt(r.audit.insideChanged)+" pixels retouchés, "+r.audit.outsideChanged+" hors masque.","ok");}catch(err){status("Aperçu refusé",err.message,"err");}finally{busy=false;controls();}};
 $("proAdd").onclick=()=>{if(busy)return;try{const e=entry(),i=R.indexAt(prepared,e.time),next=plan.filter(a=>R.indexAt(prepared,a.time)!==i);next.push(e);R.planMap(prepared,next);plan=next;listPlan();status("Pose validée","Pose ajoutée à l’image "+(i+1)+".","ok");}catch(e){status("Pose refusée",e.message,"err");}controls();};
 $("proClear").onclick=()=>{if(!busy){plan=[];listPlan();controls();status("Plan vidé","Aucune pose enregistrée.");}};
 function progress(p){$("proProgress").hidden=false;$("proProgress").max=p.total;$("proProgress").value=p.done;const phase={video:"Rendu PNG",audio:"Copie AAC","verify-video":"Audit PNG écrits","verify-audio":"Audit AAC écrit"}[p.phase]||p.phase;status(phase,fmt(p.done)+" / "+fmt(p.total)+" · "+size(p.bytes)+(p.edited!=null?" · "+fmt(p.edited)+" retouches":""));}
 function showStream(r,blob=null){
   clearStream();output=blob;$("proStreamStats").hidden=false;$("proStreamFrames").textContent=fmt(r.frames);$("proStreamEdited").textContent=fmt(r.edited);$("proStreamOutside").textContent=fmt(r.outside);$("proStreamChanged").textContent=fmt(r.changedOutside);$("proStreamAAC").textContent=fmt(r.audioPackets);$("proStreamSize").textContent=size(r.size);
   if(r.preview){streamPreviewUrl=URL.createObjectURL(r.preview);$("proStreamPreview").src=streamPreviewUrl;$("proStreamPreview").hidden=false;}
 }
 $("proStreamTest").onclick=async()=>{if(busy)return;busy=true;stopped=false;clearStream();controls();status("Autotest vidéo 4K","Décodage indexé, retouche, PNG, écriture et relecture d’un clip synthétique 4K d’une seconde…");
   try{const fixture=MeydenProFixture,src=new Blob([Uint8Array.from(atob(fixture.base64),v=>v.charCodeAt(0))]),r=await S.selfTest(src,fixture.region,{onProgress:progress,cancelled:()=>stopped});showStream(r,r.blob);status("Vidéo 4K vérifiée","Autotest synthétique : "+r.frames+" images, "+r.edited+" retouchée(s), "+r.audioPackets+" paquets AAC et tous les PNG écrits contrôlés. Aucun pixel hors masque modifié.","ok");}catch(e){status(stopped?"Interrompu":"Autotest refusé",e.message,"err");}finally{busy=false;$("proProgress").hidden=true;controls();}
 };
 $("proRender").onclick=async()=>{if(busy||!prepared||(!plan.length&&!autoPlan?.approved))return;busy=true;stopped=false;clearStream();controls();let handle=null,writer=null,privateStorage=false,completed=false,maxOutput=S.MAX_OUTPUT;
   try{
     if(typeof window.showSaveFilePicker==="function"){
       handle=await window.showSaveFilePicker({suggestedName:"MEYDEN_Pro_Lossless.mov",types:[{description:"MOV PNG sans perte",accept:{"video/quicktime":[".mov"]}}]});if(handle.name===file.name)throw Error("Choisissez un nom différent du fichier source.");
     }else{
       const root=await navigator.storage.getDirectory(),estimate=await navigator.storage.estimate();privateStorage=true;const available=(estimate.quota||0)-(estimate.usage||0);if(available>0)maxOutput=Math.min(maxOutput,Math.floor(available*.9));
       handle=await root.getFileHandle("MEYDEN_Pro_"+Date.now()+".mov",{create:true});
     }
     if(typeof handle.createWritable!=="function")throw Error("Écriture progressive non disponible sur cet appareil.");
     writer=await handle.createWritable();const src=file,p=prepared,anchors=plan.slice(),r=await S.render(src,p,anchors,writer,{interpolate:$("proInterpolate").checked,audioTimeline:$("proGuide").checked?timeline:null,autoPlan:autoPlan?.approved?autoPlan:null,cancelled:()=>stopped,onProgress:progress,maxOutput});completed=true;
     const dest=await handle.getFile(),audit=await S.verify(src,p,dest,r,{cancelled:()=>stopped,onProgress:progress});showStream({...r,...audit},privateStorage?dest:null);
     status("MOV Pro vérifié","Export écrit et relu : "+fmt(r.edited)+" images retouchées ("+fmt(r.autoEdited)+" automatiques), "+fmt(r.interpolated)+" interpolées, "+fmt(r.skipped)+" protégées. "+fmt(r.audioGuide.proposed)+" commandes audio proposées, "+fmt(r.audioGuide.protectedCount)+" intermédiaires audio incertaines conservées. PNG et AAC vérifiés. "+(privateStorage?"Téléchargez le MOV depuis le stockage privé du navigateur.":"Fichier sauvegardé sur disque."),"ok");
   }catch(e){if(writer&&!completed)try{await writer.abort();}catch{}status(stopped?"Interrompu":"Rendu Pro refusé",e.name==="AbortError"?"Sélection du fichier annulée.":e.message+(completed?" Le fichier a été écrit, mais son audit est incomplet : ne le considérez pas comme vérifié.":""),"err");}
   finally{busy=false;$("proProgress").hidden=true;listPlan();controls();}
 };
 $("proDownload").onclick=()=>{if(!output||busy)return;const u=URL.createObjectURL(output),a=document.createElement("a");a.href=u;a.download=output.name||"MEYDEN_Pro_Autotest.mov";a.click();setTimeout(()=>URL.revokeObjectURL(u),30000);};
 controls();
})();

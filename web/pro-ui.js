"use strict";
(()=>{
 const $=id=>document.getElementById(id),P=MeydenProMedia,T=MeydenProTile;
 let file=null,info=null,busy=false,stopped=false,generation=0,previewUrl=null;
 const fmt=n=>n.toLocaleString("fr-CA"),size=n=>n>=1024**3?(n/1024**3).toFixed(2)+" Gio":(n/1024**2).toFixed(2)+" Mio";
 const status=(s,m,kind="")=>{$("proState").textContent=s;$("proMessage").textContent=m;$("proMessage").className="audio-message"+(kind?" "+kind:"");};
 function controls(){
   $("proFile").disabled=busy;$("proProbe").disabled=busy||!info;$("proCopy").disabled=busy||!file||file.size>P.MAX_FILE||typeof window.showSaveFilePicker!=="function";
   $("proTest").disabled=busy;$("proCancel").disabled=!busy;
   $("proDisk").textContent=typeof window.showSaveFilePicker==="function"?"Écriture directe vers un fichier disponible dans ce navigateur.":"Écriture directe non disponible sur ce navigateur. L’inspection des sources reste accessible.";
 }
 function clear(){info=null;$("proStats").hidden=true;$("proTestStats").hidden=true;$("proTracks").replaceChildren();if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=null;}$("proVideo").removeAttribute("src");$("proVideo").hidden=true;}
 async function load(f){
   if(!f||busy)return;const g=++generation;clear();file=f;busy=true;stopped=false;controls();$("proName").textContent=f.name+" · "+size(f.size);status("Inspection","Lecture des en-têtes et tables d’index, sans charger la vidéo entière…");
   try{
     const r=await P.inspect(f);if(g!==generation||stopped)return;info=r;const v=r.tracks.find(t=>t.type==="vide");$("proSize").textContent=size(r.size);$("proDims").textContent=v.width+" × "+v.height; $("proDuration").textContent=v.presentationSeconds.toFixed(3)+" s";$("proFrames").textContent=fmt(v.samples);$("proRate").textContent=v.framesPerSecond.toFixed(2)+" i/s";$("proCodec").textContent=v.codec;$("proMeta").textContent=fmt(r.metadataBytes)+" octets";$("proOffsets").textContent=r.tracks.some(t=>t.offset64)?"64 bits (co64)":"32 bits (stco)";
     for(const t of r.tracks){const li=document.createElement("li");li.textContent=(t.type==="vide"?"Vidéo":t.type==="soun"?"Audio":t.type)+" · "+t.codec+" · "+fmt(t.samples)+" échantillons · "+size(t.totalBytes);$("proTracks").append(li);}
     $("proStats").hidden=false;status("Index source prêt","Lecture par plages validée. Cette version Pro inspecte le fichier et peut lire ses paquets sans transfert ; le rendu automatique complet 4K/20 Go n’est pas encore relié à cet index.","ok");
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
 $("proVideo").addEventListener("error",()=>{$("proVideo").hidden=true;});
 controls();
})();

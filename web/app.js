"use strict";
const $=id=>document.getElementById(id);
const local=location.hostname==="127.0.0.1" && location.port==="8765";
const base=local?location.origin:"http://127.0.0.1:8765";
const els={source:$("source"),vocals:$("vocals"),video:$("video"),token:$("token")};
let source=null,vocals=null,sourceUrl=null,resultUrl=null,blob=null,jobId=null,busy=false,connected=false,timer=null;
let auth="";
try{els.token.value=sessionStorage.getItem("meyden.local.token")||""}catch{}
function humanBytes(x){return x>=1048576?(x/1048576).toFixed(1)+" Mo":(x/1024).toFixed(0)+" Ko"}
function displayTime(sec){if(!Number.isFinite(sec))return "—";return Math.floor(sec/60)+":"+String(Math.floor(sec%60)).padStart(2,"0")}
function renderButtons(){
 $("start").disabled=!source||!connected||busy;
 $("connect").disabled=busy;
 $("source").disabled=busy; $("vocals").disabled=busy; $("clearVocals").disabled=busy; $("cloudResult").disabled=busy;
 $("blockedReason").textContent=busy?"Traitement en cours sur le moteur local.":!source?"Importez d'abord une vidéo.":!connected?"Connectez le moteur local avant de poursuivre.":"Vidéo prête à synchroniser.";
 $("download").disabled=!blob; $("resultTab").disabled=!resultUrl;
 $("removeJob").disabled=!jobId||busy;
}
function pickSource(file){
 if(busy||!file)return;
 if(file.size>512*1024*1024||!local&&file.size>128*1024*1024){if(!/\.(mp4|mov)$/i.test(file.name)){message("Le mode Pro accepte MP4 ou MOV.","err");return}message("Gros fichier : redirigé vers l’inspection Pro. Le rendu complet des gros fichiers n’est pas encore disponible.");window.dispatchEvent(new CustomEvent("meyden:pro-source",{detail:{file}}));return}
 if(!/\.(mp4|mov|webm)$/i.test(file.name)){message("Format vidéo non pris en charge.","err");return}
 source=file;if(sourceUrl)URL.revokeObjectURL(sourceUrl);sourceUrl=URL.createObjectURL(file);
 clearResult();jobId=null;resetStages();
 $("sourceName").textContent=file.name;$("sourceHint").textContent=humanBytes(file.size);
 $("specSize").textContent=humanBytes(file.size);$("specDims").textContent="—";$("specDuration").textContent="—";
 showSource();message("Vidéo chargée. Le fichier reste sur votre appareil.");renderButtons();window.dispatchEvent(new CustomEvent("meyden:source",{detail:{file:source}}));
}
function clearResult(){if(resultUrl)URL.revokeObjectURL(resultUrl);resultUrl=null;blob=null;renderButtons()}
function showSource(){if(!sourceUrl)return;$("empty").hidden=true;els.video.hidden=false;els.video.src=sourceUrl;$("sourceTab").classList.add("selected");$("resultTab").classList.remove("selected")}
function showResult(){if(!resultUrl)return;$("empty").hidden=true;els.video.hidden=false;els.video.src=resultUrl;$("resultTab").classList.add("selected");$("sourceTab").classList.remove("selected")}
els.video.addEventListener("loadedmetadata",()=>{if(els.video.src===sourceUrl){$("specDims").textContent=els.video.videoWidth+" × "+els.video.videoHeight;$("specDuration").textContent=displayTime(els.video.duration)}});
els.source.addEventListener("change",()=>pickSource(els.source.files[0]));
els.vocals.addEventListener("change",()=>{const f=els.vocals.files[0];if(!f)return;if(f.size>512*1024*1024){message("Piste audio trop volumineuse.","err");els.vocals.value="";return}vocals=f;$("vocalsName").textContent=f.name;$("clearVocals").hidden=false;window.dispatchEvent(new CustomEvent("meyden:vocals",{detail:{file:vocals}}))});
$("clearVocals").onclick=()=>{vocals=null;els.vocals.value="";$("vocalsName").textContent="Utiliser l'audio de la vidéo";$("clearVocals").hidden=true;window.dispatchEvent(new CustomEvent("meyden:vocals",{detail:{file:null}}))};
$("sourceTab").onclick=showSource;$("resultTab").onclick=showResult;
$("drop").addEventListener("dragover",e=>{e.preventDefault();$("drop").classList.add("drag")});
$("drop").addEventListener("dragleave",()=>$("drop").classList.remove("drag"));
$("drop").addEventListener("drop",e=>{e.preventDefault();$("drop").classList.remove("drag");pickSource(e.dataTransfer.files[0])});
function message(msg,kind=""){$("jobMessage").textContent=msg;$("jobMessage").className="job-message"+(kind?" "+kind:"")}
function resetStages(){[...$("steps").children].forEach(li=>li.className="");$("jobLabel").textContent="Prêt"}
function stage(name){
 const map={uploaded:0,sync:1,compose:2,complete:3};const n=map[name];
 if(n!==undefined){[...$("steps").children].forEach((li,i)=>li.className=i<n||name==="complete"?"done":i===n?"active":"")}
 $("jobLabel").textContent={uploaded:"Importation",sync:"Synchronisation",compose:"Recomposition",complete:"Export prêt",failed:"Échec"}[name]||name;
}
async function api(path,options={}){
 const headers=new Headers(options.headers||{});if(auth)headers.set("Authorization","Bearer "+auth);
 const res=await fetch(base+path,{...options,headers,cache:"no-store",credentials:"omit"});
 if(!res.ok){let detail;try{detail=(await res.json()).detail}catch{}throw new Error(typeof detail==="string"?detail:"Erreur du moteur ("+res.status+").")}return res
}
$("connect").onclick=async()=>{
 auth=els.token.value.trim();connected=false;renderButtons();$("engineMessage").textContent="Vérification du moteur local…";
 try{
  const data=await (await api("/api/health")).json();
  connected=Boolean(data.ready&&data.authenticated);
  $("engineStatus").textContent=connected?"Connecté":"Non prêt";
  $("connection").classList.toggle("ready",connected);$("connection").querySelector("span").textContent=connected?"Moteur connecté":"Moteur non prêt";
  $("engineMessage").textContent=connected?"Moteur prêt. La vidéo sera traitée sur cet ordinateur.":data.message;
  if(connected){try{sessionStorage.setItem("meyden.local.token",auth)}catch{}$("engineDetails").open=false}
 }catch(e){$("engineStatus").textContent="Déconnecté";$("connection").classList.remove("ready");$("connection").querySelector("span").textContent="Moteur déconnecté";$("engineMessage").textContent="Impossible de joindre le moteur. Démarrez-le et autorisez l'accès local dans le navigateur. "+e.message}
 renderButtons()
};
$("start").onclick=async()=>{
 if(!source||!connected||busy)return;
 clearResult();busy=true;jobId=null;resetStages();stage("uploaded");message("Transfert au moteur local…");renderButtons();
 const form=new FormData();form.append("video",source);if(vocals)form.append("vocals",vocals);
 try{const data=await(await api("/api/jobs",{method:"POST",body:form})).json();jobId=data.id;await poll()}
 catch(e){busy=false;stage("failed");message(e.message,"err");renderButtons()}
};
async function poll(){
 if(!jobId)return;
 try{
  const d=await(await api("/api/jobs/"+jobId)).json();stage(d.status);
  if(d.status==="complete"){
   message("Export terminé. Chargement du fichier…");
   const res=await api("/api/jobs/"+jobId+"/result");blob=await res.blob();resultUrl=URL.createObjectURL(blob);busy=false;showResult();
   message(d.message||"Export terminé. Vérifiez visuellement la synchronisation.","ok");renderButtons();return;
  }
  if(d.status==="failed"){busy=false;message(d.message||"Le traitement a échoué.","err");renderButtons();return}
  message(d.message||"Traitement en cours… Gardez le moteur ouvert.");
  timer=setTimeout(poll,1800)
 }catch(e){message("Suivi interrompu : "+e.message+". Nouvelle tentative…","err");timer=setTimeout(poll,4000)}
}
$("download").onclick=()=>{if(!resultUrl)return;const a=document.createElement("a");a.href=resultUrl;a.download="MEYDEN_LipSync_FINAL.mp4";a.click()};
$("removeJob").onclick=async()=>{if(!jobId||busy)return;try{await api("/api/jobs/"+jobId,{method:"DELETE"});jobId=null;clearResult();showSource();resetStages();message("Fichiers du traitement effacés du moteur local.");renderButtons()}catch(e){message(e.message,"err")}};
if(local){$("localLink").hidden=true;$("cloudDetails").open=false;$("engineDetails").open=true;$("connection").querySelector("span").textContent="Moteur local déconnecté"}
$("cloudResult").addEventListener("change",()=>{
 const f=$("cloudResult").files[0];if(!f||busy)return;
 if(!/\.mp4$/i.test(f.name)){message("Sélectionnez le résultat MP4.","err");return}
 clearResult();jobId=null;blob=f;resultUrl=URL.createObjectURL(f);resetStages();showResult();
 $("jobLabel").textContent="Résultat importé";
 message("Résultat importé de votre appareil. Vérifiez visuellement la synchronisation et les caractéristiques du fichier.","ok");renderButtons();
 $("cloudResult").value="";
});
renderButtons();

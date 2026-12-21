"use strict";
(()=>{
 const $=id=>document.getElementById(id),A=MeydenAudio,M=MeydenAudioMP4,player=$("audioPlayer"),canvas=$("audioWave"),ctx=canvas.getContext("2d");
 let source=null,vocals=null,extracted=null,result=null,analysisInfo=null,playUrl=null,worker=null,pending=null,serial=0,generation=0,busy=false;
 const num=n=>n.toLocaleString("fr-CA"),decimal=(n,d=1)=>n.toLocaleString("fr-CA",{maximumFractionDigits:d,minimumFractionDigits:d});
 const format=ms=>Math.floor(ms/60000)+":"+String(Math.floor(ms/1000)%60).padStart(2,"0")+"."+Math.floor(ms%1000/100);
 const status=(s)=>$("audioState").textContent=s;
 const message=(s,kind="")=>{$("audioMessage").textContent=s;$("audioMessage").className="audio-message"+(kind?" "+kind:"")};
 function progress(n){$("audioProgress").hidden=false;$("audioProgress").value=Math.max(0,Math.min(100,n));}
 const isMP4=f=>f&&/\.(mp4|mov|m4a)$/i.test(f.name);
 function buttons(){
   const f=$("audioInput").value==="voice"?vocals:source;
   $("audioAnalyse").disabled=!f||busy;
   $("audioOriginal").disabled=!isMP4(source)||busy;
   $("audioStop").disabled=!busy;
   $("audioSelfTest").disabled=busy;$("audioFocusTest").disabled=busy;$("audioFocus").disabled=busy;
   $("audioJSON").disabled=!result||busy;
   $("audioWAV").disabled=!result||busy;
   $("audioInput").disabled=busy;
   $("audioOffset").disabled=busy;
   $("audioThreshold").disabled=busy;
   $("audioInput").querySelector('[value="voice"]').disabled=!vocals;
   $("audioInput").querySelector('[value="video"]').disabled=!source;
 }
 function releaseWorker(reason="Calcul interrompu."){
   if(worker){worker.terminate();worker=null;}
   if(pending){const p=pending;pending=null;p.reject(new Error(reason));}
 }
 function clearPlayer(){player.pause();player.removeAttribute("src");player.load();if(playUrl)URL.revokeObjectURL(playUrl);playUrl=null;player.hidden=true;}
 function clearResult(){window.dispatchEvent(new CustomEvent("meyden:audio-analysis",{detail:null}));result=null;analysisInfo=null;$("audioReport").hidden=true;$("audioWaveWrap").hidden=true;clearPlayer();buttons();}
 function changed(kind,file){
   generation++;releaseWorker();busy=false;$("audioProgress").hidden=true;clearResult();
   if(kind==="video"){source=file;extracted=null;if(!vocals)$("audioInput").value="video";}
   else{vocals=file;$("audioInput").value=vocals?"voice":"video";}
   const f=$("audioInput").value==="voice"?vocals:source;
   status(f?"Source prête":"Aucune source");message(f?"Piste d’analyse : "+f.name+". Lancez l’analyse locale.":"Importez une vidéo ou une piste vocale isolée.");
   buttons();
 }
 window.addEventListener("meyden:source",e=>changed("video",e.detail.file));
 window.addEventListener("meyden:vocals",e=>changed("voice",e.detail.file));
 $("audioInput").onchange=$("audioFocus").onchange=()=>{clearResult();status("Source prête");message("Options de piste choisies. Lancez l’analyse.");buttons();};
 function workerInstance(){
   if(worker)return worker;if(typeof Worker!=="function")return null;
   try{
     worker=new Worker("./audio-worker.js?v=1.1.0");
     worker.onmessage=({data})=>{
       if(pending?.id!==data.id)return;
       if(Number.isFinite(data.progress)){progress(30+data.progress*.68);return;}
       const p=pending;pending=null;data.error?p.reject(new Error(data.error)):p.resolve(data.result);
     };
     worker.onerror=()=>releaseWorker("Le worker Audio n’a pas pu démarrer.");
     return worker;
   }catch{return null}
 }
 async function task(type,bytes,rate,options={}){
   const w=workerInstance();
   if(!w){
     await new Promise(r=>setTimeout(r,0));
     if(type==="focus"||type==="focus-test"){
       const f=type==="focus-test"?MeydenVoiceFocus.selfTest():MeydenVoiceFocus.enhance(bytes.map(b=>new Float32Array(b)),rate,{onProgress:p=>progress(30+p*.44)});
       return {analysis:A.analyse(f.pcm,16000,{...options,onProgress:p=>progress(74+p*.24)}),pcm:f.pcm,metrics:f.metrics,passed:f.passed,improvementDb:f.improvementDb};
     }
     return type==="extract"?M.extract(bytes):A.analyse(new Float32Array(bytes),rate,{...options,onProgress:p=>progress(30+p*.68)});
   }
   const id=++serial;return new Promise((resolve,reject)=>{pending={id,resolve,reject};
     try{w.postMessage({id,type,bytes,rate,options},Array.isArray(bytes)?bytes:bytes?[bytes]:[]);}catch(e){pending=null;reject(e);}
   });
 }
 async function decode(bytes,focus=false){
   let context=null,offline=false;
   const Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;
   const Audio=window.AudioContext||window.webkitAudioContext;
   try{
     if(Offline){try{context=new Offline(1,1,A.TARGET_RATE);offline=true;}catch{}}
     if(!context){if(!Audio)throw new Error("Décodage Web Audio non disponible.");try{context=new Audio({sampleRate:A.TARGET_RATE});}catch{context=new Audio();}}
     const buffer=await context.decodeAudioData(bytes);
     if(buffer.duration>A.MAX_SECONDS)throw new Error("Analyse limitée à 10 minutes par fichier.");
     if(!buffer.length||!buffer.numberOfChannels)throw new Error("Aucun échantillon audio décodé.");
     const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
     const pcm=A.mono(channels);
     if(focus&&buffer.duration>180)throw new Error("VoiceFocus est limité à trois minutes par fichier.");
     return {pcm,focusChannels:focus?(channels.length===2?channels.map(c=>c.slice()):[pcm]):null,rate:buffer.sampleRate,channels:buffer.numberOfChannels,duration:buffer.duration};
   }finally{if(context&&!offline&&context.close)try{await context.close()}catch{}}
 }
 function checkFile(file){if(!file||!file.size)throw new Error("Sélectionnez un fichier non vide.");
   if(file.size>128*1024*1024)throw new Error("Pour protéger la mémoire du téléphone, MEYDEN Audio accepte jusqu’à 128 Mo par fichier.");
 }
 async function originalAAC(g){
   if(extracted)return extracted;
   if(!isMP4(source))throw new Error("L’extraction AAC directe nécessite un MP4/MOV compatible.");
   checkFile(source);
   const data=await source.arrayBuffer();if(g!==generation)throw new Error("Source changée.");
   const r=await task("extract",data);
   if(g!==generation)throw new Error("Source changée.");
   extracted=r;return r;
 }
 function options(){
   const off=Number($("audioOffset").value),threshold=$("audioThreshold").value.trim()===""?null:Number($("audioThreshold").value);
   if(!Number.isFinite(off)||Math.abs(off)>5000)throw new Error("Décalage entre -5000 et +5000 ms.");
   if(threshold!==null&&(!Number.isFinite(threshold)||threshold<-80||threshold>-5))throw new Error("Seuil manuel entre -80 et -5 dBFS.");
   return {offsetMs:off,thresholdDb:threshold};
 }
 function begin(state){busy=true;status(state);progress(0);buttons();return generation;}
 function finish(g){if(g===generation){busy=false;$("audioProgress").hidden=true;buttons();}}
 function audioPlayback(blob){
   clearPlayer();playUrl=URL.createObjectURL(blob);player.src=playUrl;player.hidden=false;player.load();
 }
 function draw(){
   if(!result)return;
   const W=1000,H=230;canvas.width=W;canvas.height=H;ctx.fillStyle="#0e0f12";ctx.fillRect(0,0,W,H);
   const L=45,R=16,top=13,low=H-32,cx=low-top,mid=(top+low)/2,plot=W-L-R;
   const dur=result.durationMs,offset=result.offsetMs;
   const X=t=>L+plot*Math.max(0,Math.min(1,t/dur));
   for(const seg of result.intervals){const a=X(seg.startMs-offset),b=X(seg.endMs-offset);ctx.fillStyle="#ff6b301f";ctx.fillRect(a,top,b-a,cx);}
   ctx.strokeStyle="#31343b";ctx.lineWidth=1;
   for(let i=0;i<=4;i++){const y=top+cx*i/4;ctx.beginPath();ctx.moveTo(L,y);ctx.lineTo(W-R,y);ctx.stroke();}
   for(let i=0;i<=5;i++){const x=L+plot*i/5;ctx.beginPath();ctx.moveTo(x,top);ctx.lineTo(x,low);ctx.stroke();}
   ctx.strokeStyle="#ff885b";ctx.lineWidth=Math.max(1,plot/result.waveform.length*.7);
   const bins=result.waveform.length,amp=cx*.45;
   for(let i=0;i<bins;i++){
     const [lo,hi]=result.waveform[i],x=L+(i+.5)/bins*plot;
     ctx.beginPath();ctx.moveTo(x,mid-Math.min(1,hi)*amp);ctx.lineTo(x,mid-Math.max(-1,lo)*amp);ctx.stroke();
   }
   ctx.fillStyle="#9c9da4";ctx.font="12px system-ui";ctx.textAlign="right";
   ctx.fillText("+1",40,top+8);ctx.fillText("0",40,mid+4);ctx.fillText("−1",40,low);
   ctx.textAlign="center";for(let i=0;i<=5;i++)ctx.fillText(format(dur*i/5),L+plot*i/5,H-12);
   if(Number.isFinite(player.currentTime)&&player.currentTime>0){const x=X(player.currentTime*1000);ctx.strokeStyle="#edf2f6";ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,top);ctx.lineTo(x,low);ctx.stroke();}
 }
 player.addEventListener("timeupdate",draw);
 canvas.addEventListener("click",e=>{if(!result||player.hidden||!Number.isFinite(player.duration))return;const b=canvas.getBoundingClientRect(),ratio=Math.max(0,Math.min(1,((e.clientX-b.left)/b.width*1000-45)/939));player.currentTime=ratio*player.duration;draw();});
 function render(r,info,blob){
   result=r;analysisInfo=info;
   $("audioReport").hidden=false;$("audioWaveWrap").hidden=false;
   $("audioDuration").textContent=format(r.durationMs);
   $("audioFrames").textContent=num(r.frames.length)+" × 10 ms";
   $("audioRate").textContent=num(r.sampleRate)+" Hz";
   $("audioRMS").textContent=decimal(r.rmsDb)+" dBFS";
   $("audioActive").textContent=decimal(r.activeFraction*100)+" %";
   $("audioSegments").textContent=num(r.intervals.length);
   $("audioFeatures").textContent=r.melBands+" bandes / "+r.mfccCount+" MFCC";
   $("audioActualThreshold").textContent=decimal(r.thresholdDb)+" dBFS";
   $("audioOffsetResult").textContent=(r.offsetMs>=0?"+":"")+num(r.offsetMs)+" ms";
   $("audioPackets").textContent=info.track?num(info.track.packets)+" paquets AAC":"Décodage local";
   $("audioAnalysisName").textContent=info.fixture?(info.fixtureLabel||"Autotest synthétique · tonalité à 440 Hz"):info.name;
   $("audioMethod").textContent=info.focus?("Écoute du signal accentué uniquement. Centre/latéral : "+decimal(info.focus.centerSideDb,1)+" dB. Ce rapport n’indique pas la proportion de voix. La piste de sortie originale reste inchangée."):info.track?"Piste AAC copiée sans réencodage; analyse PCM séparée.":"Audio décodé par le navigateur; analyse PCM séparée.";
   $("audioTiming").textContent=info.track?("Durée présentation du conteneur : "+decimal(info.track.presentationSeconds,3)+" s. PCM décodé : "+decimal(info.decodedDuration,3)+" s. "+(Math.abs(info.track.presentationSeconds-info.decodedDuration)>.05?"Écart à vérifier avant synchronisation.":"Durées cohérentes à 50 ms près; vérifier le calage visuel.")):"Le décalage est relatif au début de la piste décodée. La piste isolée doit être calée sur la vidéo.";
   audioPlayback(blob);draw();buttons();
   window.dispatchEvent(new CustomEvent("meyden:audio-analysis",{detail:{analysis:r,info}}));
 }
 $("audioAnalyse").onclick=async()=>{
   let opt;try{opt=options()}catch(e){message(e.message,"err");return;}
   const kind=$("audioInput").value,f=kind==="voice"?vocals:source;if(!f||busy)return;
   const focus=$("audioFocus").checked;const g=begin("Extraction / décodage");clearResult();
   try{
     checkFile(f);let raw,track=null,blob=f,reason="";
     if(kind==="video"&&isMP4(f)){
       try{const r=await originalAAC(g);track=r.metadata;raw=r.bytes.buffer.slice(r.bytes.byteOffset,r.bytes.byteOffset+r.bytes.byteLength);blob=new Blob([r.bytes],{type:"audio/mp4"});}
       catch(e){if(g!==generation)return;reason="Extraction AAC directe indisponible ("+e.message+"). Essai de décodage du fichier original.";}
     }
     if(!raw){message(reason||"Décodage local de la piste…");raw=await f.arrayBuffer();}
     if(g!==generation)return;progress(12);const decoded=await decode(raw,focus);
     if(g!==generation)return;progress(30);status("Analyse du signal");message("Analyse spectrale et chronologie à 10 ms…");
     let r,focusInfo=null;
     if(focus){
       status("Accentuation de la piste");message("Calcul stéréo centre/latéral et accentuation harmonique, puis analyse acoustique…");
       const enhanced=await task("focus",decoded.focusChannels.map(c=>c.buffer),decoded.rate,opt);
       r=enhanced.analysis;focusInfo=enhanced.metrics;blob=new Blob([A.wav(enhanced.pcm)],{type:"audio/wav"});
     }else r=await task("analyse",decoded.pcm.buffer,decoded.rate,opt);
     if(g!==generation)return;
     render(r,{name:f.name,kind,track,focus:focusInfo,decodedDuration:decoded.duration,decodedChannels:decoded.channels,fixture:false},blob);
     status("Analyse terminée");message("Analyse locale terminée. "+(focus?"Le signal accentué peut toujours contenir des instruments. ":kind==="voice"?"Piste isolée fournie par vous.":"Le signal peut contenir musique et voix ; l’activité acoustique ne signifie pas que la voix est isolée.")+" Aucun média modifié.","ok");
   }catch(e){if(g===generation){status("Analyse impossible");message(String(e.message||e)+". Essayez une piste WAV ou M4A isolée.","err");}}finally{finish(g)}
 };
 const download=(bytes,type,name)=>{const url=URL.createObjectURL(new Blob([bytes],{type})),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);};
 $("audioOriginal").onclick=async()=>{
   if(!source||busy)return;const g=begin("Extraction AAC");
   try{message("Copie de la piste audio originale sans réencodage…");const r=await originalAAC(g);if(g!==generation)return;
     download(r.bytes,"audio/mp4","MEYDEN_Audio_Original.m4a");status("AAC original extrait");message(num(r.metadata.packets)+" paquets AAC copiés; "+decimal(r.metadata.presentationSeconds,3)+" s. Audio original extrait sans recompresser le son.","ok");
   }catch(e){if(g===generation){status("Extraction impossible");message(e.message,"err");}}finally{finish(g)}
 };
 $("audioJSON").onclick=()=>{
   if(!result)return;const {filtered,...r}=result;
   const payload={...r,analysis:analysisInfo,warning:"Activity and features are acoustic estimates, not speaker isolation, phoneme recognition or lip-sync."};
   download(JSON.stringify(payload,null,2),"application/json",analysisInfo.fixture?"MEYDEN_Audio_Autotest.json":"MEYDEN_Audio_Analyse.json");
 };
 $("audioWAV").onclick=()=>{if(result)download(A.wav(result.filtered),"audio/wav",analysisInfo.fixture?"MEYDEN_Audio_Autotest.wav":"MEYDEN_Audio_Analyse_Filtree.wav")};
 $("audioStop").onclick=()=>{generation++;releaseWorker();busy=false;$("audioProgress").hidden=true;status("Interrompu");message("Calcul interrompu; le fichier original reste intact.");buttons();};
 function equalPackets(a,b){
   const aa=M.trackInfo(a),bb=M.trackInfo(b);if(aa.ranges.length!==bb.ranges.length||aa.metadata.rawBytes!==bb.metadata.rawBytes)return false;
   for(let i=0;i<aa.ranges.length;i++){const A=aa.ranges[i],B=bb.ranges[i];if(A.size!==B.size)return false;for(let j=0;j<A.size;j++)if(a[A.offset+j]!==b[B.offset+j])return false;}return true;
 }
 $("audioSelfTest").onclick=async()=>{
   if(busy)return;const g=begin("Autotest");clearResult();
   try{
     message("Extraction et décodage MP4 synthétique (tonalité et silence)...");
     const fixture=Uint8Array.from(atob(MeydenAudioFixture),x=>x.charCodeAt(0));
     const r=await task("extract",fixture.slice().buffer);
     if(g!==generation)return;
     if(!equalPackets(fixture,r.bytes))throw new Error("Les octets AAC ne correspondent pas.");
     const decoded=await decode(r.bytes.buffer.slice(r.bytes.byteOffset,r.bytes.byteOffset+r.bytes.byteLength));
     if(g!==generation)return;
     const a=await task("analyse",decoded.pcm.buffer,decoded.rate,{offsetMs:0,thresholdDb:-40});
     if(g!==generation)return;
     const fq=a.frames[Math.round(a.frames.length*.45)]?.centroidHz;
     if(Math.abs(decoded.duration-1.6)>.10||Math.abs(fq-440)>100||a.activeMs<650||a.activeMs>1050)throw new Error("Décodage ou mesure du signal hors tolérance.");
     render(a,{name:"Tonalité synthétique 440 Hz",kind:"test",track:r.metadata,decodedDuration:decoded.duration,decodedChannels:decoded.channels,fixture:true},new Blob([r.bytes],{type:"audio/mp4"}));
     status("Autotest validé");message("Contrôle réussi : "+r.metadata.packets+" paquets AAC identiques octet par octet; tonalité détectée à "+decimal(fq,1)+" Hz et durée cohérente. Pas de média utilisateur envoyé.","ok");
   }catch(e){if(g===generation){status("Autotest échoué");message(String(e.message||e),"err");}}finally{finish(g)}
 };
 $("audioFocusTest").onclick=async()=>{
   if(busy)return;const g=begin("Autotest VoiceFocus");clearResult();
   try{message("Calcul sur un mélange synthétique : deux fréquences centrées et une fréquence latérale…");
     const r=await task("focus-test",null,16000);if(g!==generation)return;
     render(r.analysis,{name:"Autotest VoiceFocus",kind:"test",track:null,focus:r.metrics,fixture:true,fixtureLabel:"Autotest VoiceFocus · mélange synthétique",decodedDuration:r.metrics.seconds},new Blob([A.wav(r.pcm)],{type:"audio/wav"}));
     status(r.passed?"VoiceFocus validé":"VoiceFocus à revoir");message("Rapport centre/tonalité latérale amélioré de "+decimal(r.improvementDb,1)+" dB dans le test synthétique. Ce résultat ne mesure pas la séparation d’une voix chantée réelle.",r.passed?"ok":"err");
   }catch(e){if(g===generation){status("Autotest échoué");message(e.message,"err");}}finally{finish(g);}
 };
 buttons();
})();

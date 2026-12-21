/* MEYDEN Pro Stream V1 — indexed AVC decode + native 4K masked PNG frames
   written directly to a 64-bit MOV. AAC chunks copied verbatim. No media upload.
   Source: one conventional SDR 8-bit AVC/AAC track pair; explicit approved poses. */
"use strict";
(function(root){
 const req=typeof module!=="undefined"&&module.exports,P=req?require("./pro-media.js"):root.MeydenProMedia,A=req?require("./audio-mp4.js"):root.MeydenAudioMP4,R=req?require("./render.js"):root.MeydenRender,L=req?require("./lipmotion.js"):root.MeydenLipMotion,T=req?require("./pro-tile.js"):root.MeydenProTile,S=req?require("./lossless.js"):root.MeydenLossless,D=req?require("./audio.js"):root.MeydenAudio,Ph=req?require("./phonetics.js"):root.MeydenPhonetics,Auto=req?require("./pro-auto.js"):root.MeydenProAuto;
 const MAX_DURATION=180,MAX_FRAMES=10800,MAX_OUTPUT=P.MAX_OUTPUT,BLOCK=P.CHUNK;
 const dv=a=>new DataView(a.buffer,a.byteOffset,a.byteLength),str=(a,o,n=4)=>String.fromCharCode(...a.subarray(o,o+n)),eq=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]),assert=(x,m)=>{if(!x)throw Error(m);},sleep=ms=>new Promise(r=>setTimeout(r,ms));
 const children=(a,b)=>A.boxes(a,b.data,b.end),find=(bs,t)=>bs.find(b=>b.type===t),need=(bs,t)=>{const b=find(bs,t);assert(b,"Boîte absente : "+t);return b;},raw=(a,b)=>a.subarray(b.start,b.end);
 const words=(...xs)=>{const a=new Uint8Array(xs.length*4);xs.forEach((x,i)=>dv(a).setUint32(i*4,x));return a;};
 const concat=parts=>{const a=new Uint8Array(parts.reduce((s,p)=>s+p.length,0));let p=0;for(const b of parts){a.set(b,p);p+=b.length;}return a;};
 const box=(type,...parts)=>{const payload=concat(parts),a=new Uint8Array(payload.length+8);dv(a).setUint32(0,a.length);for(let j=0;j<4;j++)a[4+j]=type.charCodeAt(j);a.set(payload,8);return a;};
 const table=(type,rows)=>box(type,words(0,rows.length),...rows.map(r=>words(...r)));
 function offsets64(offsets){const a=new Uint8Array(8+offsets.length*8),d=dv(a);d.setUint32(4,offsets.length);offsets.forEach((v,j)=>{assert(Number.isSafeInteger(v)&&v>=0,"Offset invalide.");d.setBigUint64(8+j*8,BigInt(v));});return box("co64",a);}
 function sizeTable(sizes){const a=new Uint8Array(12+sizes.length*4),d=dv(a);d.setUint32(8,sizes.length);sizes.forEach((v,i)=>{assert(Number.isInteger(v)&&v>0&&v<=0xffffffff,"Taille échantillon invalide.");d.setUint32(12+i*4,v);});return box("stsz",a);}
 function runs(xs){const out=[];for(const x of xs){const last=out.at(-1);if(last&&last[1]===x)last[0]++;else out.push([1,x]);}return out;}
 const ftyp=()=>box("ftyp",new TextEncoder().encode("qt  "),words(0),new TextEncoder().encode("qt  "));
 function mdatHeader(length){const b=new Uint8Array(16),d=dv(b);d.setUint32(0,1);b.set([109,100,97,116],4);d.setBigUint64(8,BigInt(length));return b;}
 function prepare(info){
   const vi=info.tracks.findIndex(t=>t.type==="vide"),ai=info.tracks.findIndex(t=>t.type==="soun"),v=info.tracks[vi],au=info.tracks[ai];
   assert(info.tracks.length===2&&vi>=0&&ai>=0&&v.codec==="avc1"&&au.codec==="mp4a"&&v.codecs.length===1&&au.codecs.length===1,"Rendu Pro : exactement une piste AVC1/H.264 SDR et une AAC mp4a requises.");
   assert(v.width>=16&&v.height>=16&&v.width%2===0&&v.height%2===0&&v.width*v.height<=T.MAX&&v.samples<=MAX_FRAMES&&v.presentationSeconds<=MAX_DURATION,"Rendu Pro limité à 4096 × 2160 pixels (ou équivalent), 3 min et 10 800 images.");
   const a=info.container.a,d=dv(a),entry=v.meta.entries[0],ec=A.boxes(a,entry.data+78,entry.end),avcc=need(ec,"avcC"),description=a.slice(avcc.data,avcc.end);
   assert(description.length>=7&&description[0]===1&&[66,77,88,100].includes(description[1]),"Profil AVC non 8 bits ou non pris en charge.");
   if(description[1]===100){let ptr=6;for(let j=0;j<(description[5]&31);j++){assert(ptr+2<=description.length,"avcC tronqué.");ptr+=2+(description[ptr]*256+description[ptr+1]);}assert(ptr<description.length,"avcC PPS absent.");let count=description[ptr++];for(let j=0;j<count;j++){assert(ptr+2<=description.length,"avcC PPS tronqué.");ptr+=2+description[ptr]*256+description[ptr+1];}if(ptr+4<=description.length)assert((description[ptr+1]&7)===0&&(description[ptr+2]&7)===0,"Profondeur AVC supérieure à 8 bits.");}
   const col=find(ec,"colr");if(col&&col.data+10<=col.end&&["nclc","nclx"].includes(str(a,col.data)))assert(d.getUint16(col.data+4)!==9&&![16,18].includes(d.getUint16(col.data+6)),"Source HDR / BT.2020 : mode 8 bits strict refusé.");
   const pasp=find(ec,"pasp");assert(!find(ec,"clap")&&(!pasp||pasp.data+8<=pasp.end&&d.getUint32(pasp.data)===d.getUint32(pasp.data+4)),"Recadrage ou pixels non carrés non pris en charge.");
   const tkhd=need(children(a,v.meta.trak),"tkhd"),ver=a[tkhd.data],mp=tkhd.data+(ver===1?52:40),ident=[65536,0,0,0,65536,0,0,0,1073741824];
   assert((ver===0||ver===1)&&mp+44<=tkhd.end&&ident.every((x,i)=>d.getInt32(mp+i*4)===x)&&d.getUint32(mp+36)===v.width*65536&&d.getUint32(mp+40)===v.height*65536,"Rotation ou dimensions d’affichage non prises en charge.");
   const ae=au.meta.entries[0],aversion=d.getUint16(ae.data+8);assert(aversion<=1,"Description AAC non prise en charge.");const ac=A.boxes(a,ae.data+28+(aversion===1?16:0),ae.end),wave=find(ac,"wave");
   assert(find(ac,"esds")||wave&&find(children(a,wave),"esds"),"Configuration AAC non reconnue.");
   assert(v.edits.length<=1&&v.edits.every(e=>e.rate===1&&Number.isSafeInteger(e.mediaTime)&&e.mediaTime>=0),"Montage vidéo complexe non pris en charge.");
   const shift=v.edits[0]?.mediaTime||0;
   const samples=Array.from({length:v.samples},(_,i)=>{const s=v.sample(i),pts=s.pts-shift;return {...s,pts,timestamp:Math.round(pts*1e6/v.scale)};});
   const presentation=[...samples].sort((a,b)=>a.pts-b.pts);
   assert(samples[0].key&&presentation[0].pts===0&&presentation.every((s,i)=>s.descriptionIndex===1&&(!i||s.pts===presentation[i-1].pts+presentation[i-1].duration)),"Chronologie vidéo discontinue, pré-roll ou description multiple.");
   const end=presentation.at(-1).pts+presentation.at(-1).duration,seconds=v.presentationSeconds;
   assert(Math.abs(end/v.scale-seconds)<.05&&Math.abs(au.presentationSeconds-seconds)<.2,"Durées média incompatibles.");
   return {info,a,v,au,vi,ai,width:v.width,height:v.height,media:{scale:v.scale},presentation,samples,seconds,end,config:{codec:"avc1."+Array.from(description.subarray(1,4),x=>x.toString(16).padStart(2,"0")).join("").toUpperCase(),codedWidth:v.width,codedHeight:v.height,description}};
 }
 function rewriteAudio(a,b,newOffsets){
   if(b.type==="stco"||b.type==="co64")return offsets64(newOffsets);
   if(["trak","mdia","minf","stbl"].includes(b.type))return box(b.type,...children(a,b).map(x=>rewriteAudio(a,x,newOffsets)));
   return raw(a,b);
 }
 function videoTrack(p,frames){
   const a=p.a,entry=p.v.meta.entries[0],prefix=a.slice(entry.data,entry.data+78),pd=dv(prefix),name=new TextEncoder().encode("MEYDEN PNG");
   prefix.fill(0,8,24);prefix.fill(0,42,74);prefix[42]=name.length;prefix.set(name,43);pd.setUint16(74,24);pd.setInt16(76,-1);
   const stsd=box("stsd",words(0,1),box("png ",prefix)),stts=table("stts",runs(p.presentation.map(s=>s.duration))),stsc=table("stsc",[[1,1,1]]),stsz=sizeTable(frames.map(s=>s.size)),co64=offsets64(frames.map(s=>s.offset));
   const stbl=box("stbl",stsd,stts,stsc,stsz,co64);
   function transform(b){
     if(b.type==="stbl")return stbl;
     if(b.type==="mdhd"){const r=a.slice(b.start,b.end),d=dv(r),ver=r[b.head],pos=b.head+(ver===1?24:16);if(ver===1)d.setBigUint64(pos,BigInt(p.end));else d.setUint32(pos,p.end);return r;}
     if(b.type==="edts"){const r=a.slice(b.start,b.end),d=dv(r),elst=need(children(a,b),"elst"),wide=a[elst.data]===1,pos=elst.data-b.start+8+(wide?8:4);if(wide)d.setBigInt64(pos,0n);else d.setInt32(pos,0);return r;}
     if(b.type==="trak")return box("trak",...children(a,b).filter(x=>["tkhd","edts","mdia"].includes(x.type)).map(transform));
     if(["mdia","minf"].includes(b.type))return box(b.type,...children(a,b).map(transform));
     return raw(a,b);
   }
   return transform(p.v.meta.trak);
 }
 function buildMoov(p,frames,audioOffsets){
   assert(frames.length===p.presentation.length&&audioOffsets.length===p.au.chunks.length,"Table de sortie incomplète.");
   assert(frames.every((f,i)=>f.timestamp===p.presentation[i].timestamp&&(i===0||f.offset===frames[i-1].offset+frames[i-1].size)),"Séquence PNG incohérente.");
   return box("moov",raw(p.a,p.info.container.mvhd),videoTrack(p,frames),rewriteAudio(p.a,p.au.meta.trak,audioOffsets));
 }
 async function sha(bytes){return new Uint8Array(await root.crypto.subtle.digest("SHA-256",bytes));}
 function createMux(p,writer,{maxOutput=MAX_OUTPUT,cancelled=()=>false,onProgress=()=>{}}={}){
   const frames=[],audioOffsets=[];let pos=0,started=false,closed=false,videoBytes=0;
   const check=()=>{if(cancelled())throw Error("Rendu interrompu.");};
   async function write(a){check();assert(pos+a.length<=maxOutput&&maxOutput<=MAX_OUTPUT,"Sortie supérieure à la limite de 256 Gio ou à la limite configurée.");await writer.write(a);pos+=a.length;}
   return {
     async begin(){assert(!started,"Rendu déjà démarré.");started=true;await write(ftyp());await write(mdatHeader(16));},
     async frame(bytes,timestamp){assert(started&&!closed&&frames.length<p.presentation.length,"Écriture vidéo hors séquence.");
       const s=p.presentation[frames.length],png=S.pngInfo(bytes);assert(timestamp===s.timestamp&&png.width===p.width&&png.height===p.height&&png.depth===8&&[2,6].includes(png.color)&&bytes.length<=P.MAX_SAMPLE,"Échantillon PNG ou horodatage invalide.");
       const offset=pos,hash=await sha(bytes);await write(bytes);frames.push({offset,size:bytes.length,timestamp,hash});videoBytes+=bytes.length;return pos;},
     async finish(source){assert(started&&!closed&&frames.length===p.presentation.length,"Images manquantes.");
       for(let j=0;j<p.au.chunks.length;j++){check();const c=p.au.chunks[j];audioOffsets.push(pos);for(let i=0;i<c.size;i+=BLOCK){const a=await P.read(source,c.offset+i,Math.min(BLOCK,c.size-i));await write(a);}if(j%64===0||j===p.au.chunks.length-1)onProgress({phase:"audio",done:j+1,total:p.au.chunks.length,bytes:pos});}
       const endMdat=pos,moov=buildMoov(p,frames,audioOffsets);await write(moov);check();await writer.write({type:"write",position:ftyp().length,data:mdatHeader(endMdat-ftyp().length)});check();await writer.close();closed=true;
       return {frames,audioOffsets,size:pos,videoBytes,audioPackets:p.au.samples,width:p.width,height:p.height,seconds:p.seconds};},
     async abort(){if(!closed){try{await writer.abort?.();}catch{}closed=true;}}
   };
 }
 async function verify(source,p,out,report,{cancelled=()=>false,onProgress=()=>{}}={}){
   const check=()=>{if(cancelled())throw Error("Audit de sortie interrompu : fichier non vérifié.");};
   assert(out.size===report.size,"Taille de sortie différente.");
   const q=await P.inspect(out,{maxFile:MAX_OUTPUT}),v=q.tracks.find(t=>t.type==="vide"),au=q.tracks.find(t=>t.type==="soun");
   assert(q.tracks.length===2&&v.codec==="png "&&v.width===p.width&&v.height===p.height&&v.samples===p.presentation.length&&v.scale===p.v.scale&&v.offset64,"Tables vidéo de sortie incorrectes.");
   assert(au.codec==="mp4a"&&au.samples===p.au.samples&&au.scale===p.au.scale&&au.totalBytes===p.au.totalBytes&&au.chunks.length===p.au.chunks.length&&au.offset64,"Tables AAC de sortie incorrectes.");
   assert(eq(rewriteAudio(p.a,p.au.meta.trak,p.au.chunks.map(()=>0)),rewriteAudio(q.container.a,au.meta.trak,au.chunks.map(()=>0))),"Métadonnées audio modifiées, hors offsets.");
   for(let i=0;i<report.frames.length;i++){check();const s=v.sample(i),f=report.frames[i],expected=p.presentation[i];assert(s.offset===f.offset&&s.size===f.size&&s.pts===expected.pts&&s.duration===expected.duration,"Chronologie PNG de sortie différente.");const b=await P.read(out,s.offset,s.size);assert(eq(await sha(b),f.hash),"Octets PNG stockés différents.");if(i%8===0||i===report.frames.length-1)onProgress({phase:"verify-video",done:i+1,total:report.frames.length,bytes:out.size});}
   for(let j=0;j<au.chunks.length;j++){check();const a=p.au.chunks[j],b=au.chunks[j];assert(b.offset===report.audioOffsets[j]&&a.size===b.size&&a.count===b.count,"Chunk AAC différent.");for(let k=0;k<a.size;k+=BLOCK){check();const n=Math.min(BLOCK,a.size-k);assert(eq(await P.read(source,a.offset+k,n),await P.read(out,b.offset+k,n)),"Octets AAC différents.");}if(j%64===0||j===au.chunks.length-1)onProgress({phase:"verify-audio",done:j+1,total:au.chunks.length,bytes:out.size});}
   return {audioExact:true,storedPNGExact:true,frames:report.frames.length,audioPackets:au.samples,size:out.size};
 }
 function canvas(w,h){const c=typeof OffscreenCanvas==="function"?new OffscreenCanvas(w,h):document.createElement("canvas");c.width=w;c.height=h;return c;}
 async function pngRoundtrip(c,ctx,checkCtx,rgba,w,h){
   ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba),w,h),0,0);
   const png=c.convertToBlob?await c.convertToBlob({type:"image/png"}):await new Promise((ok,err)=>c.toBlob(b=>b?ok(b):err(Error("PNG indisponible.")),"image/png"));
   const bitmap=await createImageBitmap(png,{colorSpaceConversion:"none",premultiplyAlpha:"none"});
   try{checkCtx.clearRect(0,0,w,h);checkCtx.drawImage(bitmap,0,0);assert(eq(rgba,checkCtx.getImageData(0,0,w,h).data),"Pixels PNG décodés différents.");}finally{bitmap.close();}
   return new Uint8Array(await png.arrayBuffer());
 }
 async function decodeFrames(p,source,handle,{cancelled=()=>false}={}){
   assert(typeof root.VideoDecoder==="function"&&typeof root.EncodedVideoChunk==="function","WebCodecs vidéo indisponible.");
   assert((await root.VideoDecoder.isConfigSupported(p.config)).supported,"Décodeur AVC non disponible.");
   const pending=new Map();let err=null,index=0;const check=()=>{if(cancelled())throw Error("Rendu interrompu.");if(err)throw err;};
   const d=new root.VideoDecoder({output:f=>{if(err||pending.has(f.timestamp)||pending.size>=24){f.close();if(!err)err=Error("Tampon de décodage hors limites.");return;}pending.set(f.timestamp,f);},error:e=>err=e});
   try{d.configure(p.config);
     async function drain(){check();while(index<p.presentation.length&&pending.has(p.presentation[index].timestamp)){check();const s=p.presentation[index],f=pending.get(s.timestamp);pending.delete(s.timestamp);try{assert(f.displayWidth===p.width&&f.displayHeight===p.height,"Dimensions décodées différentes.");await handle(f,index,s);index++;}finally{f.close();}}}
     for(const s of p.samples){check();const b=await P.read(source,s.offset,s.size);d.decode(new root.EncodedVideoChunk({type:s.key?"key":"delta",timestamp:s.timestamp,duration:Math.round(s.duration*1e6/p.v.scale),data:b}));
       await drain();if(d.decodeQueueSize>6||pending.size>6){let i=0;do{await sleep(4);await drain();check();if(++i>4000)throw Error("Décodeur bloqué.");}while(d.decodeQueueSize>6||pending.size>6);}
     }
     // Flush may release reordered final frames; drain concurrently to bound retained frames.
     let done=false;const flushed=d.flush().then(()=>{done=true;},e=>{err=e;done=true;});let i=0;
     while(!done){await drain();check();await sleep(4);if(++i>7500)throw Error("Finalisation décodeur : délai dépassé.");}
     await flushed;await drain();check();assert(index===p.presentation.length&&!pending.size,"Images décodées manquantes.");
   }finally{for(const f of pending.values())f.close();if(d.state!=="closed")d.close();}
 }
 async function audioOnly(source,p,{cancelled=()=>false}={}){
   // The compressed AAC of a 3-minute clip is small relative to video. Never read the whole MP4.
   assert(p.au.totalBytes<=64*1024**2,"Piste audio compressée supérieure à 64 Mio.");
   const header=ftyp(),offsets=[],parts=[];let pos=header.length+16;
   for(const c of p.au.chunks){if(cancelled())throw Error("Analyse audio interrompue.");offsets.push(pos);for(let i=0;i<c.size;i+=BLOCK){const b=await P.read(source,c.offset+i,Math.min(BLOCK,c.size-i));parts.push(b);pos+=b.length;}}
   const moov=box("moov",raw(p.a,p.info.container.mvhd),rewriteAudio(p.a,p.au.meta.trak,offsets));
   return new Blob([header,mdatHeader(pos-header.length),...parts,moov],{type:"audio/mp4"});
 }
 async function analyseAudio(source,p,{vocals=null,cancelled=()=>false}={}){
   const Audio= root.AudioContext||root.webkitAudioContext;assert(Audio,"Décodage audio indisponible.");
   const ac=new Audio();try{
     const blob=vocals||await audioOnly(source,p,{cancelled});assert(blob.size<=64*1024**2,"Piste d’analyse supérieure à 64 Mio.");
     const decoded=await ac.decodeAudioData(await blob.arrayBuffer());assert(Math.abs(decoded.duration-p.seconds)<.2,"Durée audio décodée différente de la vidéo : alignez d’abord la piste vocale.");
     if(cancelled())throw Error("Analyse audio interrompue.");
     const chans=Array.from({length:decoded.numberOfChannels},(_,i)=>decoded.getChannelData(i)),pcm=D.mono(chans);
     // Keep the CPU-heavy analysis off the UI thread, and cancel independently.
     if(typeof root.Worker==="function"){
       const worker=new root.Worker("./pro-audio-worker.js?v=1.0.0");
       try{return await new Promise((resolve,reject)=>{
         const timer=setInterval(()=>{if(cancelled()){clearInterval(timer);reject(Error("Analyse audio interrompue."));}},100);
         worker.onmessage=e=>{clearInterval(timer);const r=e.data;r.ok?resolve(r):reject(Error(r.error||"Analyse audio refusée."));};
         worker.onerror=e=>{clearInterval(timer);reject(Error(e.message||"Worker audio indisponible."));};
         try{worker.postMessage({pcm,rate:decoded.sampleRate},[pcm.buffer]);}catch(e){clearInterval(timer);reject(e);}
       });}finally{worker.terminate();}
     }
     const a=D.analyse(pcm,decoded.sampleRate),timeline=Ph.timeline(a);
     return {timeline,accepted:timeline.poses.filter(x=>x.weight>0).length,total:timeline.poses.length};
   }finally{try{await ac.close();}catch{}}
 }
 // Browser worker for the new analysis-only separation. The source AAC is not replaced.
 async function voiceWorker(data,{cancelled=()=>false,onProgress=()=>{}}={}){
   assert(typeof root.Worker==="function","Worker audio indisponible sur cet appareil.");
   if(cancelled())throw Error("Séparation interrompue.");
   const worker=new root.Worker("./pro-voice-worker.js?v=1.0.0");
   try{return await new Promise((resolve,reject)=>{
     const timer=setInterval(()=>{if(cancelled()){clearInterval(timer);reject(Error("Séparation interrompue."));}},100);
     worker.onmessage=e=>{
       const r=e.data;if(r.type==="progress"){onProgress(r);return;}
       clearInterval(timer);if(r.type==="done")resolve(r.result);else reject(Error(r.error||"Séparation refusée."));
     };
     worker.onerror=e=>{clearInterval(timer);reject(Error(e.message||"Worker de séparation indisponible."));};
     const transfer=[data.pcm?.buffer,data.reference?.buffer].filter(Boolean);
     try{worker.postMessage(data,transfer);}catch(e){clearInterval(timer);reject(e);}
   });}finally{worker.terminate();}
 }
 async function separateAudio(source,p,{instrumental=null,cancelled=()=>false,onProgress=()=>{}}={}){
   const Audio=root.AudioContext||root.webkitAudioContext;assert(Audio,"Décodage audio indisponible.");
   const ac=new Audio();try{
     const decode=async b=>{assert(b.size<=64*1024**2,"Piste d’analyse supérieure à 64 Mio.");const a=await ac.decodeAudioData(await b.arrayBuffer());assert(a.duration<=180.05&&a.numberOfChannels<=8,"Piste audio supérieure à 3 min ou trop de canaux.");return {pcm:D.mono(Array.from({length:a.numberOfChannels},(_,i)=>a.getChannelData(i))),rate:a.sampleRate,duration:a.duration};};
     const mix=await decode(await audioOnly(source,p,{cancelled}));assert(Math.abs(mix.duration-p.seconds)<.2,"Durée AAC décodée différente de la vidéo.");
     if(cancelled())throw Error("Séparation interrompue.");
     const ref=instrumental?await decode(instrumental):null;
     if(cancelled())throw Error("Séparation interrompue.");
     return await voiceWorker({pcm:mix.pcm,rate:mix.rate,reference:ref?.pcm,referenceRate:ref?.rate},{cancelled,onProgress});
   }finally{try{await ac.close();}catch{}}
 }
 async function separateNeural(source,p,{model=null,backend="auto",cancelled=()=>false,onProgress=()=>{}}={}){
   assert(typeof root.Worker==="function","Worker neuronal indisponible.");
   assert(typeof root.AudioContext==="function"||typeof root.webkitAudioContext==="function","Décodage audio indisponible.");
   assert(!(root.navigator?.deviceMemory&&root.navigator.deviceMemory<8),"Mémoire déclarée inférieure à 8 Gio : ce modèle expérimental est trop lourd pour cet appareil.");
   const Audio=root.AudioContext||root.webkitAudioContext,ac=new Audio({sampleRate:44100});
   let left,right;
   try{
     const b=await audioOnly(source,p,{cancelled});
     const a=await ac.decodeAudioData(await b.arrayBuffer());
     assert(a.sampleRate===44100&&a.numberOfChannels<=2&&a.numberOfChannels>=1,"HTDemucs exige du PCM mono/stéréo à 44,1 kHz.");
     assert(a.duration<=180.05&&Math.abs(a.duration-p.seconds)<.2,"Durée PCM incompatible.");
     left=a.getChannelData(0).slice();right=a.getChannelData(a.numberOfChannels-1).slice();
   }finally{try{await ac.close();}catch{}}
   if(cancelled())throw Error("Séparation interrompue.");
   const worker=new root.Worker("./pro-neural-worker.mjs?v=1.0.0",{type:"module"});
   try{return await new Promise((resolve,reject)=>{
     let last=Date.now();
     const timer=setInterval(()=>{if(cancelled()||Date.now()-last>300000){clearInterval(timer);reject(Error(cancelled()?"Séparation interrompue.":"Le moteur ne répond plus depuis 5 minutes."));}},100);
     worker.onmessage=e=>{last=Date.now();const r=e.data;if(r.type==="progress"){onProgress(r);return;}clearInterval(timer);if(r.type==="done")resolve(r.result);else reject(Error(r.error||"Inférence refusée."));};
     worker.onerror=e=>{clearInterval(timer);reject(Error(e.message||"Worker neuronal indisponible."));};
     try{worker.postMessage({left,right,model,backend},[left.buffer,right.buffer]);}catch(e){clearInterval(timer);reject(e);}
   });}finally{worker.terminate();}
 }
 function applyAudioGuidance(p,map,timeline){
   let proposed=0,protectedCount=0;
   if(!timeline)return {proposed,protectedCount};
   assert(timeline.hopMs===10&&Array.isArray(timeline.poses)&&Array.isArray(timeline.frames)&&timeline.poses.length===timeline.frames.length&&Math.abs(timeline.durationMs-p.seconds*1000)<200,"Chronologie audio incompatible.");
   for(const [i,e] of map){if(!e.interpolated)continue;const j=Math.floor((p.presentation[i].pts/p.v.scale*1000-timeline.offsetMs)/timeline.hopMs),pose=timeline.poses[j],r=timeline.frames[j];
     if(!pose||!r||pose.weight<=0||r.score<.15){map.delete(i);protectedCount++;continue;}
     assert([pose.open,pose.width,pose.weight].every(Number.isFinite)&&pose.open>=0&&pose.open<=1&&pose.width>=.4&&pose.width<=1.6&&pose.weight<=1,"Pose audio invalide.");
     map.set(i,{...e,pose:{...pose},audioGuided:true});proposed++;
   }
   return {proposed,protectedCount};
 }
 async function render(source,p,plan,writer,{interpolate=true,audioTimeline=null,autoPlan=null,cancelled=()=>false,onProgress=()=>{},maxOutput=MAX_OUTPUT}={}){
   assert(typeof root.createImageBitmap==="function","Décodeur PNG indisponible.");
   const {map,added}=S.expandPlan(p,plan,interpolate),audioGuide=applyAudioGuidance(p,map,audioTimeline);const auto=autoPlan?Auto.validatePlan(p,autoPlan):new Map();assert(map.size+auto.size>0,"Ajoutez une zone et une pose validées ou confirmez le plan automatique.");
   const ac=autoPlan?Auto.makeCanvas(autoPlan.w,autoPlan.h):null,ax=ac?.getContext("2d",{willReadFrequently:true});
   const mux=createMux(p,writer,{maxOutput,cancelled,onProgress}),c=canvas(p.width,p.height),ctx=c.getContext("2d",{willReadFrequently:true}),cc=canvas(p.width,p.height),checkCtx=cc.getContext("2d",{willReadFrequently:true});
   let edited=0,skipped=0,interpolated=0,autoEdited=0,autoSkipped=0,outside=0,inside=0,preview=null;
   try{await mux.begin();await decodeFrames(p,source,async(f,i,s)=>{
     ctx.drawImage(f,0,0);const src=ctx.getImageData(0,0,p.width,p.height).data,manual=map.get(i),e=manual||auto.get(i),automatic=!!e&&!manual;let rgba=src,mask=null,changed=false,guard=false;
     if(e){if(automatic){ax.drawImage(f,0,0,autoPlan.w,autoPlan.h);guard=R.compareSignature(e.signature,R.signature(ax.getImageData(0,0,autoPlan.w,autoPlan.h).data,autoPlan.w,autoPlan.h,e.region)).passed;}else guard=R.compareSignature(e.signature,R.signature(src,p.width,p.height,e.region)).passed;}
     if(e&&guard){
       const r=await T.apply(src,p.width,p.height,e.region,e.pose,{sourceOpen:e.sourceOpen,strength:e.strength,approved:true});
       if(r.audit.insideChanged){rgba=r.output;mask=r.mask;edited++;if(e.interpolated)interpolated++;if(automatic)autoEdited++;inside+=r.audit.insideChanged;changed=true;}else skipped++;
     }else if(e)skipped++;
     if(automatic&&!changed)autoSkipped++;
     const png=await pngRoundtrip(c,ctx,checkCtx,rgba,p.width,p.height),back=checkCtx.getImageData(0,0,p.width,p.height).data;
     if(mask){const q=L.audit(src,back,mask);assert(q.passed&&!q.outsideChanged,"Pixels hors masque modifiés.");outside+=q.outside;}
     else{assert(eq(src,back),"Image non retouchée altérée.");outside+=p.width*p.height;}
     const bytes=await mux.frame(png,s.timestamp);if(changed&&!preview)preview=new Blob([png],{type:"image/png"});
     onProgress({phase:"video",done:i+1,total:p.presentation.length,edited,skipped,bytes});
   },{cancelled});
   assert(edited>0,"Aucune retouche retenue, export annulé : vérifiez les signatures et poses.");
   const report=await mux.finish(source);return {...report,edited,skipped,interpolated,interpolationProposed:added,audioGuide,autoEdited,autoSkipped,autoProposed:auto.size,outside,inside,changedOutside:0,preview};
   }catch(e){await mux.abort();throw e;}
 }
 // Self-test only: capped in-memory sink, not used by production large-file path.
 function memorySink(cap=64*1024**2){
   const parts=[];let pos=0,closed=false,aborted=false,patch=null;
   return {async write(value){assert(!closed&&!aborted,"Destination fermée.");if(value?.type==="write"){assert(value.position===ftyp().length&&value.data.length===16,"Patch mémoire inattendu.");patch=value.data.slice();return;}assert(pos+value.length<=cap,"Autotest mémoire trop volumineux.");parts.push(value.slice());pos+=value.length;},async close(){assert(patch,"Patch mdat manquant.");parts[1]=patch;closed=true;},async abort(){aborted=true;parts.length=0;},file(){assert(closed,"Autotest non terminé.");return new Blob(parts,{type:"video/quicktime"});}};
 }
 async function selfTest(source,region,{onProgress=()=>{},cancelled=()=>false}={}){
   const p=prepare(await P.inspect(source)),c=canvas(p.width,p.height),ctx=c.getContext("2d",{willReadFrequently:true});let anchor=null;
   // Obtain a real decoded signature from the fixture's first frame; no invented pixels.
   await decodeFrames(p,source,async(f,i)=>{if(i===0){ctx.drawImage(f,0,0);anchor=R.signature(ctx.getImageData(0,0,p.width,p.height).data,p.width,p.height,region);}},{cancelled});
   const plan=[{time:0,width:p.width,height:p.height,approved:true,region,signature:anchor,pose:{open:.9,width:1.2,weight:1},sourceOpen:.2,strength:1}];
   const writer=memorySink(),report=await render(source,p,plan,writer,{maxOutput:64*1024**2,onProgress,cancelled});const out=writer.file(),audit=await verify(source,p,out,report,{onProgress,cancelled});
   return {...report,...audit,blob:out};
 }
 // Synthetic integration control: build one known proposal from a decoded fixture.
 // This intentionally does NOT certify face detection or real phoneme recognition.
 async function selfTestAuto(source,region,{onProgress=()=>{},cancelled=()=>false}={}){
   const p=prepare(await P.inspect(source)),{w,h}=Auto.rasterSize(p.width,p.height),c=Auto.makeCanvas(w,h),ctx=c.getContext("2d",{willReadFrequently:true}),entries=new Map();
   await decodeFrames(p,source,async(f,i,s)=>{if(i!==0)return;ctx.drawImage(f,0,0,w,h);const signature=R.signature(ctx.getImageData(0,0,w,h).data,w,h,region);entries.set(i,{timestamp:s.timestamp,signature,region,pose:{open:.9,width:1.2,weight:1},sourceOpen:.2,strength:.75});},{cancelled});
   const autoPlan={version:1,approved:true,sourceWidth:p.width,sourceHeight:p.height,w,h,frameCount:p.presentation.length,entries};
   const writer=memorySink(),report=await render(source,p,[],writer,{autoPlan,maxOutput:64*1024**2,onProgress,cancelled});assert(report.autoEdited===1&&report.edited===1&&report.changedOutside===0,"Intégration automatique de contrôle échouée.");
   const out=writer.file(),audit=await verify(source,p,out,report,{onProgress,cancelled});return {...report,...audit,blob:out};
 }
 const api={version:"1.0.0",MAX_OUTPUT,prepare,createMux,buildMoov,verify,decodeFrames,render,selfTest,selfTestAuto,memorySink,audioOnly,analyseAudio,separateAudio,separateNeural,voiceWorker,applyAudioGuidance};
 if(req)module.exports=api;else root.MeydenProStream=Object.freeze(api);
})(globalThis);

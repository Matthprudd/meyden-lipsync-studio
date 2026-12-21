/* MEYDEN Render Lossless — original RGBA frame comparison, PNG video in QuickTime MOV,
   exact original AAC, guarded interpolation between approved neighboring keyframes.
   No external service. PNG is intentionally not advertised as browser-playable MP4. */
"use strict";
(function(root){
 const req=typeof module!=="undefined"&&module.exports, M=req?require("./render-mp4.js"):root.MeydenRenderMP4,A=req?require("./audio-mp4.js"):root.MeydenAudioMP4,R=req?require("./render.js"):root.MeydenRender,L=req?require("./lipmotion.js"):root.MeydenLipMotion,C=req?require("./compute.js"):root.MeydenCompute;
 const MAX_OUTPUT=2*1024*1024*1024-1,MAX_GAP=.4,clamp=(v,l,h)=>Math.max(l,Math.min(h,v)),sleep=ms=>new Promise(r=>setTimeout(r,ms));
 const view=a=>new DataView(a.buffer,a.byteOffset,a.byteLength),ascii=(a,o,n=4)=>String.fromCharCode(...a.subarray(o,o+n));
 const words=(...xs)=>{const a=new Uint8Array(xs.length*4),d=view(a);xs.forEach((x,i)=>d.setUint32(i*4,x));return a;};
 const concat=parts=>{const a=new Uint8Array(parts.reduce((s,p)=>s+p.length,0));let i=0;for(const p of parts){a.set(p,i);i+=p.length;}return a;};
 const box=(type,...parts)=>{const p=concat(parts),a=new Uint8Array(p.length+8);view(a).setUint32(0,a.length);for(let i=0;i<4;i++)a[i+4]=type.charCodeAt(i);a.set(p,8);return a;};
 const table=(type,rows)=>box(type,words(0,rows.length),...rows.map(r=>words(...r)));
 const raw=(a,b)=>a.subarray(b.start,b.end),children=(a,b)=>A.boxes(a,b.data,b.end),one=(bs,type)=>{const b=bs.find(b=>b.type===type);if(!b)throw Error("Table MOV absente : "+type);return b;};
 const eq=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
 const runs=vs=>{const rows=[];for(const v of vs){const last=rows.at(-1);if(last&&last[1]===v)last[0]++;else rows.push([1,v]);}return rows;};
 const lerp=(a,b,t)=>a+(b-a)*t;
 function expandPlan(p,plan,interpolate=false){
   const map=R.planMap(p,plan),anchors=[...map.entries()].sort((a,b)=>a[0]-b[0]);let added=0;
   if(!interpolate)return {map,anchors:anchors.length,added};
   for(let j=1;j<anchors.length;j++){
     const [i,a]=anchors[j-1],[k,b]=anchors[j],gap=(p.presentation[k].pts-p.presentation[i].pts)/p.media.scale;
     if(k-i<2||gap>MAX_GAP||!R.compareSignature(a.signature,b.signature).passed)continue;
     const ra=a.region,rb=b.region;
     if(Math.abs(ra.x-rb.x)>Math.min(ra.w,rb.w)*.18||Math.abs(ra.y-rb.y)>Math.min(ra.h,rb.h)*.18||
        Math.abs(ra.w-rb.w)>Math.min(ra.w,rb.w)*.18||Math.abs(ra.h-rb.h)>Math.min(ra.h,rb.h)*.18)continue;
     for(let f=i+1;f<k;f++){
       const t=(p.presentation[f].pts-p.presentation[i].pts)/(p.presentation[k].pts-p.presentation[i].pts);
       const mix=(x,y,ks)=>Object.fromEntries(ks.map(v=>[v,lerp(x[v],y[v],t)]));
       map.set(f,{...a,time:p.presentation[f].pts/p.media.scale,region:mix(ra,rb,["x","y","w","h"]),pose:mix(a.pose,b.pose,["open","width","weight"]),sourceOpen:lerp(a.sourceOpen,b.sourceOpen,t),strength:lerp(a.strength,b.strength,t),signature:a.signature.map((v,n)=>lerp(v,b.signature[n],t)),interpolated:true});added++;
     }
   }
   return {map,anchors:anchors.length,added};
 }
 function pngInfo(b){
   if(!(b instanceof Uint8Array)||b.length<33||!eq(b.subarray(0,8),new Uint8Array([137,80,78,71,13,10,26,10]))||ascii(b,12)!=="IHDR"||view(b).getUint32(8)!==13)throw Error("Échantillon PNG invalide.");
   const d=view(b);return {width:d.getUint32(16),height:d.getUint32(20),depth:b[24],color:b[25]};
 }
 function patchDuration(a,p){const r=a.slice(p.mdhd.start,p.mdhd.end),d=view(r),at=p.media.p+4-p.mdhd.start;if(p.media.v===1)d.setBigUint64(at,BigInt(p.end));else d.setUint32(at,p.end);return r;}
 // Each part is a verified, immutable PNG Blob. No 1+ GiB intermediate Uint8Array copy.
 function layout(p,infos){
   const a=p.a,n=p.presentation.length;
   if(!Array.isArray(infos)||infos.length!==n||infos.some((v,i)=>!Number.isSafeInteger(v.size)||v.size<33||v.timestamp!==p.presentation[i].timestamp||v.width!==p.width||v.height!==p.height))throw Error("Échantillons PNG ou chronologie incomplets.");
   const videoBytes=infos.reduce((s,v)=>s+v.size,0),audioBytes=p.audio.metadata.rawBytes;
   if(videoBytes+audioBytes>MAX_OUTPUT-1000000)throw Error("Le MOV sans perte dépasserait 2 Go : réduisez la durée ou la résolution en amont.");
   const prefix=a.slice(p.entry.data,p.entry.data+78),pd=view(prefix);
   prefix.fill(0,8,24);prefix.fill(0,42,74);const name=new TextEncoder().encode("MEYDEN PNG Lossless");prefix[42]=name.length;prefix.set(name,43);pd.setUint16(74,24);pd.setInt16(76,-1);
   const stsd=box("stsd",words(0,1),box("png ",prefix));
   const stts=table("stts",runs(p.presentation.map(s=>s.duration))),stsc=table("stsc",[[1,n,1]]),stsz=box("stsz",words(0,0,n),words(...infos.map(v=>v.size)));
   const edit=p.elst?(()=>{const r=a.slice(p.edts.start,p.edts.end),d=view(r),wide=a[p.elst.data]===1,pos=p.elst.data+8+(wide?8:4)-p.edts.start;if(wide)d.setBigInt64(pos,0n);else d.setInt32(pos,0);return r;})():null;
   const audioTrack=a.slice(p.audio.trak.start,p.audio.trak.end),ad=view(audioTrack);
   function videoTrack(offset){
     const stbl=box("stbl",stsd,stts,stsc,stsz,table("stco",[[offset]]));
     const minf=box("minf",...children(a,p.minf).map(b=>b.type==="stbl"?stbl:raw(a,b)));
     const mdia=box("mdia",...children(a,p.mdia).map(b=>b.type==="minf"?minf:b.type==="mdhd"?patchDuration(a,p):raw(a,b)));
     return box("trak",...children(a,p.trak).filter(b=>["tkhd","edts","mdia"].includes(b.type)).map(b=>b.type==="mdia"?mdia:b.type==="edts"?edit:raw(a,b)));
   }
   const ftyp=box("ftyp",new TextEncoder().encode("qt  "),words(0),new TextEncoder().encode("qt  ")),mvhd=raw(a,p.mvhd),v0=videoTrack(0);
   const offset=ftyp.length+8+mvhd.length+v0.length+audioTrack.length+8, audioOffset=offset+videoBytes;
   let ap=audioOffset;
   for(let i=0;i<p.audio.ranges.length;i++){
     const r=p.audio.ranges[i],pos=p.audio.offsets.data+8+i*p.audio.offWidth-p.audio.trak.start;
     if(p.audio.offWidth===8)ad.setBigUint64(pos,BigInt(ap));else ad.setUint32(pos,ap);ap+=r.size;
   }
   const moov=box("moov",mvhd,videoTrack(offset),audioTrack),header=concat([ftyp,moov,words(8+videoBytes+audioBytes,0x6d646174)]);
   if(header.length!==offset||ap>MAX_OUTPUT)throw Error("Offsets MOV incohérents.");
   return {header,offset,audioOffset,videoBytes,audioBytes,size:ap};
 }
 async function muxPNG(p,frames){
   // Inspect PNG IHDR of every part; the pixel round-trip is audited by render() before assembly.
   const infos=[];for(const f of frames){if(!(f.blob instanceof Blob))throw Error("Image PNG absente.");const b=new Uint8Array(await f.blob.slice(0,33).arrayBuffer()),info=pngInfo(b);if(info.depth!==8||![2,6].includes(info.color))throw Error("PNG doit être RGB/RGBA 8 bits.");infos.push({...info,size:f.blob.size,timestamp:f.timestamp});}
   const m=layout(p,infos),audioParts=p.audio.ranges.map(r=>p.a.subarray(r.offset,r.offset+r.size));
   const out=new Blob([m.header,...frames.map(f=>f.blob),...audioParts],{type:"video/quicktime"});
   if(out.size!==m.size||!eq(new Uint8Array(await out.slice(0,m.offset).arrayBuffer()),m.header))throw Error("Audit intégrité en-tête MOV échoué.");
   // Verify the written video tables independently using final Blob header.
   const h=new Uint8Array(await out.slice(0,m.offset-8).arrayBuffer()),ht=A.boxes(h),moov=one(ht,"moov"),tracks=children(h,moov).filter(b=>b.type==="trak");
   const vid=tracks.find(t=>ascii(h,one(children(h,one(children(h,t),"mdia")),"hdlr").data+8)==="vide");
   const aud=tracks.find(t=>t!==vid),st=children(h,one(children(h,one(children(h,one(children(h,vid),"mdia")),"minf")),"stbl")),d=view(h),sd=one(st,"stsd"),sz=one(st,"stsz"),tt=one(st,"stts"),co=one(st,"stco"),sc=one(st,"stsc");
   let time=0,idx=0;
   if(ascii(h,sd.data+12)!=="png "||d.getUint16(sd.data+8+8+24)!==p.width||d.getUint16(sd.data+8+8+26)!==p.height||d.getUint32(sz.data+8)!==infos.length||d.getUint32(co.data+8)!==m.offset||d.getUint32(sc.data+8)!==1||d.getUint32(sc.data+12)!==infos.length)throw Error("Audit tables vidéo MOV échoué.");
   for(let j=0;j<d.getUint32(tt.data+4);j++){const count=d.getUint32(tt.data+8+j*8),dt=d.getUint32(tt.data+12+j*8);for(let i=0;i<count;i++){const s=p.presentation[idx];if(!s||s.pts!==time||s.duration!==dt||d.getUint32(sz.data+12+idx*4)!==infos[idx].size)throw Error("Horodatage PNG modifié.");time+=dt;idx++;}}
   if(idx!==infos.length||time!==p.end)throw Error("Durée PNG différente.");
   // Only audio offsets may differ. Compare actual serialized AAC track metadata and each audio chunk.
   const audRaw=h.slice(aud.start,aud.end),sourceRaw=p.a.slice(p.audio.trak.start,p.audio.trak.end),relative=p.audio.offsets.data+8-p.audio.trak.start,ar=view(audRaw);let apos=m.audioOffset;
   for(let i=0;i<p.audio.ranges.length;i++){const r=p.audio.ranges[i],pos=relative+i*p.audio.offWidth,off=p.audio.offWidth===8?Number(ar.getBigUint64(pos)):ar.getUint32(pos);if(off!==apos)throw Error("Offset AAC modifié.");apos+=r.size;}
   audRaw.fill(0,relative,relative+p.audio.ranges.length*p.audio.offWidth);sourceRaw.fill(0,relative,relative+p.audio.ranges.length*p.audio.offWidth);
   if(!eq(audRaw,sourceRaw))throw Error("Métadonnées AAC altérées.");
   const exactAudio=new Uint8Array(await out.slice(m.audioOffset).arrayBuffer());let offset=0;
   for(const v of audioParts){if(!eq(v,exactAudio.subarray(offset,offset+v.length)))throw Error("Paquet AAC altéré.");offset+=v.length;}
   if(offset!==exactAudio.length)throw Error("Taille AAC incohérente.");
   return {blob:out,width:p.width,height:p.height,frames:infos.length,audioPackets:p.audio.metadata.packets,audioExact:true,seconds:p.seconds,format:"MOV PNG/AAC sans perte"};
 }
 function canvas(w,h){const c=typeof OffscreenCanvas==="function"?new OffscreenCanvas(w,h):document.createElement("canvas");c.width=w;c.height=h;return c;}
 async function encodePNG(ctx,c,rgba,w,h,checkCtx){
   ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba),w,h),0,0);
   const blob=c.convertToBlob?await c.convertToBlob({type:"image/png"}):await new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error("PNG indisponible.")),"image/png"));
   const bitmap=await createImageBitmap(blob,{colorSpaceConversion:"none",premultiplyAlpha:"none"});
   try{checkCtx.clearRect(0,0,w,h);checkCtx.drawImage(bitmap,0,0);const back=checkCtx.getImageData(0,0,w,h).data;if(!eq(rgba,back))throw Error("Le PNG décodé ne correspond pas aux pixels RGBA attendus.");}finally{bitmap.close();}
   return blob;
 }
 async function render(input,plan,{interpolate=false,onProgress=()=>{},cancelled=()=>false,maxOutput=MAX_OUTPUT}={}){
   const p=M.parse(input),{map,anchors,added}=expandPlan(p,plan,interpolate);
   if(!map.size)throw Error("Ajoutez au moins une retouche validée.");
   if(typeof root.VideoDecoder!=="function"||typeof root.EncodedVideoChunk!=="function"||typeof root.createImageBitmap!=="function")throw Error("Décodage WebCodecs ou PNG indisponible sur cet appareil.");
   const dc={codec:p.codec,codedWidth:p.width,codedHeight:p.height,description:p.description};
   if(!(await root.VideoDecoder.isConfigSupported(dc)).supported)throw Error("Décodeur AVC indisponible.");
   const c=canvas(p.width,p.height),ctx=c.getContext("2d",{willReadFrequently:true}),cc=canvas(p.width,p.height),checkCtx=cc.getContext("2d",{willReadFrequently:true});
   const pending=new Map(),frames=[],engine=new C.Compute();let error=null,index=0,total=0,edited=0,automatic=0,skipped=0,changedInside=0,outsideChecked=0,preview=null;
   const check=()=>{if(cancelled())throw Error("Rendu interrompu.");if(error)throw error;};
   const dec=new root.VideoDecoder({output:f=>{if(error||pending.has(f.timestamp)||pending.size>=40){f.close();if(!error)error=Error("Tampon de décodage hors limites.");return;}pending.set(f.timestamp,f);},error:e=>error=e});
   try{
     dec.configure(dc);
     async function drain(){
       check();
       while(index<p.presentation.length&&pending.has(p.presentation[index].timestamp)){
         check();const s=p.presentation[index],f=pending.get(s.timestamp);pending.delete(s.timestamp);
         try{
           if(f.displayWidth!==p.width||f.displayHeight!==p.height)throw Error("Dimensions décodées inattendues.");
           ctx.drawImage(f,0,0);const src=ctx.getImageData(0,0,p.width,p.height).data;
           const e=map.get(index);let rgba=src,mask=null,changed=false;
           if(e){
             if(!R.compareSignature(e.signature,R.signature(src,p.width,p.height,e.region)).passed)skipped++;
             else{
               const r=await L.render(src,p.width,p.height,e.region,e.pose,{sourceOpen:e.sourceOpen,strength:e.strength,approved:true},engine);
               if(!r.audit.passed||r.audit.outsideChanged)throw Error("Audit hors masque échoué.");
               if(r.audit.insideChanged){rgba=r.output;mask=r.mask;edited++;if(e.interpolated)automatic++;changedInside+=r.audit.insideChanged;changed=true;}else skipped++;
             }
           }
           // PNG round-trip checks ALL RGBA bytes, then audit from the original against the actual decoded PNG.
           const blob=await encodePNG(ctx,c,rgba,p.width,p.height,checkCtx),back=checkCtx.getImageData(0,0,p.width,p.height).data;
           if(mask){const audit=L.audit(src,back,mask);if(!audit.passed||audit.outsideChanged)throw Error("Pixel hors masque modifié après PNG.");outsideChecked+=audit.outside;}
           else{if(!eq(src,back))throw Error("Image non retouchée modifiée.");outsideChecked+=p.width*p.height;}
           total+=blob.size;if(total+p.audio.metadata.rawBytes>Math.min(maxOutput,MAX_OUTPUT)-1000000)throw Error("Limite de taille atteinte : ce MOV PNG est trop volumineux. Réduisez la durée/résolution ou utilisez le MP4 avec pertes.");
           frames.push({blob,timestamp:s.timestamp});if(changed&&!preview)preview=blob;index++;
           if(index%4===0||index===p.presentation.length)onProgress({done:index,total:p.presentation.length,edited,skipped,bytes:total,automatic});
         }finally{f.close();}
       }
     }
     for(const s of p.samples){
       check();dec.decode(new root.EncodedVideoChunk({type:s.key?"key":"delta",timestamp:s.timestamp,duration:Math.round(s.duration*1e6/p.media.scale),data:p.a.subarray(s.offset,s.offset+s.size)}));
       if(dec.decodeQueueSize>8||pending.size>8){let i=0;do{await sleep(4);await drain();check();if(++i>3000)throw Error("Décodeur bloqué.");}while(dec.decodeQueueSize>8||pending.size>8);}else await drain();
     }
     let timer;await Promise.race([dec.flush(),new Promise((_,reject)=>timer=setTimeout(()=>reject(Error("Décodage : délai dépassé.")),30000))]).finally(()=>clearTimeout(timer));
     await drain();check();if(index!==p.presentation.length||pending.size)throw Error("Images manquantes.");
     if(!edited)throw Error("Aucune correction retenue ; conservez le fichier original.");
     const out=await muxPNG(p,frames);check();
     return {...out,preview,framesEdited:edited,framesSkipped:skipped,interpolated:automatic,interpolationProposed:added,anchors,changedInside,changedOutside:0,outsideChecked,verifiedFrames:index,warning:"Chaque image PNG décodée et chaque pixel hors masque ont été vérifiés. Audio AAC original exact. MOV volumineux ; prévisualisation vidéo native non garantie."};
   }finally{for(const f of pending.values())f.close();if(dec.state!=="closed")dec.close();engine.close();}
 }
 async function selfTest(input,onProgress=()=>{},cancelled=()=>false){
   const p=M.parse(input),src=await R.firstFrame(p),region={x:.24,y:.30,w:.52,h:.4},item={time:0,approved:true,width:p.width,height:p.height,region,signature:R.signature(src,p.width,p.height,region),pose:{open:.9,width:1.2,weight:1},sourceOpen:.2,strength:1};
   const end={...item,time:p.presentation[4].pts/p.media.scale,pose:{open:.6,width:1.1,weight:1}};
   return render(input,[item,end],{interpolate:true,onProgress,cancelled});
 }
 const api={version:"1.0.0",MAX_OUTPUT,MAX_GAP,expandPlan,pngInfo,layout,muxPNG,render,selfTest};
 if(req)module.exports=api;else root.MeydenLossless=Object.freeze(api);
})(globalThis);

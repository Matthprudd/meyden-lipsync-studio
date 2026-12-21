/* MEYDEN Pro Media V1. ISO-BMFF indexed, bounded random access.
   File/Blob remains on the user's device; no whole-file arrayBuffer.
   Inspection and sample reads, not yet a 4K sync/render pipeline. */
"use strict";
(function(root){
 const A=typeof module!=="undefined"&&module.exports?require("./audio-mp4.js"):root.MeydenAudioMP4;
 const MAX_FILE=20*1024**3,MAX_OUTPUT=256*1024**3,MAX_META=32*1024**2,MAX_SAMPLE=64*1024**2,MAX_SAMPLES=600000,MAX_TOP=4096,CHUNK=8*1024**2;
 const dv=a=>new DataView(a.buffer,a.byteOffset,a.byteLength),str=(a,o,n=4)=>String.fromCharCode(...a.subarray(o,o+n)),u=(d,p)=>d.getUint32(p),i=(d,p)=>d.getInt32(p),u64=(d,p)=>{const n=Number(d.getBigUint64(p));if(!Number.isSafeInteger(n))throw Error("Offset 64 bits hors limites.");return n;};
 const child=(a,b)=>A.boxes(a,b.data,b.end),find=(bs,t)=>bs.find(x=>x.type===t),need=(bs,t)=>{const b=find(bs,t);if(!b)throw Error("Table "+t+" absente.");return b;};
 const check=(cond,msg)=>{if(!cond)throw Error(msg);};
 async function read(file,offset,len){
   check(Number.isSafeInteger(offset)&&Number.isSafeInteger(len)&&offset>=0&&len>=0&&offset+len<=file.size&&len<=MAX_SAMPLE,"Plage de lecture invalide.");
   const a=new Uint8Array(await file.slice(offset,offset+len).arrayBuffer());check(a.length===len,"Lecture incomplète.");return a;
 }
 async function top(file,{maxFile=MAX_FILE}={}){
   check(file&&typeof file.slice==="function"&&Number.isSafeInteger(file.size)&&file.size>=8&&file.size<=maxFile&&maxFile<=MAX_OUTPUT,"Source vide ou supérieure à "+(maxFile/1024**3)+" Gio.");
   const boxes=[];let bytesRead=0;
   for(let pos=0;pos<file.size;){
     check(boxes.length<MAX_TOP&&file.size-pos>=8,"En-têtes ISO-BMFF invalides.");
     const a=await read(file,pos,Math.min(16,file.size-pos));bytesRead+=a.length;const d=dv(a),type=str(a,4),small=u(d,0);let len=small,head=8;
     if(small===1){check(a.length>=16,"Boîte étendue tronquée.");len=u64(d,8);head=16;}else if(small===0)len=file.size-pos;
     check(len>=head&&pos+len<=file.size,"Boîte "+type+" hors fichier.");
     boxes.push({type,start:pos,data:pos+head,end:pos+len,size:len,head});pos+=len;
   }
   return {boxes,bytesRead};
 }
 function boundedCount(d,b,w,limit=MAX_SAMPLES){
   check(b.data+8<=b.end,"Table tronquée : "+b.type);const n=u(d,b.data+4);check(n<=limit&&b.data+8+n*w<=b.end,"Table trop grande ou tronquée : "+b.type);return n;
 }
 function time(a,d,b){
   const ver=a[b.data],p=b.data+(ver===1?20:12);check((ver===0||ver===1)&&p+(ver===1?12:8)<=b.end,"Horloge invalide.");const scale=u(d,p),duration=ver===1?u64(d,p+4):u(d,p+4);check(scale>0,"Horloge vide.");return {scale,duration,seconds:duration/scale};
 }
 function expandRuns(d,b,n,signed=false){
   const out=new Float64Array(n);let k=0;
   const count=boundedCount(d,b,8);
   for(let j=0;j<count;j++){const pos=b.data+8+j*8,c=u(d,pos),v=signed?i(d,pos+4):u(d,pos+4);check(c>0&&k+c<=n,"Table "+b.type+" incohérente.");out.fill(v,k,k+c);k+=c;}
   check(k===n,"Table "+b.type+" incomplète.");return out;
 }
 function editInfo(a,d,trak,movieScale,mediaScale){
   const edts=find(child(a,trak),"edts"),elst=edts&&find(child(a,edts),"elst");if(!elst)return [];
   const v=a[elst.data],w=v===1?20:12;check(v===0||v===1,"Version elst inconnue.");
   const count=boundedCount(d,elst,w,100);const edits=[];
   for(let j=0;j<count;j++){const p=elst.data+8+j*w;edits.push({durationTicks:v===1?u64(d,p):u(d,p),mediaTime:v===1?Number(d.getBigInt64(p+8)):i(d,p+4),rate:d.getInt16(p+w-4)+d.getUint16(p+w-2)/65536,movieScale,mediaScale});}
   return edits;
 }
 function indexTrack(a,trak,mdats,movie){
   const d=dv(a),tc=child(a,trak),mdia=need(tc,"mdia"),md=child(a,mdia),hdlr=need(md,"hdlr"),media=time(a,d,need(md,"mdhd"));
   check(hdlr.data+12<=hdlr.end,"Handler tronqué.");const type=str(a,hdlr.data+8),stbl=need(child(a,need(md,"minf")),"stbl"),t=child(a,stbl),sd=need(t,"stsd");
   const entries=A.boxes(a,sd.data+8,sd.end);check(entries.length===u(d,sd.data+4)&&entries.length>0&&entries.length<=16,"Descriptions média invalides.");
   let width=null,height=null,codec=entries[0].type;
   if(type==="vide"){check(entries[0].data+78<=entries[0].end,"Description vidéo tronquée.");width=d.getUint16(entries[0].data+24);height=d.getUint16(entries[0].data+26);}
   const sz=need(t,"stsz");check(sz.data+12<=sz.end,"Table stsz tronquée.");const common=u(d,sz.data+4),n=u(d,sz.data+8);check(n>0&&n<=MAX_SAMPLES&&(common||sz.data+12+n*4<=sz.end),"Table tailles trop grande ou incomplète.");
   const sizes=new Uint32Array(n),offsets=new Float64Array(n),descriptionIndex=new Uint16Array(n),dts=new Float64Array(n);
   for(let j=0;j<n;j++){sizes[j]=common||u(d,sz.data+12+j*4);check(sizes[j]>0,"Échantillon vide.");}
   const stts=expandRuns(d,need(t,"stts"),n),ct=find(t,"ctts");if(ct)check(a[ct.data]===0||a[ct.data]===1,"Version ctts inconnue.");
   const ctts=ct?expandRuns(d,ct,n,a[ct.data]===1):new Float64Array(n);
   let clock=0;for(let j=0;j<n;j++){check(stts[j]>0,"Durée échantillon nulle.");dts[j]=clock;clock+=stts[j];}
   const co=find(t,"co64")||need(t,"stco"),offWide=co.type==="co64",offWidth=offWide?8:4,chunks=boundedCount(d,co,offWidth),sc=need(t,"stsc"),scn=boundedCount(d,sc,12),runs=[];
   for(let j=0;j<scn;j++){const p=sc.data+8+j*12,r={first:u(d,p),per:u(d,p+4),desc:u(d,p+8)};check(r.first>=1&&r.first<=chunks&&r.per>0&&r.desc>=1&&r.desc<=entries.length&&(!j||r.first>runs[j-1].first),"Mapping stsc invalide.");runs.push(r);}
   check(runs[0]?.first===1,"Mapping stsc incomplet.");
   let k=0,m=0,maxPacket=0,totalBytes=0;const chunkIndex=[];
   for(let c=1;c<=chunks;c++){
     while(m+1<runs.length&&runs[m+1].first<=c)m++;
     const rr=runs[m],p=co.data+8+(c-1)*offWidth;let off=offWide?u64(d,p):u(d,p);const start=off,firstSample=k;
     for(let j=0;j<rr.per;j++){
       check(k<n,"Échantillons surnuméraires.");const size=sizes[k];check(mdats.some(b=>off>=b.data&&off+size<=b.end),"Échantillon hors mdat.");
       offsets[k]=off;descriptionIndex[k]=rr.desc;maxPacket=Math.max(maxPacket,size);totalBytes+=size;off+=size;k++;
     }
     chunkIndex.push({offset:start,size:off-start,firstSample,count:rr.per,descriptionIndex:rr.desc});
   }
   check(k===n,"Échantillons manquants.");
   const sync=find(t,"stss"),keys=sync?new Set():null;
   if(sync)for(let j=0;j<boundedCount(d,sync,4);j++){const key=u(d,sync.data+8+j*4);check(key>=1&&key<=n,"Image clé hors index.");keys.add(key-1);}
   const edits=editInfo(a,d,trak,movie.scale,media.scale);
   const presentationSeconds=edits.length?edits.reduce((s,e)=>s+e.durationTicks/e.movieScale,0):media.seconds;
   const details={type,codec,codecs:entries.map(e=>e.type),width,height,scale:media.scale,seconds:media.seconds,presentationSeconds,samples:n,framesPerSecond:type==="vide"?n/(clock/media.scale):null,offset64:offWide,maxPacket,totalBytes,edits};
   function sample(index){check(Number.isInteger(index)&&index>=0&&index<n,"Index échantillon invalide.");return {index,offset:offsets[index],size:sizes[index],dts:dts[index],pts:dts[index]+ctts[index],duration:stts[index],timestamp:Math.round((dts[index]+ctts[index])*1e6/media.scale),key:!keys||keys.has(index),descriptionIndex:descriptionIndex[index]};}
   return {...details,sample,chunks:chunkIndex,meta:{trak,mdia,stbl,stsd:sd,entries}};
 }
 async function inspect(file,options={}){
   const t=await top(file,options),moov=t.boxes.filter(b=>b.type==="moov"),mdats=t.boxes.filter(b=>b.type==="mdat");
   check(moov.length===1&&mdats.length,"MOV/MP4 conventionnel requis : moov et mdat.");
   check(!t.boxes.some(b=>b.type==="moof"),"MP4 fragmenté non pris en charge par cet index.");
   check(moov[0].size<=MAX_META,"Métadonnées supérieures à 32 Mio.");
   const a=await read(file,moov[0].start,moov[0].size),mb=A.boxes(a)[0],d=dv(a),mc=child(a,mb);
   const movie=time(a,d,need(mc,"mvhd")),trackBoxes=mc.filter(b=>b.type==="trak");check(trackBoxes.length>0&&trackBoxes.length<=8,"Nombre de pistes non pris en charge.");
   const tracks=trackBoxes.map(b=>indexTrack(a,b,mdats,movie));check(tracks.some(t=>t.type==="vide"),"Aucune piste vidéo.");
   return {size:file.size,seconds:movie.seconds,metadataBytes:a.length+t.bytesRead,tracks,boxCount:t.boxes.length,container:{a,moov:mb,movie,mvhd:need(mc,"mvhd")},
     async readSample(track,index){check(Number.isInteger(track)&&track>=0&&track<tracks.length,"Piste invalide.");const s=tracks[track].sample(index);return read(file,s.offset,s.size);}
   };
 }
 // Bounded copy: the caller supplies a WritableStream-like disk writer; no result Blob concatenation.
 async function streamCopy(file,writer,{onProgress=()=>{},cancelled=()=>false,chunkSize=CHUNK}={}){
   check(file&&Number.isSafeInteger(file.size)&&file.size>=0&&file.size<=MAX_FILE&&typeof writer?.write==="function","Source ou destination invalide.");
   check(Number.isInteger(chunkSize)&&chunkSize>0&&chunkSize<=CHUNK,"Bloc de copie invalide.");
   let done=0;
   try{while(done<file.size){if(cancelled())throw Error("Copie interrompue.");const len=Math.min(chunkSize,file.size-done),a=await read(file,done,len);await writer.write(a);done+=len;onProgress({done,total:file.size});}if(cancelled())throw Error("Copie interrompue.");await writer.close();return {bytes:done};}
   catch(e){try{await writer.abort?.();}catch{}throw e;}
 }
 const api={version:"1.0.0",MAX_FILE,MAX_OUTPUT,MAX_META,MAX_SAMPLE,CHUNK,top,inspect,streamCopy,read};
 if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.MeydenProMedia=Object.freeze(api);
})(globalThis);

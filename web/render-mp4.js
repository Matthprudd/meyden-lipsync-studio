/* MEYDEN Render V1 — ISO-BMFF demux + conventional AVC/AAC MP4 remux.
   Restricted to one unrotated AVC1 video and one AAC audio track; no fragmented MP4. */
"use strict";
(function(root){
 const M=typeof module!=="undefined"&&module.exports?require("./audio-mp4.js"):root.MeydenAudioMP4;
 const MAX_BYTES=128*1024*1024,MAX_FRAMES=5400;
 const ascii=(a,o,n=4)=>String.fromCharCode(...a.subarray(o,o+n));
 const first=(xs,t)=>xs.find(x=>x.type===t),required=(xs,t)=>{const b=first(xs,t);if(!b)throw new Error("Boîte "+t+" absente.");return b;};
 const children=(a,b)=>M.boxes(a,b.data,b.end),raw=(a,b)=>a.subarray(b.start,b.end);
 const data=a=>new DataView(a.buffer,a.byteOffset,a.byteLength);
 const U=(d,p)=>d.getUint32(p,false),I=(d,p)=>d.getInt32(p,false),U64=(d,p)=>{const v=Number(d.getBigUint64(p,false));if(!Number.isSafeInteger(v))throw new Error("Offset trop grand.");return v;};
 function concat(parts){const total=parts.reduce((n,p)=>n+p.length,0);if(total>MAX_BYTES*2)throw new Error("Sortie trop volumineuse.");const a=new Uint8Array(total);let p=0;for(const x of parts){a.set(x,p);p+=x.length;}return a;}
 function box(type,...parts){const p=concat(parts),a=new Uint8Array(8+p.length);data(a).setUint32(0,a.length);for(let i=0;i<4;i++)a[4+i]=type.charCodeAt(i);a.set(p,8);return a;}
 const words=(...xs)=>{const a=new Uint8Array(xs.length*4),d=data(a);xs.forEach((x,i)=>d.setUint32(i*4,x,false));return a;};
 const table=(type,rows)=>box(type,words(0,rows.length),...rows.map(r=>words(...r)));
 function count(d,b,width,max=MAX_FRAMES){if(b.data+8>b.end)throw new Error("Table "+b.type+" tronquée.");const n=U(d,b.data+4);if(n>max||b.data+8+n*width>b.end)throw new Error("Table "+b.type+" invalide.");return n;}
 function clock(a,d,b,type){
   const v=a[b.data],p=b.data+(v===1?20:12);
   if((v!==0&&v!==1)||p+(v===1?12:8)>b.end)throw new Error("Horloge "+type+" invalide.");
   const scale=U(d,p),duration=v===1?U64(d,p+4):U(d,p+4);
   if(!scale||!duration)throw new Error("Horloge "+type+" vide.");
   return {v,p,scale,duration};
 }
 function runs(d,b,n,signed=false){
   const values=[];for(let i=0,N=count(d,b,8);i<N;i++){const p=b.data+8+i*8,len=U(d,p),value=signed?I(d,p+4):U(d,p+4);if(!len||values.length+len>n)throw new Error("Table "+b.type+" incohérente.");for(let j=0;j<len;j++)values.push(value);}
   if(values.length!==n)throw new Error("Table "+b.type+" incomplète.");return values;
 }
 function parse(input){
   const a=input instanceof Uint8Array?new Uint8Array(input.buffer,input.byteOffset,input.byteLength):new Uint8Array(input);
   if(!a.length||a.length>MAX_BYTES)throw new RangeError("MP4 vide ou supérieur à 128 Mo.");
   const d=data(a),top=M.boxes(a);if(first(top,"moof"))throw new Error("MP4 fragmenté non pris en charge.");
   const ftyp=required(top,"ftyp"),moov=required(top,"moov"),mdats=top.filter(b=>b.type==="mdat"),mc=children(a,moov),mvhd=required(mc,"mvhd"),movie=clock(a,d,mvhd,"mvhd");
   const tracks=mc.filter(b=>b.type==="trak"),videoTracks=[];
   for(const b of tracks){const mdia=required(children(a,b),"mdia"),hdlr=required(children(a,mdia),"hdlr");if(ascii(a,hdlr.data+8)==="vide")videoTracks.push(b);}
   if(tracks.length!==2||videoTracks.length!==1)throw new Error("Le pilote accepte exactement une piste vidéo AVC et une piste audio AAC, sans autre piste.");
   const audio=M.trackInfo(a);if(audio.metadata.tracks!==1)throw new Error("Une seule piste AAC est requise.");
   const trak=videoTracks[0],tc=children(a,trak),tkhd=required(tc,"tkhd"),mdia=required(tc,"mdia"),md=children(a,mdia),mdhd=required(md,"mdhd"),media=clock(a,d,mdhd,"mdhd"),minf=required(md,"minf"),stbl=required(children(a,minf),"stbl"),t=children(a,stbl);
   const tkver=a[tkhd.data],matrix=tkhd.data+(tkver===1?52:40);
   if((tkver!==0&&tkver!==1)||matrix+44>tkhd.end)throw new Error("En-tête vidéo invalide.");
   const ident=[65536,0,0,0,65536,0,0,0,1073741824];if(!ident.every((v,i)=>I(d,matrix+i*4)===v))throw new Error("Rotation ou transformation vidéo non prise en charge.");
   const stsd=required(t,"stsd");if(stsd.data+8>stsd.end||U(d,stsd.data+4)!==1)throw new Error("Description vidéo multiple.");
   const entry=required(M.boxes(a,stsd.data+8,stsd.end),"avc1");
   if(entry.data+78>entry.end)throw new Error("Description AVC tronquée.");
   const width=d.getUint16(entry.data+24),height=d.getUint16(entry.data+26);
   if(width<16||height<16||width%2||height%2||width*height>2073600||U(d,matrix+36)!==width*65536||U(d,matrix+40)!==height*65536)throw new Error("Dimensions non prises en charge (maximum 2 073 600 pixels, dimensions paires, sans recadrage).");
   const ec=M.boxes(a,entry.data+78,entry.end),avcc=required(ec,"avcC"),pasp=first(ec,"pasp");
   if(first(ec,"clap")||pasp&&(pasp.data+8>pasp.end||U(d,pasp.data)!==U(d,pasp.data+4)))throw new Error("Recadrage ou pixels non carrés non pris en charge.");
   const description=a.slice(avcc.data,avcc.end);if(description.length<7||description[0]!==1)throw new Error("Configuration AVC invalide.");
   const codec="avc1."+Array.from(description.subarray(1,4),x=>x.toString(16).padStart(2,"0")).join("").toUpperCase();
   const stsz=required(t,"stsz");if(stsz.data+12>stsz.end)throw new Error("Tailles vidéo invalides.");
   const common=U(d,stsz.data+4),n=U(d,stsz.data+8);
   if(!n||n>MAX_FRAMES||!common&&stsz.data+12+n*4>stsz.end)throw new Error("Le pilote est limité à 5 400 images.");
   const duration=runs(d,required(t,"stts"),n),ctts=first(t,"ctts");
   if(ctts&&![0,1].includes(a[ctts.data]))throw new Error("Version ctts inconnue.");
   const cto=ctts?runs(d,ctts,n,a[ctts.data]===1):Array(n).fill(0);
   const stss=first(t,"stss"),sync=stss?new Set(Array.from({length:count(d,stss,4)},(_,i)=>U(d,stss.data+8+4*i))):null;
   if(sync&&(!sync.has(1)||[...sync].some(x=>x<1||x>n)))throw new Error("Table d’images clés invalide.");
   const edts=first(tc,"edts"),elst=edts&&required(children(a,edts),"elst");
   let editStart=0,editDuration=Math.round(media.duration*movie.scale/media.scale);
   if(elst){const v=a[elst.data],wide=v===1;if(v!==0&&v!==1||count(d,elst,wide?20:12,1)!==1)throw new Error("Montage vidéo complexe non pris en charge.");
     const p=elst.data+8;editDuration=wide?U64(d,p):U(d,p);editStart=wide?Number(d.getBigInt64(p+8,false)):I(d,p+4);
     if(editStart<0||!Number.isSafeInteger(editStart)||d.getInt16(p+(wide?16:8))!==1||d.getInt16(p+(wide?18:10))!==0)throw new Error("Liste d’édition vidéo non prise en charge.");}
   if(!editDuration||editDuration/movie.scale>180)throw new Error("Durée limitée à trois minutes.");
   const stsc=required(t,"stsc"),offsets=first(t,"stco")||required(t,"co64"),offWidth=offsets.type==="co64"?8:4,chunks=count(d,offsets,offWidth);
   const mapping=Array.from({length:count(d,stsc,12)},(_,i)=>{let p=stsc.data+8+i*12;return {chunk:U(d,p),per:U(d,p+4),desc:U(d,p+8)};});
   if(!mapping.length||mapping[0].chunk!==1||mapping.some((m,i)=>!m.per||m.desc!==1||m.chunk>chunks||i&&m.chunk<=mapping[i-1].chunk))throw new Error("Table stsc invalide.");
   const samples=[];let si=0,mi=0,dts=0;
   for(let c=1;c<=chunks;c++){
     while(mi+1<mapping.length&&mapping[mi+1].chunk<=c)mi++;
     const p=offsets.data+8+(c-1)*offWidth;let off=offWidth===8?U64(d,p):U(d,p);
     for(let j=0;j<mapping[mi].per;j++){
       if(si>=n)throw new Error("Trop d’échantillons vidéo.");
       const size=common||U(d,stsz.data+12+4*si),pts=dts+cto[si]-editStart;
       if(!duration[si]||!size||!mdats.some(m=>off>=m.data&&off+size<=m.end))throw new Error("Échantillon vidéo invalide.");
       samples.push({offset:off,size,pts,dts,duration:duration[si],key:!sync||sync.has(si+1),timestamp:Math.round(pts*1e6/media.scale)});
       off+=size;dts+=duration[si++];
     }
   }
   if(si!==n)throw new Error("Table vidéo incomplète.");
   const presentation=[...samples].sort((a,b)=>a.pts-b.pts);
   if(presentation[0].pts!==0||presentation.some((s,i)=>s.pts<0||i&&s.pts!==presentation[i-1].pts+presentation[i-1].duration))
      throw new Error("Chronologie vidéo avec trous, chevauchements ou pré-roll non prise en charge.");
   const end=presentation.at(-1).pts+presentation.at(-1).duration;
   if(Math.abs(end/media.scale-editDuration/movie.scale)>.05)throw new Error("Durée d’édition différente de la piste vidéo.");
   if(Math.abs(audio.metadata.presentationSeconds-editDuration/movie.scale)>.2)throw new Error("Durées audio/vidéo incompatibles avec ce pilote.");
   return {a,ftyp,moov,mvhd,movie,trak,tkhd,mdia,mdhd,media,minf,stbl,stsd,entry,elst,edts,editDuration,editStart,width,height,codec,description,samples,presentation,audio,end,seconds:editDuration/movie.scale,fps:n/(end/media.scale)};
 }
 function patchDuration(a,b,clockInfo,n){const r=a.slice(b.start,b.end),d=data(r),p=clockInfo.p+4-b.start;if(clockInfo.v===1)d.setBigUint64(p,BigInt(n));else d.setUint32(p,n);return r;}
 function compress(values){const out=[];for(const v of values){const last=out.at(-1);if(last&&last[1]===v)last[0]++;else out.push([1,v]);}return out;}
 function equalBytes(a,b){return a.length===b.length&&a.every((v,i)=>v===b[i]);}
 function audioEqual(source,output){
   const a=M.trackInfo(source),b=M.trackInfo(output);
   if(a.metadata.packets!==b.metadata.packets||a.metadata.rawBytes!==b.metadata.rawBytes||a.ranges.length!==b.ranges.length||JSON.stringify(a.metadata.editList)!==JSON.stringify(b.metadata.editList))return false;
   // Audio track metadata must also be identical, other than media chunk offsets.
   const normalize=(src,t)=>{const r=new Uint8Array(src.subarray(t.trak.start,t.trak.end)),start=t.offsets.data+8-t.trak.start;r.fill(0,start,start+t.ranges.length*t.offWidth);return r;};
   if(!equalBytes(normalize(source,a),normalize(output,b)))return false;
   for(let i=0;i<a.ranges.length;i++){const x=a.ranges[i],y=b.ranges[i];if(x.size!==y.size||!equalBytes(source.subarray(x.offset,x.offset+x.size),output.subarray(y.offset,y.offset+y.size)))return false;}
   return true;
 }
 // Encoded samples must arrive in strictly increasing presentation order (no B-frame reordering).
 function mux(parsed,encoded,description){
   const p=parsed,a=p.a,d=data(a),n=p.presentation.length;
   if(!Array.isArray(encoded)||encoded.length!==n||!(description instanceof Uint8Array)||description.length<7||description[0]!==1||!encoded[0]?.key)throw new Error("Sortie AVC incomplète.");
   let videoBytes=0;for(let i=0;i<n;i++){const s=encoded[i];if(!(s.bytes instanceof Uint8Array)||!s.bytes.length||s.timestamp!==p.presentation[i].timestamp)throw new Error("Ordre ou horodatage AVC modifié.");videoBytes+=s.bytes.length;}
   if(videoBytes+p.audio.metadata.rawBytes>MAX_BYTES)throw new Error("Export supérieur à 128 Mo.");
   const header=a.slice(p.entry.data,p.entry.data+78);
   // Reset compressor name to MEYDEN AVC; no stale color/crop boxes from input.
   header.fill(0,42,74);const name=new TextEncoder().encode("MEYDEN AVC");header[42]=name.length;header.set(name,43);
   const sampleEntry=box("avc1",header,box("avcC",description)),stsd=box("stsd",words(0,1),sampleEntry);
   const stts=table("stts",compress(p.presentation.map(s=>s.duration))),stss=table("stss",encoded.map((s,i)=>s.key?[i+1]:null).filter(Boolean)),stsc=table("stsc",[[1,n,1]]),stsz=box("stsz",words(0,0,n),words(...encoded.map(s=>s.bytes.length)));
   const edit=p.elst?(()=>{const r=a.slice(p.edts.start,p.edts.end),dv=data(r),v=a[p.elst.data],pos=p.elst.data+8+(v===1?8:4)-p.edts.start;if(v===1)dv.setBigInt64(pos,0n);else dv.setInt32(pos,0);return r;})():null;
   const audioTrack=a.slice(p.audio.trak.start,p.audio.trak.end);
   function videoTrack(offset){
     const stbl=box("stbl",stsd,stts,stss,stsc,stsz,table("stco",[[offset]]));
     const minf=box("minf",...children(a,p.minf).map(b=>b.type==="stbl"?stbl:raw(a,b)));
     const mdia=box("mdia",...children(a,p.mdia).map(b=>b.type==="minf"?minf:b.type==="mdhd"?patchDuration(a,p.mdhd,p.media,p.end):raw(a,b)));
     return box("trak",...children(a,p.trak).filter(b=>["tkhd","edts","mdia"].includes(b.type)).map(b=>b.type==="mdia"?mdia:b.type==="edts"?edit:raw(a,b)));
   }
   const ftyp=raw(a,p.ftyp),mvhd=raw(a,p.mvhd),v0=videoTrack(0),offset=ftyp.length+8+mvhd.length+v0.length+audioTrack.length+8;
   let ap=offset+videoBytes;const ad=data(audioTrack);
   for(let i=0;i<p.audio.ranges.length;i++){const r=p.audio.ranges[i],pos=p.audio.offsets.data+8+i*p.audio.offWidth-p.audio.trak.start;if(p.audio.offWidth===8)ad.setBigUint64(pos,BigInt(ap));else ad.setUint32(pos,ap);ap+=r.size;}
   const moov=box("moov",mvhd,videoTrack(offset),audioTrack),mdatHeader=words(8+videoBytes+p.audio.metadata.rawBytes,0x6d646174);
   const output=concat([ftyp,moov,mdatHeader,...encoded.map(s=>s.bytes),...p.audio.ranges.map(r=>a.subarray(r.offset,r.offset+r.size))]);
   const out=parse(output);
   if(out.presentation.length!==n||out.width!==p.width||out.height!==p.height||out.presentation.some((s,i)=>s.pts!==p.presentation[i].pts||s.duration!==p.presentation[i].duration)||!audioEqual(a,output))throw new Error("Audit MP4 échoué : audio, dimensions ou chronologie modifiés.");
   return {bytes:output,frames:n,audioPackets:p.audio.metadata.packets,audioBytes:p.audio.metadata.rawBytes,seconds:p.seconds,width:p.width,height:p.height,audioExact:true};
 }
 const api={version:"1.0.0",MAX_BYTES,MAX_FRAMES,parse,mux,audioEqual};
 if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.MeydenRenderMP4=Object.freeze(api);
})(globalThis);

/* MEYDEN Audio — original ISO-BMFF reader and AAC stream-copy extractor.
   Conventional, unfragmented MP4/MOV only. No codec re-encoding. */
"use strict";
(function(root){
 const ascii=(a,o,n=4)=>String.fromCharCode(...a.subarray(o,o+n));
 const u32=(d,o)=>d.getUint32(o,false);
 function u64(d,o){const n=Number(d.getBigUint64(o,false));if(!Number.isSafeInteger(n))throw new Error("Position MP4 trop grande.");return n;}
 function boxes(a,start=0,end=a.length){
   const d=new DataView(a.buffer,a.byteOffset,a.byteLength),out=[];
   for(let p=start;p<end;){
     if(end-p<8)throw new Error("En-tête MP4 incomplet.");
     let size=u32(d,p),head=8;const type=ascii(a,p+4);
     if(size===1){if(end-p<16)throw new Error("En-tête étendu incomplet.");size=u64(d,p+8);head=16;}
     else if(size===0)size=end-p;
     if(size<head||p+size>end||!Number.isSafeInteger(p+size))throw new Error("Taille de boîte MP4 invalide : "+type);
     out.push({type,start:p,end:p+size,data:p+head,size,head});p+=size;
     if(out.length>200000)throw new Error("Trop de boîtes MP4.");
   }return out;
 }
 const first=(arr,type)=>arr.find(b=>b.type===type);
 function required(arr,type){const b=first(arr,type);if(!b)throw new Error("Boîte "+type+" absente.");return b;}
 const children=(a,b)=>boxes(a,b.data,b.end);
 const read=(a,b)=>a.subarray(b.start,b.end);
 function makeBox(type,payload){
   const b=new Uint8Array(payload.length+8);new DataView(b.buffer).setUint32(0,b.length,false);
   for(let i=0;i<4;i++)b[4+i]=type.charCodeAt(i);b.set(payload,8);return b;
 }
 function concat(...parts){const a=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let i=0;for(const p of parts){a.set(p,i);i+=p.length;}return a;}
 function checkedCount(d,b,offset,width,max=2000000){
   if(b.data+offset+4>b.end)throw new Error("Table MP4 tronquée.");
   const n=u32(d,b.data+offset);if(n>max||b.data+offset+4+n*width>b.end)throw new Error("Table MP4 trop grande ou tronquée.");return n;
 }
 function aacConfig(a,entry){
   const d=new DataView(a.buffer,a.byteOffset,a.byteLength),version=d.getUint16(entry.data+8,false);
   if(version>1)throw new Error("Description audio QuickTime non prise en charge.");
   const ec=boxes(a,entry.data+28+(version===1?16:0),entry.end);
   let esds=first(ec,"esds");const wave=first(ec,"wave");if(!esds&&wave)esds=first(children(a,wave),"esds");
   if(!esds)throw new Error("Configuration AAC esds absente.");
   function descriptors(start,end){const out=[];for(let p=start;p<end;){const tag=a[p++];let len=0,n=0,b;do{if(p>=end||n++>=4)throw new Error("Descripteur AAC invalide.");b=a[p++];len=len*128+(b&127);}while(b&128);if(p+len>end)throw new Error("Descripteur AAC tronqué.");out.push({tag,data:p,end:p+len});p+=len;}return out;}
   const es=descriptors(esds.data+4,esds.end).find(x=>x.tag===3);if(!es||es.data+3>es.end)throw new Error("Descripteur ES absent.");
   let p=es.data+3;const flags=a[es.data+2];if(flags&0x80)p+=2;if(flags&0x40){if(p>=es.end)throw new Error("URL du descripteur ES invalide.");p+=1+a[p];}if(flags&0x20)p+=2;
   if(p>es.end)throw new Error("Descripteur ES invalide.");
   const dec=descriptors(p,es.end).find(x=>x.tag===4);if(!dec||dec.data+13>dec.end)throw new Error("Configuration du décodeur AAC absente.");
   const object=a[dec.data],asc=descriptors(dec.data+13,dec.end).find(x=>x.tag===5);
   if(![0x40,0x66,0x67,0x68].includes(object)||!asc||asc.end-asc.data<2)throw new Error("Ce flux mp4a n'est pas un AAC reconnu.");
   const type=a[asc.data]>>3;
   if(![1,2,3,4,5,17,23,29].includes(type))throw new Error("Profil AAC non pris en charge.");
   return type;
 }
 function trackInfo(a){
   const d=new DataView(a.buffer,a.byteOffset,a.byteLength),top=boxes(a);
   if(first(top,"moof"))throw new Error("MP4 fragmenté : extraction par paquet non prise en charge.");
   const ftyp=required(top,"ftyp"),moov=required(top,"moov"),mdats=top.filter(b=>b.type==="mdat");
   if(!mdats.length)throw new Error("Données média absentes.");
   const mc=children(a,moov),mvhd=required(mc,"mvhd");
   const audio=[];
   for(const trak of mc.filter(b=>b.type==="trak")){
     const tc=children(a,trak),mdia=first(tc,"mdia");if(!mdia)continue;
     const md=children(a,mdia),hdlr=first(md,"hdlr");if(!hdlr||hdlr.data+12>hdlr.end||ascii(a,hdlr.data+8)!=="soun")continue;
     audio.push({trak,tc,md});
   }
   if(!audio.length)throw new Error("Aucune piste audio dans le fichier MP4.");
   const {trak,tc,md}=audio[0],mdhd=required(md,"mdhd"),minf=required(md,"minf"),stbl=required(children(a,minf),"stbl"),t=children(a,stbl);
   const stsd=required(t,"stsd"),stsz=required(t,"stsz"),stsc=required(t,"stsc"),offsets=first(t,"stco")||required(t,"co64");
   if(stsd.data+8>stsd.end||u32(d,stsd.data+4)!==1)throw new Error("Description audio multiple ou invalide.");
   const entries=boxes(a,stsd.data+8,stsd.end),entry=entries[0];
   if(!entry||entry.type!=="mp4a")throw new Error("Extraction directe réservée à l’AAC non chiffré (mp4a).");
   if(entry.data+28>entry.end)throw new Error("Description AAC trop courte.");
   const channels=d.getUint16(entry.data+16,false),sampleRate=u32(d,entry.data+24)>>>16,aacObjectType=aacConfig(a,entry);
   const version=a[mdhd.data];
   if(version!==0&&version!==1)throw new Error("Version mdhd inconnue.");
   const tsOff=mdhd.data+(version===1?20:12),duOff=tsOff+4;
   if(duOff+(version===1?8:4)>mdhd.end)throw new Error("Horloge audio invalide.");
   const timescale=u32(d,tsOff),mediaDuration=version===1?u64(d,duOff):u32(d,duOff);
   if(!timescale)throw new Error("Fréquence horloge AAC nulle.");
   const mvVersion=a[mvhd.data],mvScaleOffset=mvhd.data+(mvVersion===1?20:12);
   if(mvScaleOffset+4>mvhd.end)throw new Error("Horloge vidéo invalide.");
   const movieScale=u32(d,mvScaleOffset);
   let presentationSeconds=mediaDuration/timescale,editList=[];
   const edts=first(tc,"edts"),elst=edts&&first(children(a,edts),"elst");
   if(elst){
     const ev=a[elst.data],width=ev===1?20:12,n=checkedCount(d,elst,4,width,1000);let p=elst.data+8;
     for(let i=0;i<n;i++,p+=width){
       const duration=ev===1?u64(d,p):u32(d,p),mediaTime=ev===1?Number(d.getBigInt64(p+8,false)):d.getInt32(p+4,false);
       const rate=d.getInt16(p+width-4,false)+d.getUint16(p+width-2,false)/65536;
       editList.push({durationSeconds:movieScale?duration/movieScale:null,mediaTimeSeconds:mediaTime===-1?null:mediaTime/timescale,rate});
     }
     if(movieScale) presentationSeconds=editList.reduce((n,x)=>n+x.durationSeconds,0);
   }
   const offWidth=offsets.type==="co64"?8:4,chunks=checkedCount(d,offsets,4,offWidth);
   const numStsc=checkedCount(d,stsc,4,12);if(!chunks||!numStsc)throw new Error("Table de paquets AAC vide.");
   if(stsz.data+12>stsz.end)throw new Error("Table de tailles AAC tronquée.");
   const common=u32(d,stsz.data+4),samples=u32(d,stsz.data+8);
   if(!samples||samples>2000000||!common&&stsz.data+12+samples*4>stsz.end)throw new Error("Nombre de paquets AAC invalide.");
   const map=[];for(let i=0;i<numStsc;i++){
     let p=stsc.data+8+i*12,firstChunk=u32(d,p),per=u32(d,p+4),desc=u32(d,p+8);
     if(!per||desc!==1||firstChunk<1||firstChunk>chunks||i&&firstChunk<=map[i-1].firstChunk)throw new Error("Table stsc non prise en charge.");
     map.push({firstChunk,per});
   }
   if(map[0].firstChunk!==1)throw new Error("Table stsc incomplète.");
   let m=0,s=0,rawBytes=0;const ranges=[];
   for(let i=0;i<chunks;i++){
     while(m+1<map.length&&map[m+1].firstChunk<=i+1)m++;
     const p=offsets.data+8+i*offWidth,offset=offWidth===8?u64(d,p):u32(d,p);
     let size=0;for(let j=0;j<map[m].per;j++){
       if(s>=samples)throw new Error("Nombre de paquets AAC incohérent.");
       size+=common||u32(d,stsz.data+12+s*4);s++;
     }
     if(!size||!mdats.some(b=>offset>=b.data&&offset+size<=b.end))throw new Error("Paquet AAC en dehors des données média.");
     rawBytes+=size;ranges.push({offset,size});
   }
   if(s!==samples||rawBytes>512*1024*1024)throw new Error("Données audio incohérentes ou trop volumineuses.");
   return {ftyp,mvhd,trak,offsets,offWidth,ranges,metadata:{codec:"mp4a",aacObjectType,channels,sampleRate,tracks:audio.length,packets:samples,rawBytes,mediaDuration:mediaDuration/timescale,presentationSeconds,editList}};
 }
 function extract(input){
   const a=input instanceof Uint8Array?input:new Uint8Array(input);
   const t=trackInfo(a),ftyp=read(a,t.ftyp),mvhd=read(a,t.mvhd),trak=new Uint8Array(read(a,t.trak));
   const dv=new DataView(trak.buffer),moovSize=8+mvhd.length+trak.length,mdatSize=t.metadata.rawBytes+8,base=ftyp.length+moovSize+8;
   const output=new Uint8Array(base+t.metadata.rawBytes);let p=base;
   for(let i=0;i<t.ranges.length;i++){
     const r=t.ranges[i],relative=t.offsets.data+8+i*t.offWidth-t.trak.start;
     if(t.offWidth===8)dv.setBigUint64(relative,BigInt(p),false);else dv.setUint32(relative,p,false);
     output.set(a.subarray(r.offset,r.offset+r.size),p);p+=r.size;
   }
   output.set(ftyp,0);output.set(makeBox("moov",concat(mvhd,trak)),ftyp.length);
   const mdatHeader=new Uint8Array(8);new DataView(mdatHeader.buffer).setUint32(0,mdatSize,false);mdatHeader.set([109,100,97,116],4);output.set(mdatHeader,base-8);
   return {bytes:output,metadata:t.metadata};
 }
 const api={boxes,trackInfo,extract};
 if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.MeydenAudioMP4=Object.freeze(api);
})(globalThis);

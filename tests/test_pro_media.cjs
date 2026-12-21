"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),P=require("../web/pro-media.js"),T=require("../web/pro-tile.js"),A=require("../web/audio-mp4.js");
const input=Buffer.from(require("../web/render-fixture.js"),"base64");
const box=(t,p)=>{const b=Buffer.alloc(8+p.length);b.writeUInt32BE(b.length);b.write(t,4);p.copy(b,8);return b;};
function sparseFixture(source=input,total=P.MAX_FILE){
 const all=A.boxes(source),md=all.find(b=>b.type==="mdat"),mo=all.find(b=>b.type==="moov"),ft=all.find(b=>b.type==="ftyp"),ftyp=source.subarray(ft.start,ft.end),payload=source.subarray(md.data,md.end);
 // Replace all stco tables with co64; shift source mdat contents beyond 19 GiB.
 function rebuild(b,base){
   if(["moov","trak","mdia","minf","stbl"].includes(b.type))return box(b.type,Buffer.concat(A.boxes(source,b.data,b.end).map(x=>rebuild(x,base))));
   if(b.type==="stco"||b.type==="co64"){
     const wide=b.type==="co64",n=source.readUInt32BE(b.data+4),p=Buffer.alloc(8+n*8);source.copy(p,0,b.data,b.data+8);
     for(let j=0;j<n;j++){const off=wide?Number(source.readBigUInt64BE(b.data+8+j*8)):source.readUInt32BE(b.data+8+j*4);p.writeBigUInt64BE(BigInt(base+off-md.data),8+j*8);}
     return box("co64",p);
   }return source.subarray(b.start,b.end);
 }
 const dummy=rebuild(mo,md.data),dataStart=total-dummy.length-payload.length,moov=rebuild(mo,dataStart),mdatEnd=dataStart+payload.length;
 const header=Buffer.alloc(16);header.writeUInt32BE(1);header.write("mdat",4);header.writeBigUInt64BE(BigInt(mdatEnd-ftyp.length),8);
 const regions=[{at:0,b:ftyp},{at:ftyp.length,b:header},{at:dataStart,b:payload},{at:mdatEnd,b:moov}];
 let bytesRead=0,maxRead=0;
 const file={size:total,slice(start,end){let n=end-start;bytesRead+=n;maxRead=Math.max(maxRead,n);const out=Buffer.alloc(n);for(const {at,b} of regions){const l=Math.max(at,start),r=Math.min(at+b.length,end);if(l<r)b.copy(out,l-start,l-at,r-at);}return new Blob([out]);}};
 return {file,regions,stats:()=>({bytesRead,maxRead}),dataStart};
}
test("Original conventional AVC/AAC fixture is indexed and sample bytes agree",async()=>{
 const p=await P.inspect(new Blob([input]));
 assert.equal(p.tracks[0].width,320);assert.equal(p.tracks[0].height,200);assert.equal(p.tracks[0].samples,18);assert.equal(p.tracks[1].samples,66);
 for(let i=0;i<p.tracks.length;i++){const s=p.tracks[i].sample(p.tracks[i].samples-1);assert.deepEqual(Buffer.from(await p.readSample(i,s.index)),input.subarray(s.offset,s.offset+s.size));}
});
test("20 GiB virtual sparse MOV reads 64-bit offsets above 19 GiB without loading media",async()=>{
 const f=sparseFixture(),r=await P.inspect(f.file),ref=await P.inspect(new Blob([input]));assert.equal(r.size,20*1024**3);assert.ok(r.metadataBytes<100000);assert.equal(r.tracks.length,2);
 for(let i=0;i<r.tracks.length;i++){const t=r.tracks[i];assert.equal(t.offset64,true);assert.equal(t.samples,ref.tracks[i].samples);for(const j of [0,t.samples-1]){const s=t.sample(j);assert.ok(s.offset>19*1024**3);assert.deepEqual(await r.readSample(i,j),await ref.readSample(i,j));}}
 assert.ok(f.stats().bytesRead<200000);assert.ok(f.stats().maxRead<100000);
});
test("File limit, truncated headers, and bad sample tables are rejected",async()=>{
 await assert.rejects(P.inspect({size:P.MAX_FILE+1,slice(){throw Error("must not read");}}),/20 Gio/);
 await assert.rejects(P.inspect(new Blob([input.subarray(0,50)])),/hors fichier/);
 await assert.rejects(P.inspect(new Blob([Buffer.alloc(7)])),/vide/);
});
test("Bounded copy writes exact sequential bytes and cancels with abort",async()=>{
 const parts=[],w={write:async a=>parts.push(Buffer.from(a)),close:async()=>{},abort:async()=>{}};
 const r=await P.streamCopy(new Blob([input]),w,{chunkSize:1024});assert.equal(r.bytes,input.length);assert.deepEqual(Buffer.concat(parts),input);assert.ok(parts.every(x=>x.length<=1024));
 let abort=false,done=0;await assert.rejects(P.streamCopy(new Blob([input]),{write:async a=>done+=a.length,close:async()=>{},abort:async()=>{abort=true;}},{chunkSize:1024,cancelled:()=>done>0}),/interrompue/);assert.equal(abort,true);
});
test("Native 4K tile audit preserves all pixels outside the selected mask",async()=>{
 const t=await T.selfTest("cpu");assert.equal(t.width,3840);assert.equal(t.height,2160);assert.equal(t.audit.outsideChanged,0);assert.equal(t.audit.alphaChanged,0);assert.ok(t.audit.outside>8200000);assert.ok(t.audit.insideChanged>100);assert.ok(t.tile.w*t.tile.h<2073600);
});
module.exports={sparseFixture};

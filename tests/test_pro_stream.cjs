"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),zlib=require("node:zlib"),P=require("../web/pro-media"),S=require("../web/pro-stream"),A=require("../web/audio-mp4"),F=require("../web/pro-fixture");
const src=new Blob([Buffer.from(require("../web/render-fixture"),"base64")]);
function crc(a){let c=~0;for(const b of a){c^=b;for(let i=0;i<8;i++)c=c&1?(c>>>1)^0xedb88320:c>>>1;}return (~c)>>>0;}
function chunk(t,p){const a=Buffer.concat([Buffer.from(t),p]),b=Buffer.alloc(p.length+12);b.writeUInt32BE(p.length);a.copy(b,4);b.writeUInt32BE(crc(a),p.length+8);return b;}
function png(w,h){const hdr=Buffer.alloc(13);hdr.writeUInt32BE(w);hdr.writeUInt32BE(h,4);hdr[8]=8;hdr[9]=2;return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",hdr),chunk("IDAT",zlib.deflateSync(Buffer.alloc(h*(1+w*3)))),chunk("IEND",Buffer.alloc(0))]);}
async function output(){const p=S.prepare(await P.inspect(src)),sink=S.memorySink(),mux=S.createMux(p,sink);await mux.begin();const b=png(p.width,p.height);for(const f of p.presentation)await mux.frame(b,f.timestamp);const r=await mux.finish(src);return {p,r,b,out:sink.file()};}
test("Stream output is conventional 64-bit MOV with identical audio and all written PNG hashes",async()=>{
 const {p,r,out}=await output(),v=await S.verify(src,p,out,r);assert.equal(v.frames,18);assert.equal(v.audioPackets,66);assert.ok(v.audioExact&&v.storedPNGExact);const q=await P.inspect(out);
 assert.equal(q.tracks[0].codec,"png ");assert.ok(q.tracks.every(t=>t.offset64));
 assert.deepEqual(q.tracks[0].sample(17).pts,p.presentation[17].pts);
});
test("Stored video/audio corruption is detected by post-write audit",async()=>{
 const {p,r,out}=await output(),bytes=new Uint8Array(await out.arrayBuffer());bytes[r.frames[0].offset+40]^=1;
 await assert.rejects(S.verify(src,p,new Blob([bytes]),r),/PNG stockés différents/);
 const a=new Uint8Array(await out.arrayBuffer());a[r.audioOffsets[0]]^=1;
 await assert.rejects(S.verify(src,p,new Blob([a]),r),/AAC différents/);
});
test("4K fixture has a full conventional AVC/AAC timeline and supports 64-bit output metadata",async()=>{
 const p=S.prepare(await P.inspect(new Blob([Buffer.from(F.base64,"base64")])));assert.equal(p.width,3840);assert.equal(p.height,2160);assert.equal(p.presentation.length,4);
 const start=20*1024**3,frames=p.presentation.map((s,i)=>({timestamp:s.timestamp,size:1234,offset:start+i*1234})),audio=p.au.chunks.map((c,i)=>start+100000+i*1000);
 const m=S.buildMoov(p,frames,audio),mo=A.boxes(m)[0],tracks=A.boxes(m,mo.data,mo.end).filter(b=>b.type==="trak"),md=A.boxes(m,tracks[0].data,tracks[0].end).find(b=>b.type==="mdia"),mi=A.boxes(m,md.data,md.end).find(b=>b.type==="minf"),st=A.boxes(m,mi.data,mi.end).find(b=>b.type==="stbl"),co=A.boxes(m,st.data,st.end).find(b=>b.type==="co64");
 assert.equal(Number(new DataView(m.buffer,m.byteOffset,m.byteLength).getBigUint64(co.data+8)),start);
});
test("Refuse wrong sample timing, size cap and aborted output",async()=>{
 const p=S.prepare(await P.inspect(src)),w=S.memorySink(),m=S.createMux(p,w);await m.begin();
 await assert.rejects(m.frame(png(p.width,p.height),1),/horodatage/);await m.abort();
 let abort=false;const s={async write(){},async abort(){abort=true;}};const bad=S.createMux(p,s,{maxOutput:10});await assert.rejects(bad.begin(),/limite/);await bad.abort();assert.ok(abort);
});
module.exports={png,output};
test("Pro audio-only remux retains original AAC payload and chunk timing",async()=>{
 const p=S.prepare(await P.inspect(src)),audio=await S.audioOnly(src,p),a=A.trackInfo(new Uint8Array(await audio.arrayBuffer()));
 assert.equal(a.metadata.packets,p.au.samples);
 const original=new Uint8Array(await src.arrayBuffer()),out=new Uint8Array(await audio.arrayBuffer());
 for(let i=0;i<a.ranges.length;i++){const x=p.au.chunks[i],y=a.ranges[i];assert.deepEqual(out.slice(y.offset,y.offset+y.size),original.slice(x.offset,x.offset+x.size));}
});
test("Audio guidance affects only interpolated approved slots and preserves uncertain ones",async()=>{
 const p=S.prepare(await P.inspect(src)),map=new Map([[0,{interpolated:false}],[1,{interpolated:true}],[2,{interpolated:true}]]);
 const n=150,t={hopMs:10,durationMs:1500,offsetMs:0,poses:Array.from({length:n},()=>({open:.6,width:1.1,weight:.65})),frames:Array.from({length:n},()=>({score:.5}))};
 t.frames[Math.floor(p.presentation[2].pts/p.v.scale*1000/10)].score=0;
 const r=S.applyAudioGuidance(p,map,t);assert.equal(r.proposed,1);assert.equal(r.protectedCount,1);assert.equal(map.get(0).interpolated,false);assert.equal(map.get(1).audioGuided,true);assert.ok(!map.has(2));
});

"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),crypto=require("node:crypto"),M=require("../web/render-mp4.js"),R=require("../web/render.js"),L=require("../web/lipmotion.js");
const src=Buffer.from(require("../web/render-fixture.js"),"base64"),p=M.parse(src),fixture=L.fixture();
const encoded=()=>p.samples.map(s=>({timestamp:s.timestamp,key:s.key,bytes:p.a.slice(s.offset,s.offset+s.size)}));
const plan=()=>({time:0,approved:true,width:p.width,height:p.height,region:fixture.region,signature:R.signature(fixture.src,fixture.w,fixture.h,fixture.region),pose:{open:.9,width:1.2,weight:1},sourceOpen:.2,strength:1});
test("AVC/AAC fixture demux parses all frame timestamps, dimensions, duration",()=>{
 assert.equal(p.width,320);assert.equal(p.height,200);assert.equal(p.presentation.length,18);assert.equal(p.seconds,1.5);assert.equal(p.audio.metadata.packets,66);assert.equal(p.presentation[0].timestamp,0);
 for(let i=1;i<p.presentation.length;i++)assert.equal(p.presentation[i].pts,p.presentation[i-1].pts+p.presentation[i-1].duration);
});
test("MP4 remux preserves exact AAC packets, edit list, all audio tables, video timing and source bytes",()=>{
 const before=crypto.createHash("sha256").update(src).digest("hex"),r=M.mux(p,encoded(),p.description),q=M.parse(r.bytes);
 assert.equal(r.audioExact,true);assert.equal(r.frames,18);assert.equal(q.samples.length,18);assert.deepEqual(q.presentation.map(s=>[s.pts,s.duration]),p.presentation.map(s=>[s.pts,s.duration]));
 assert.equal(M.audioEqual(p.a,r.bytes),true);assert.equal(crypto.createHash("sha256").update(src).digest("hex"),before);
 const bad=r.bytes.slice(),t=q.audio.ranges[0];bad[t.offset]^=1;assert.equal(M.audioEqual(p.a,bad),false);
});
test("reject timestamp changes, missing frames, and invalid container",()=>{
 const e=encoded();e[1].timestamp++;
 assert.throws(()=>M.mux(p,e,p.description),/horodatage/);assert.throws(()=>M.mux(p,encoded().slice(0,-1),p.description),/incomplète/);
 assert.throws(()=>M.parse(src.subarray(0,100)),Error);
});
test("strict no-retouch path copies entire original, and refuses unapproved lossy render",async()=>{
 const r=await R.render(src,[]);assert.equal(r.originalExact,true);assert.deepEqual(Buffer.from(r.bytes),src);
 await assert.rejects(R.render(src,[plan()]),/Autorisation explicite/);
});
test("plan frame mapping uses presentation intervals; duplicate/unapproved/foreign frame rejected",()=>{
 assert.equal(R.indexAt(p,0),0);assert.equal(R.indexAt(p,.09),1);
 const e=plan();assert.equal(R.planMap(p,[e]).size,1);
 assert.throws(()=>R.planMap(p,[e,{...e,time:.025}]),/Deux retouches/);
 assert.throws(()=>R.planMap(p,[{...e,approved:false}]),/non validée/);
 assert.throws(()=>R.planMap(p,[{...e,width:100}]),/incompatible/);
 assert.throws(()=>R.planMap(p,[{...e,time:9}]),/hors vidéo/);
});
test("visual signature detects mismatched frame; local sample guard protects wrong region",()=>{
 const s=plan().signature;assert.equal(R.compareSignature(s,s).passed,true);
 const changed=fixture.src.slice();for(let i=0;i<changed.length;i+=4)changed[i]=255-changed[i];
 assert.equal(R.compareSignature(s,R.signature(changed,fixture.w,fixture.h,fixture.region)).passed,false);
 assert.equal(R.compareSignature(s,[]).passed,false);
});

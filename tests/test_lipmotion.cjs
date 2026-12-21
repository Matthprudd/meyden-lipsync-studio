"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),L=require("../web/lipmotion.js"),P=require("../web/phonetics.js");
const f=L.fixture(),opt={sourceOpen:.2,strength:.8,approved:true,backend:"wasm"};
test("real WASM compositor changes only masked pixels and keeps source intact",async()=>{
 const original=f.src.slice(),r=await L.render(f.src,f.w,f.h,f.region,P.shapes.A,opt);
 assert.equal(r.backend,"wasm");assert.equal(r.audit.passed,true);assert.ok(r.audit.insideChanged>100);assert.equal(r.audit.outsideChanged,0);assert.equal(r.audit.alphaChanged,0);assert.deepEqual(f.src,original);
 for(let i=0;i<r.mask.length;i++){if(!r.mask[i])assert.deepEqual(r.output.subarray(i*4,i*4+4),original.subarray(i*4,i*4+4));}
});
test("unapproved, uncertain, neutral and zero intensity preserve original byte for byte",async()=>{
 for(const [pose,o] of [[P.shapes.A,{...opt,approved:false}],[P.shapes.KEEP,opt],[{width:1,open:.2,weight:1},opt],[P.shapes.A,{...opt,strength:0}]]){
   const r=await L.render(f.src,f.w,f.h,f.region,pose,o);assert.equal(r.backend,"preserve");assert.deepEqual(r.output,f.src);assert.equal(r.audit.outside,f.w*f.h);
 }
});
test("pose scales bounded and mask never extends beyond rectangle",()=>{
 const r=L.prepare(f.src,f.w,f.h,f.region,P.shapes.A,{sourceOpen:0,strength:1,approved:true});
 assert.ok(r.scaleY<=1.48);assert.ok(r.scaleX<=1.35);
 for(let y=0;y<f.h;y++)for(let x=0;x<f.w;x++)if(x<r.box.x||x>=r.box.x+r.box.w||y<r.box.y||y>=r.box.y+r.box.h)assert.equal(r.mask[y*f.w+x],0);
});
test("invalid ROI, invalid pose, or oversize frame rejected",()=>{
 assert.throws(()=>L.prepare(f.src,f.w,f.h,{x:0,y:0,w:1,h:1},P.shapes.A,opt),RangeError);
 assert.throws(()=>L.prepare(f.src,f.w,f.h,f.region,{open:5,width:1,weight:1},opt),RangeError);
 assert.throws(()=>L.prepare(f.src,f.w+1,f.h,f.region,P.shapes.A,opt),TypeError);
});
test("audit catches a deliberately changed pixel outside the mask",()=>{
 const p=L.prepare(f.src,f.w,f.h,f.region,P.shapes.A,opt),bad=f.src.slice();bad[0]^=1;assert.equal(L.audit(f.src,bad,p.mask).passed,false);
});
test("synthetic end-to-end self-test",async()=>{const r=await L.selfTest("cpu");assert.equal(r.passed,true);assert.equal(r.withheld,"unapproved");});

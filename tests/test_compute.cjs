"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const M=require("../web/compute.js");
test("mask 0, 255, and rounded half-alpha",()=>{
 const a=Uint8Array.of(3,17,59,255,10,20,30,40,0,255,3,99),b=Uint8Array.of(255,0,10,12,210,220,230,240,255,0,254,100),m=Uint8Array.of(0,255,128);
 assert.deepEqual([...M.blendCPU(a,b,m)],[3,17,59,255,210,220,230,240,128,127,129,100]);
});
test("actual WASM output equals reference on full test frame",async()=>{
 const engine=new M.Compute(),r=await engine.selfTest({backend:"wasm"});
 assert.equal(r.backend,"wasm");assert.equal(r.frame.mask.length,589824);
 assert.equal(r.verification.mismatches,0);assert.equal(r.verification.outsideChanged,0);assert.ok(r.verification.insideChanged>0);engine.close();
});
test("actual CPU full-frame fallback",async()=>{
 const engine=new M.Compute(),r=await engine.selfTest({backend:"cpu"});
 assert.equal(r.backend,"cpu");assert.equal(r.verification.passed,true);assert.equal(r.verification.outsideChanged,0);
});
test("automatic chooses a real backend and serializes shared memory",async()=>{
 const engine=new M.Compute(),frame=M.pattern(80,120);
 const [a,b]=await Promise.all([engine.blend(frame.src,frame.edit,frame.mask,{check:true}),engine.blend(frame.edit,frame.src,frame.mask,{check:true})]);
 assert.ok(["cpu","wasm","webgpu"].includes(a.backend));assert.ok(a.verification.passed&&b.verification.passed);
 assert.notDeepEqual(a.output,b.output);engine.close();
});
test("invalid inputs are rejected and source buffer is never changed",async()=>{
 const engine=new M.Compute(),f=M.pattern(17,19),original=f.src.slice();
 assert.throws(()=>engine.blend(f.src,f.edit,Uint8Array.of(1)),TypeError);
 await engine.blend(f.src,f.edit,f.mask,{backend:"wasm",check:true});assert.deepEqual(f.src,original);
});
test("verification detects corrupt pixels outside mask",()=>{
 const f=M.pattern(16,16),out=M.blendCPU(f.src,f.edit,f.mask);out[0]^=255;
 const r=M.verify(f.src,f.edit,f.mask,out);assert.equal(r.passed,false);assert.equal(r.outsideChanged,1);
});

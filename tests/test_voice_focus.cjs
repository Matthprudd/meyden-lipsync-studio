"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),V=require("../web/voice-focus.js");
test("VoiceFocus synthetic center-to-side ratio improves without changing duration",()=>{const t=V.selfTest();assert.equal(t.passed,true);assert.ok(t.improvementDb>8);assert.equal(t.pcm.length,32000);assert.equal(t.metrics.channels,2);});
test("bypass overlap-add reconstructs mono without a sample timing shift",()=>{
 const p=Float32Array.from({length:17001},(_,i)=>.13*Math.sin(i*.11)+.1*Math.sin(i*.29)),original=p.slice();
 const r=V.enhance([p],16000,{center:false,harmonic:false});
 assert.deepEqual(p,original);assert.equal(r.pcm.length,p.length);
 let error=0;for(let i=0;i<p.length;i++)error=Math.max(error,Math.abs(r.pcm[i]-p[i]));
 assert.ok(error<1e-6,"Error "+error);
});
test("silent PCM remains silent, mono focus is finite and bounded",()=>{
 const p=new Float32Array(1025),r=V.enhance([p],16000);assert.ok(r.pcm.every(v=>v===0));assert.equal(r.pcm.length,p.length);
 const v=Float32Array.from({length:8000},(_,i)=>.8*Math.sin(i*.1)),s=V.enhance([v],8000);assert.equal(s.pcm.length,16000);assert.ok(s.pcm.every(x=>Number.isFinite(x)&&Math.abs(x)<=.981));
});
test("invalid channels, length, and sample values rejected",()=>{
 assert.throws(()=>V.enhance([Float32Array.of(NaN)],16000),TypeError);assert.throws(()=>V.enhance([new Float32Array(10),new Float32Array(11)],16000),RangeError);
 assert.throws(()=>V.enhance([new Float32Array(8000*181)],8000),RangeError);
});

"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),V=require("../web/voice-engine");
const rate=V.RATE;
let cached;
function result(){return cached||(cached=V.selfTest());}
test("Blind repeat-based estimator improves SI-SDR on controlled independent stems",()=>{
 const r=result();assert.ok(r.passed);assert.ok(r.improvementDb>1);
 assert.ok(r.blindMetrics.applied&&r.blindMetrics.coverage>.25);
 assert.ok(r.blindMetrics.closurePeak<1e-6);
});
test("Exact matched instrumental subtracts the backing on the synthetic mix",()=>{
 const r=result();assert.ok(r.referenceDb>30);assert.equal(r.referenceMetrics.delayMs,0);assert.ok(Math.abs(r.referenceMetrics.gain-1)<.01);assert.equal(r.referenceMetrics.coverage,1);
});
function delayedFixture(){
 const n=rate*7,back=new Float32Array(n),voice=new Float32Array(n),mix=new Float32Array(n),delay=109,gain=.73;
 let seed=83;for(let i=0;i<n;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const t=i/rate;back[i]=.25*Math.sin(2*Math.PI*(180*t+5*t*t))+.14*Math.sin(2*Math.PI*(311*t+4*t*t))+.13*(seed/4294967296-.5);voice[i]=.08*Math.sin(2*Math.PI*(573*t+8*t*t))*Math.sin(Math.PI*(t%1))**2;}
 for(let i=0;i<n;i++)mix[i]=voice[i]+(i>=delay?gain*back[i-delay]:0);return {back,voice,mix,delay,gain};
}
test("Reference alignment recovers a non-grid sample delay and gain",()=>{
 const f=delayedFixture(),r=V.reference(f.mix,rate,f.back,rate);assert.ok(Math.abs(r.metrics.delayMs*rate/1000-f.delay)<.02);
 assert.ok(Math.abs(r.metrics.gain-f.gain)<.006);assert.ok(V.sisdr(r.voice,f.voice)>35);assert.ok(r.metrics.closurePeak<1e-6);assert.equal(r.voice.length,f.mix.length);
});
test("Unrelated instrumental is refused instead of producing an arbitrary residual",()=>{
 const f=delayedFixture(),bad=Float32Array.from(f.mix,(_,i)=>.2*Math.sin(2*Math.PI*801*i/rate));
 assert.throws(()=>V.reference(f.mix,rate,bad,rate),/concordant|incohérent|instable/);
});
test("Short and silent input stays intact, with no fabricated isolation",()=>{
 const silence=new Float32Array(rate*5),r=V.blind(silence,rate);assert.equal(r.metrics.applied,false);assert.deepEqual(r.voice,silence);assert.equal(r.metrics.voicePeak,0);
 const x=Float32Array.from({length:rate*2},(_,i)=>.2*Math.sin(2*Math.PI*400*i/rate)),s=V.blind(x,rate);assert.deepEqual(s.voice,x);assert.ok(!s.metrics.applied);
});
test("Reject invalid sample data and too-long reference, and keep source immutable",()=>{
 assert.throws(()=>V.blind(new Float32Array([NaN]),rate),/non fini/);
 assert.throws(()=>V.blind(new Float32Array([0]),0),/invalide/);
 const f=delayedFixture(),copy=f.mix.slice();V.reference(f.mix,rate,f.back,rate);assert.deepEqual(f.mix,copy);
 assert.throws(()=>V.reference(f.mix,rate,new Float32Array(rate*11),rate),/Durée/);
});

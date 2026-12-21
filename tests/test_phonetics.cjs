"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),A=require("../web/audio.js"),P=require("../web/phonetics.js");
const demo=P.demo(),a=A.analyse(demo.pcm,16000,{thresholdDb:-48}),r=P.timeline(a);
test("synthetic held-out vowel test, quiet path and pure tone rejection",()=>{
 const t=P.selfTest();assert.equal(t.passed,true);assert.ok(t.matched>=5);assert.equal(t.quiet,true);assert.equal(t.rejected,true);assert.equal(t.total,7);
 assert.equal(r.referenceCount,120);assert.equal(r.frames.length,a.frames.length);
});
test("spectral features invariant to gain offset",()=>{
 const f=a.frames[35],g={logMelDb:f.logMelDb.map(x=>x+12)};
 for(let i=0;i<24;i++)assert.ok(Math.abs(P.feature(f)[i]-P.feature(g)[i])<1e-8);
});
test("preserve uncertain and quiet poses; no accidental render weight",()=>{
 let preserve=0;
 for(let i=0;i<r.frames.length;i++){const f=r.frames[i],p=r.poses[i];assert.equal(f.timeMs,p.timeMs);if(f.key==="KEEP"||f.key==="REST"){assert.equal(p.weight,0);preserve++;}else assert.equal(p.weight,.65);assert.ok(p.open>=0&&p.open<=1);assert.ok(p.roundness>=0&&p.roundness<=1);}
 assert.ok(preserve>0);
});
test("manual bilabial closure and last correction wins; input untouched",()=>{
 const overrides=[{startMs:300,endMs:420,key:"M"},{startMs:380,endMs:410,key:"F"}],before=JSON.stringify(a.frames);
 const t=P.timeline(a,{overrides});assert.equal(t.frames[30].key,"M");assert.equal(t.poses[30].open,0);assert.equal(t.poses[30].weight,1);assert.equal(t.frames[38].key,"F");assert.equal(t.frames[38].origin,"manual");assert.equal(t.frames[42].origin,r.frames[42].origin);assert.equal(JSON.stringify(a.frames),before);
});
test("calibration uses labeled active frames and rejects quiet intervals",()=>{
 const samples=P.calibration(a,270,410,"A");assert.equal(samples.length,3);assert.ok(samples.every(s=>s.source==="calibration"&&s.feature.length===24&&s.key==="A"));
 const t=P.timeline(a,{calibrations:samples});assert.equal(t.referenceCount,r.referenceCount+3);assert.equal(t.calibrationCount,3);
 assert.throws(()=>P.calibration(a,0,100,"A"),/actives/);assert.throws(()=>P.calibration(a,300,320,"A"),RangeError);
});
test("negative offset, segment continuity and exact duration",()=>{
 const z=A.analyse(demo.pcm,16000,{thresholdDb:-48,offsetMs:-130}),t=P.timeline(z);
 assert.equal(t.segments[0].startMs,-130);assert.equal(t.segments.at(-1).endMs,z.durationMs-130);
 for(let i=1;i<t.segments.length;i++)assert.equal(t.segments[i-1].endMs,t.segments[i].startMs);
 assert.equal(t.poses[0].timeMs,-130);
});
test("invalid data and out-of-range corrections rejected",()=>{
 assert.throws(()=>P.timeline({...a,frames:a.frames.slice(1)}),TypeError);
 assert.throws(()=>P.timeline(a,{overrides:[{startMs:-500,endMs:100,key:"M"}]}),RangeError);
 assert.throws(()=>P.timeline(a,{overrides:[{startMs:100,endMs:200,key:"fake"}]}),RangeError);
});

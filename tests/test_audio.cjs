"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),crypto=require("node:crypto");
const A=require("../web/audio.js"),M=require("../web/audio-mp4.js"),fixture=Buffer.from(require("../web/audio-test-fixture.js"),"base64");
const tone=(hz,rate,dur,amp=.3)=>Float32Array.from({length:Math.round(rate*dur)},(_,i)=>amp*Math.sin(2*Math.PI*hz*i/rate));
const rms=x=>Math.sqrt(x.reduce((n,s)=>n+s*s,0)/x.length);
function rawDigest(bytes){const t=M.trackInfo(bytes),h=crypto.createHash("sha256");for(const r of t.ranges)h.update(bytes.subarray(r.offset,r.offset+r.size));return h.digest("hex");}
test("original AAC packets are identical after MP4 extraction, including timing edits",()=>{
 const hash=rawDigest(fixture),orig=Buffer.from(fixture),r=M.extract(fixture);
 assert.equal(rawDigest(r.bytes),hash);assert.deepEqual(fixture,orig);
 assert.equal(r.metadata.packets,70);assert.equal(r.metadata.presentationSeconds,1.6);
 assert.deepEqual(M.trackInfo(r.bytes).metadata.editList,r.metadata.editList);assert.ok(r.bytes.length<fixture.length);
});
test("MP4 parser rejects broken/truncated files",()=>{assert.throws(()=>M.extract(fixture.subarray(0,100)),Error);assert.throws(()=>M.extract(new Uint8Array(16)),Error);});
test("mono mix and resampler preserve duration and suppress frequencies above Nyquist",()=>{
 const x=tone(440,44100,1),s=A.resample(x,44100);assert.equal(s.length,16000);assert.ok(Math.abs(rms(s)-rms(x))<.01);
 const high=A.resample(tone(12000,44100,1),44100);assert.ok(rms(high)<.02);
 assert.equal(A.mono([Float32Array.of(.5,-.5),Float32Array.of(.3,.5)])[1],0);
});
test("tone analysis times, mel and MFCC dimensions; silence stays inactive",()=>{
 const rate=16000,x=new Float32Array(rate*2);x.set(tone(440,rate,1),rate/2);
 const a=A.analyse(x,rate);assert.equal(a.frames.length,200);assert.equal(a.frames[0].timeMs,0);
 assert.equal(a.frames[80].logMelDb.length,24);assert.equal(a.frames[80].mfcc.length,13);
 assert.ok(Math.abs(a.frames[80].centroidHz-440)<80);
 assert.ok(a.activeMs>850&&a.activeMs<1200);assert.ok(a.intervals[0].startMs>=450&&a.intervals[0].startMs<=560);
 assert.equal(A.analyse(new Float32Array(rate),rate).intervals.length,0);
});
test("offset affects frame and acoustic activity timestamps, not PCM",()=>{
 const p=tone(440,16000,1),a=A.analyse(p,16000,{offsetMs:200,thresholdDb:-40});
 assert.equal(a.frames[0].timeMs,200);assert.equal(a.intervals[0].startMs,200);assert.equal(a.filtered.length,p.length);
 assert.throws(()=>A.analyse(p,16000,{offsetMs:6000}),RangeError);
});
test("PCM WAV exact header and sample clipping protection",()=>{
 const p=Float32Array.of(-2,0,2),w=A.wav(p),d=new DataView(w.buffer);
 assert.equal(Buffer.from(w.subarray(0,4)).toString(),"RIFF");assert.equal(d.getUint32(24,true),16000);assert.equal(d.getUint32(40,true),6);
 assert.equal(d.getInt16(44,true),-32768);assert.equal(d.getInt16(46,true),0);assert.equal(d.getInt16(48,true),32767);
});

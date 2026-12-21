const {test}=require("node:test"),assert=require("node:assert/strict"),M=require("../web/neural-voice.js");
const shape=(chunk,n,f=1)=>{const out=new Float32Array(n*8);for(let i=0;i<n;i++){out[6*n+i]=chunk[i]*f;out[7*n+i]=chunk[n+i]*f;}return out;};
test("neural windows overlap and preserve sample timing across boundaries",async()=>{
 const l=Float32Array.from({length:87},(_,i)=>Math.sin(i*.2)),r=Float32Array.from(l,x=>x*.5),progress=[];
 const z=await M.separate(l,r,(c,n)=>shape(c,n,.5),{window:24,overlap:6,onProgress:p=>progress.push(p)});
 assert.equal(z.voice.length,l.length);assert.equal(z.backing.length,l.length);assert.equal(progress.at(-1).done,progress.at(-1).total);assert.equal(progress.length,5);
 for(let i=0;i<l.length;i++){const v=(l[i]+r[i])*.25;assert.ok(Math.abs(z.voice[i]-v)<2e-7);assert.ok(Math.abs(v-z.backing[i])<2e-7);}
});
test("neural very short padded window preserves edge samples",async()=>{const l=new Float32Array([.1,.2,.3]);const z=await M.separate(l,l,(c,n)=>shape(c,n),{window:24,overlap:6});for(let i=0;i<l.length;i++)assert.ok(Math.abs(z.voice[i]-l[i])<1e-7);assert.ok(z.metrics.closurePeak<1e-7);});
test("neural invalid or nonfinite model outputs are refused",async()=>{
 const l=new Float32Array(10);
 await assert.rejects(M.separate(l,l,()=>new Float32Array(2),{window:24,overlap:6}),/Sortie/);
 await assert.rejects(M.separate(l,l,(c,n)=>{const o=shape(c,n);o[6*n]=NaN;return o;},{window:24,overlap:6}),/non finie/);
});
test("neural cancellation refuses next segment",async()=>{const l=new Float32Array(100);let done=0;await assert.rejects(M.separate(l,l,(c,n)=>shape(c,n),{window:24,overlap:6,cancelled:()=>done>0,onProgress:()=>done++}),/interrompue/);assert.equal(done,1);});
test("neural model manifest fixes revision and digest, rejects incorrect length",async()=>{assert.match(M.MODEL.sha256,/^[a-f0-9]{64}$/);assert.ok(M.MODEL.url.includes(M.MODEL.revision));await assert.rejects(M.verifyModel(new ArrayBuffer(8)),/Taille/);});

"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),zlib=require("node:zlib"),M=require("../web/render-mp4.js"),R=require("../web/render.js"),L=require("../web/lipmotion.js"),S=require("../web/lossless.js");
const input=Buffer.from(require("../web/render-fixture.js"),"base64"),p=M.parse(input),f=L.fixture();
const anchor=(i=0,over={})=>({time:p.presentation[i].pts/p.media.scale,approved:true,width:p.width,height:p.height,region:{...f.region},signature:R.signature(f.src,f.w,f.h,f.region),pose:{open:.9,width:1.2,weight:1},sourceOpen:.2,strength:1,...over});
function crc(b){let c=~0;for(const v of b){c^=v;for(let i=0;i<8;i++)c=c&1?(c>>>1)^0xedb88320:c>>>1;}return (~c)>>>0;}
function chunk(t,p){const tag=Buffer.from(t),dat=Buffer.concat([tag,p]),b=Buffer.alloc(12+p.length);b.writeUInt32BE(p.length);dat.copy(b,4);b.writeUInt32BE(crc(dat),8+p.length);return b;}
function png(w,h,rgba){const hdr=Buffer.alloc(13);hdr.writeUInt32BE(w);hdr.writeUInt32BE(h,4);hdr[8]=8;hdr[9]=2;const rows=Buffer.alloc(h*(w*3+1));for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let c=0;c<3;c++)rows[y*(w*3+1)+1+x*3+c]=rgba[(y*w+x)*4+c];return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",hdr),chunk("IDAT",zlib.deflateSync(rows)),chunk("IEND",Buffer.alloc(0))]);}
test("strict interpolation bounded to nearby approved anchors",()=>{
 const out=S.expandPlan(p,[anchor(0),anchor(4,{pose:{open:.2,width:.8,weight:1}})],true);
 assert.equal(out.anchors,2);assert.equal(out.added,3);assert.equal(out.map.size,5);assert.ok(out.map.get(2).interpolated);assert.ok(Math.abs(out.map.get(2).pose.open-.55)<1e-6);assert.equal(out.map.get(5),undefined);
 assert.equal(S.expandPlan(p,[anchor(0),anchor(5)],true).added,0);
 assert.equal(S.expandPlan(p,[anchor(0),anchor(4)],false).added,0);
});
test("scene and large region movement reject interpolation",()=>{
 const bad=anchor(4,{signature:Array(720).fill(0)});
 assert.equal(S.expandPlan(p,[anchor(0),bad],true).added,0);
 assert.equal(S.expandPlan(p,[anchor(0),anchor(4,{region:{x:.05,y:.30,w:.52,h:.4}})],true).added,0);
 assert.throws(()=>S.expandPlan(p,[anchor(0),anchor(4,{approved:false})],true),/non validée/);
});
test("PNG MOV mux preserves AAC bytes and exact dimensions and timing",async()=>{
 const image=png(p.width,p.height,f.src),blob=new Blob([image],{type:"image/png"}),frames=p.presentation.map(s=>({timestamp:s.timestamp,blob})),r=await S.muxPNG(p,frames),bytes=new Uint8Array(await r.blob.arrayBuffer());
 assert.equal(r.frames,18);assert.equal(r.audioPackets,66);assert.equal(r.audioExact,true);assert.equal(M.audioEqual(p.a,bytes),true);
 assert.equal(S.pngInfo(image).width,p.width);assert.equal(r.blob.type,"video/quicktime");
 const layout=S.layout(p,frames.map(x=>({...x,size:x.blob.size,width:p.width,height:p.height})));
 assert.deepEqual(Buffer.from(bytes.slice(layout.offset,layout.offset+image.length)),image);
 assert.equal(bytes.length,layout.size);
});
test("invalid PNG, mismatched timestamps, dimensions and incomplete frame list refused",async()=>{
 const blob=new Blob([png(p.width,p.height,f.src)]),frames=p.presentation.map(s=>({timestamp:s.timestamp,blob}));
 await assert.rejects(S.muxPNG(p,frames.slice(0,-1)),/incomplets/);
 await assert.rejects(S.muxPNG(p,frames.map((s,i)=>i===1?{...s,timestamp:s.timestamp+1}:s)),/incomplets/);
 await assert.rejects(S.muxPNG(p,frames.map((s,i)=>i===1?{...s,blob:new Blob(["not PNG"])}:s)),/PNG invalide/);
 const bad=frames.map(s=>({...s,size:200000000,width:p.width,height:p.height}));
 assert.throws(()=>S.layout(p,bad),/2 Go/);
});

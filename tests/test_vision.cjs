"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),v=require("../web/vision.js");
function fixture(w,h,dx=0,dy=0){
 const a=new Uint8Array(w*h*4).fill(115);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const k=(y*w+x)*4,X=x-dx,Y=y-dy;
  const z=X>=36&&X<92&&Y>=36&&Y<92?(X*43+Y*71+(X*Y)%127)%256:115;
  a[k]=a[k+1]=a[k+2]=z;a[k+3]=255;
 }return a;
}
test("uniform image does not contain a detected face",()=>{
 const pixels=new Uint8Array(96*96*4).fill(127);assert.equal(v.analyse(pixels,96,96).status,"no-face");
});
test("mask is zero outside the selected ellipse and no region means no changes",()=>{
 const w=50,h=70,r={x:12,y:20,w:24,h:16};const m=v.makeMask(w,h,r);
 assert.ok(m.some(x=>x>0));assert.ok(v.makeMask(w,h,null).every(x=>x===0));
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(x<r.x||x>=r.x+r.w||y<r.y||y>=r.y+r.h)assert.equal(m[y*w+x],0);
});
test("tracking measures a translated texture without inventing a region on a flat frame",()=>{
 const r=v.normalize({x:48,y:48,w:28,h:22},128,128),prev=fixture(128,128),next=fixture(128,128,6,4);
 const m=v.matchRegion(prev,next,128,128,r);
 assert.ok(m);assert.ok(Math.abs((m.x-r.x)*128-6)<4);assert.ok(Math.abs((m.y-r.y)*128-4)<4);
 assert.equal(v.matchRegion(prev,new Uint8Array(128*128*4).fill(100),128,128,r),null);
});
test("region tracker breaks association when face lost or timestamp discontinuous",()=>{
 const t=new v.Tracker(),face={x:.1,y:.1,w:.4,h:.4},mouth={x:.2,y:.35,w:.1,h:.06};
 let a=t.update({face,mouth},0),b=t.update({face,mouth},1);assert.equal(a.trackId,b.trackId);
 assert.equal(t.update({face:null,mouth:null},2).trackId,null);
 assert.notEqual(t.update({face,mouth},3).trackId,a.trackId);
});
test("normalize/denormalize roundtrip and invalid image rejection",()=>{
 const r={x:15,y:20,w:22,h:11};assert.deepEqual(v.denormalize(v.normalize(r,73,100),73,100),r);
 assert.throws(()=>v.analyse(new Uint8Array(100),50,50),TypeError);
});

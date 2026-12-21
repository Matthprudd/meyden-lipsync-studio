/* 4K native RGBA compositing: compute only a bounded, approved mouth crop. */
"use strict";
(function(root){
 const req=typeof module!=="undefined"&&module.exports,L=req?require("./lipmotion.js"):root.MeydenLipMotion,C=req?require("./compute.js"):root.MeydenCompute,V=req?require("./vision.js"):root.MeydenVision;
 const MAX=4096*2160,clamp=(x,l,h)=>Math.max(l,Math.min(h,x));
 function regionTile(w,h,r){
   if(!Number.isInteger(w)||!Number.isInteger(h)||w<16||h<16||w*h>MAX||!r||![r.x,r.y,r.w,r.h].every(Number.isFinite)||r.x<0||r.y<0||r.w<=0||r.h<=0||r.x+r.w>1.000001||r.y+r.h>1.000001)throw Error("Image ou région Pro invalide.");
   const b=V.denormalize(r,w,h);if(b.w<8||b.h<5)throw Error("Zone trop petite.");
   const W=Math.min(w,Math.max(24,Math.ceil(b.w/.52))),H=Math.min(h,Math.max(24,Math.ceil(b.h/.38)));
   if(W*H>C.MAX_PIXELS||b.w/W>.55||b.h/H>.4)throw Error("Zone trop vaste : sélectionnez uniquement la bouche.");
   const x=clamp(Math.floor(b.x+b.w/2-W/2),0,w-W),y=clamp(Math.floor(b.y+b.h/2-H/2),0,h-H);
   return {x,y,w:W,h:H,region:{x:(b.x-x)/W,y:(b.y-y)/H,w:b.w/W,h:b.h/H}};
 }
 async function apply(src,w,h,r,pose,options={}){
   if(!(src instanceof Uint8Array||src instanceof Uint8ClampedArray)||src.length!==w*h*4)throw Error("Image native RGBA invalide.");
   const t=regionTile(w,h,r),crop=new Uint8Array(t.w*t.h*4);
   for(let y=0;y<t.h;y++){const p=((t.y+y)*w+t.x)*4;crop.set(src.subarray(p,p+t.w*4),y*t.w*4);}
   const q=await L.render(crop,t.w,t.h,t.region,pose,options),out=new Uint8Array(src),mask=new Uint8Array(w*h);
   for(let y=0;y<t.h;y++){const p=(t.y+y)*w+t.x;out.set(q.output.subarray(y*t.w*4,(y+1)*t.w*4),p*4);mask.set(q.mask.subarray(y*t.w,(y+1)*t.w),p);}
   const audit=L.audit(src,out,mask);if(!audit.passed||audit.outsideChanged)throw Error("Violation du masque 4K.");return {output:out,mask,audit,tile:t,backend:q.backend};
 }
 async function selfTest(backend="auto"){
   const w=3840,h=2160,f=L.fixture(),src=new Uint8Array(w*h*4);for(let i=0;i<src.length;i+=4){src[i]=72;src[i+1]=78;src[i+2]=84;src[i+3]=255;}
   const x=1760,y=980;for(let j=0;j<f.h;j++)src.set(f.src.subarray(j*f.w*4,(j+1)*f.w*4),((y+j)*w+x)*4);
   const r={x:(x+f.region.x*f.w)/w,y:(y+f.region.y*f.h)/h,w:f.region.w*f.w/w,h:f.region.h*f.h/h};
   const v=await apply(src,w,h,r,{open:.9,width:1.2,weight:1},{sourceOpen:.2,strength:1,approved:true,backend});
   return {width:w,height:h,tile:v.tile,audit:v.audit,backend:v.backend,passed:v.audit.passed&&v.audit.insideChanged>0};
 }
 const api={version:"1.0.0",MAX,regionTile,apply,selfTest};
 if(req)module.exports=api;else root.MeydenProTile=Object.freeze(api);
})(globalThis);

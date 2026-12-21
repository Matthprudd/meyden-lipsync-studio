/* MEYDEN LipMotion V1. Bounded inverse texture warp + verified RGBA compositing.
   No inpainting or invented teeth. Requires a user-validated region. */
"use strict";
(function(root){
 const C=typeof module!=="undefined"&&module.exports?require("./compute.js"):root.MeydenCompute;
 const V=typeof module!=="undefined"&&module.exports?require("./vision.js"):root.MeydenVision;
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x);};
 function input(src,w,h,region,pose,sourceOpen,strength,approved){
   if(!(src instanceof Uint8Array||src instanceof Uint8ClampedArray)||!Number.isInteger(w)||!Number.isInteger(h)||w<8||h<8||w*h>C.MAX_PIXELS||src.length!==w*h*4)throw new TypeError("Image RGBA native invalide (2 073 600 pixels maximum).");
   if(!region||![region.x,region.y,region.w,region.h].every(Number.isFinite)||region.x<0||region.y<0||region.w<=0||region.h<=0||region.x+region.w>1.000001||region.y+region.h>1.000001||region.w>.55||region.h>.4)throw new RangeError("Région buccale normalisée invalide.");
   if(!pose||![pose.open,pose.width,pose.weight].every(Number.isFinite)||pose.open<0||pose.open>1||pose.width<.4||pose.width>1.6||pose.weight<0||pose.weight>1||!Number.isFinite(sourceOpen)||sourceOpen<0||sourceOpen>1||!Number.isFinite(strength)||strength<0||strength>1)throw new RangeError("Pose ou intensité invalide.");
   const box=V.denormalize(region,w,h);if(box.w<8||box.h<5)throw new RangeError("Zone buccale trop petite.");
   return {box,approved:approved===true};
 }
 function sample(src,w,h,x,y,c,box){
   // Restrict samples to the selected rectangle, also at interpolation boundaries.
   x=clamp(x,box.x,box.x+box.w-1);y=clamp(y,box.y,box.y+box.h-1);
   const x0=Math.floor(x),x1=Math.min(box.x+box.w-1,x0+1),y0=Math.floor(y),y1=Math.min(box.y+box.h-1,y0+1),fx=x-x0,fy=y-y0;
   return Math.round((src[(y0*w+x0)*4+c]*(1-fx)+src[(y0*w+x1)*4+c]*fx)*(1-fy)+(src[(y1*w+x0)*4+c]*(1-fx)+src[(y1*w+x1)*4+c]*fx)*fy);
 }
 function prepare(src,w,h,region,pose,{sourceOpen=.35,strength=.65,approved=false}={}){
   const {box,approved:valid}=input(src,w,h,region,pose,sourceOpen,strength,approved);
   const edited=new Uint8Array(src),mask=new Uint8Array(w*h);
   if(!valid||pose.weight===0||strength===0)return {edited,mask,box,scaleX:1,scaleY:1,reason:!valid?"unapproved":pose.weight===0?"preserve":"zero-strength"};
   // Modest, local deformations. Closed-to-open cannot expose missing teeth or tongue.
   const s=strength*pose.weight;
   const scaleX=1+(clamp(pose.width,.72,1.35)-1)*s;
   const scaleY=1+(clamp((.23+pose.open)/(.23+sourceOpen),.62,1.48)-1)*s;
   if(Math.abs(scaleX-1)<1e-6&&Math.abs(scaleY-1)<1e-6)return {edited,mask,box,scaleX,scaleY,reason:"neutral"};
   const cx=box.x+box.w/2,cy=box.y+box.h/2,rx=box.w/2,ry=box.h/2;
   for(let y=box.y;y<box.y+box.h;y++)for(let x=box.x;x<box.x+box.w;x++){
     const dx=(x+.5-cx)/rx,dy=(y+.5-cy)/ry,d=Math.hypot(dx,dy);
     if(d>=1)continue;
     const fall=smooth((1-d)/.40),warp=smooth((1-d)/.55);
     let u=dx/(1+(scaleX-1)*warp),v=dy/(1+(scaleY-1)*warp),norm=Math.hypot(u,v);
     if(norm>.999){u*=.999/norm;v*=.999/norm;}
     const sx=cx+u*rx-.5,sy=cy+v*ry-.5,i=y*w+x,k=i*4;
     mask[i]=Math.round(255*fall);
     for(let c=0;c<3;c++)edited[k+c]=sample(src,w,h,sx,sy,c,box);
     edited[k+3]=src[k+3];
   }
   return {edited,mask,box,scaleX,scaleY,reason:"warp"};
 }
 function audit(source,output,mask){
   if(source.length!==output.length||source.length!==mask.length*4)throw new TypeError("Dimensions d’audit invalides.");
   let outside=0,outsideChanged=0,insideChanged=0,alphaChanged=0,inside=0;
   for(let i=0,k=0;i<mask.length;i++,k+=4){
     const changed=source[k]!==output[k]||source[k+1]!==output[k+1]||source[k+2]!==output[k+2]||source[k+3]!==output[k+3];
     if(source[k+3]!==output[k+3])alphaChanged++;
     if(mask[i]){inside++;if(changed)insideChanged++;}else{outside++;if(changed)outsideChanged++;}
   }
   return {outside,outsideChanged,inside,insideChanged,alphaChanged,passed:outsideChanged===0&&alphaChanged===0};
 }
 async function render(src,w,h,region,pose,options={},engine=null){
   const p=prepare(src,w,h,region,pose,options),own=!engine;engine=engine||new C.Compute();
   try{
     // No processing for protected frames. Do not pretend that a GPU ran.
     if(p.reason!=="warp"){const output=new Uint8Array(src);return {output,mask:p.mask,backend:"preserve",audit:audit(src,output,p.mask),scaleX:p.scaleX,scaleY:p.scaleY,reason:p.reason};}
     const r=await engine.blend(src,p.edited,p.mask,{backend:options.backend||"auto",check:true});
     const check=audit(src,r.output,p.mask);
     if(!check.passed||!r.verification?.passed)throw new Error("Violation du masque. Aucun résultat autorisé.");
     return {output:r.output,mask:p.mask,backend:r.backend,ms:r.ms,audit:check,scaleX:p.scaleX,scaleY:p.scaleY,reason:p.reason};
   }finally{if(own)engine.close();}
 }
 function fixture(){
   // Synthetic texture target with a narrow aperture, no biometric data.
   const w=320,h=200,src=new Uint8Array(w*h*4),region={x:.24,y:.30,w:.52,h:.40};
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){
     const i=(y*w+x)*4,grain=((x*13+y*17)%11)-5;
     const d=Math.hypot((x-160)/74,(y-100)/27),inner=Math.hypot((x-160)/61,(y-100)/6.8);
     const rgb=inner<1?[50,25,28]:d<1?[166,75,70]:[192,141,115];
     for(let c=0;c<3;c++)src[i+c]=clamp(rgb[c]+grain,0,255);src[i+3]=255;
   }
   return {src,w,h,region,time:0,approved:true,fixture:true,sourceOpen:.2};
 }
 async function selfTest(backend="auto"){
   const f=fixture(),pose={open:.9,width:1.2,weight:1};
   const r=await render(f.src,f.w,f.h,f.region,pose,{sourceOpen:f.sourceOpen,strength:1,approved:true,backend});
   const withheld=await render(f.src,f.w,f.h,f.region,pose,{sourceOpen:f.sourceOpen,approved:false});
   return {fixture:f,result:r,passed:r.audit.passed&&r.audit.insideChanged>100&&withheld.audit.insideChanged===0&&withheld.audit.outsideChanged===0,withheld:withheld.reason};
 }
 const api={version:"1.0.0",prepare,audit,render,fixture,selfTest};
 if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.MeydenLipMotion=Object.freeze(api);
})(globalThis);

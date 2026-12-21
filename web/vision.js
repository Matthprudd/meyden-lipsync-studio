/* MEYDEN Vision 1.0: original LBP cascade reader, lip-region estimator and tracker.
   Bundled third-party OpenCV frontal-face model parameters (Apache-2.0).
   Outputs candidate regions, NOT neural lip landmarks or validated edits. */
"use strict";
(function(root){
 const model=typeof module!=="undefined"&&module.exports?require("./vision-model.js"):root.MeydenVisionModel;
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const area=r=>r.w*r.h;
 function iou(a,b){if(!a||!b)return 0;const i=Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));return i/(area(a)+area(b)-i||1);}
 function canonical(r,w,h){const x=clamp(Math.round(r.x),0,w),y=clamp(Math.round(r.y),0,h),x2=clamp(Math.round(r.x+r.w),0,w),y2=clamp(Math.round(r.y+r.h),0,h);return{x,y,w:x2-x,h:y2-y};}
 function check(rgba,w,h){if(!Number.isInteger(w)||!Number.isInteger(h)||w<24||h<24||w*h>2073600||!(rgba instanceof Uint8Array||rgba instanceof Uint8ClampedArray)||rgba.length!==w*h*4)throw new TypeError("Image RGBA invalide ou trop grande.");}
 function gray(rgba,w,h){check(rgba,w,h);const a=new Uint8Array(w*h);for(let i=0,j=0;i<a.length;i++,j+=4)a[i]=(77*rgba[j]+150*rgba[j+1]+29*rgba[j+2]+128)>>8;return a;}
 function integral(v,w,h){
   const stride=w+1,ii=new Int32Array(stride*(h+1));
   for(let y=0;y<h;y++){let row=0;for(let x=0;x<w;x++){row+=v[y*w+x];ii[(y+1)*stride+x+1]=ii[y*stride+x+1]+row;}}
   return {ii,stride,w,h};
 }
 function sum(I,x,y,w,h){const a=y*I.stride+x,b=a+h*I.stride;return I.ii[b+w]-I.ii[b]-I.ii[a+w]+I.ii[a];}
 function resizeLuma(data,w,h,W,H){
   const out=new Uint8Array(W*H);
   for(let y=0;y<H;y++){
     const fy=clamp((y+.5)*h/H-.5,0,h-1),y0=Math.floor(fy),y1=Math.min(y0+1,h-1),dy=fy-y0;
     for(let x=0;x<W;x++){
      const fx=clamp((x+.5)*w/W-.5,0,w-1),x0=Math.floor(fx),x1=Math.min(x0+1,w-1),dx=fx-x0;
      out[y*W+x]=Math.round((data[y0*w+x0]*(1-dx)+data[y0*w+x1]*dx)*(1-dy)+(data[y1*w+x0]*(1-dx)+data[y1*w+x1]*dx)*dy);
     }
   }return out;
 }
 function feature(ii,base,x,y,w,h,stride){
   const t=base+y*stride+x,dy=h*stride;
   const s=p=>ii[p+dy+w]-ii[p+dy]-ii[p+w]+ii[p];
   const c=s(t+dy+w);
   return (s(t)>=c?128:0)|(s(t+w)>=c?64:0)|(s(t+2*w)>=c?32:0)|(s(t+dy+2*w)>=c?16:0)|(s(t+2*dy+2*w)>=c?8:0)|(s(t+2*dy+w)>=c?4:0)|(s(t+2*dy)>=c?2:0)|(s(t+dy)>=c?1:0);
 }
 function evaluate(I,x,y,cache,stamps,stamp){
   const base=y*I.stride+x;let margin=0;
   for(const [threshold,trees] of model.stages){
     let score=0;
     for(const t of trees){
       const f=t[0];let cat=cache[f];
       if(stamps[f]!==stamp){const r=model.rects[f];cat=feature(I.ii,base,r[0],r[1],r[2],r[3],I.stride);cache[f]=cat;stamps[f]=stamp;}
       score+=((t[1+(cat>>>5)]>>>(cat&31))&1)?t[9]:t[10];
     }
     if(score<threshold-1e-5)return null;
     margin+=score-threshold;
   }return margin;
 }
 function group(raw,minNeighbors){
   const used=new Uint8Array(raw.length),faces=[];
   raw.sort((a,b)=>b.score-a.score);
   for(let i=0;i<raw.length;i++){
     if(used[i])continue;
     const anchor=raw[i],g=[anchor];used[i]=1;
     for(let j=i+1;j<raw.length;j++)if(!used[j]&&iou(anchor,raw[j])>=.38){g.push(raw[j]);used[j]=1;}
     if(g.length>=minNeighbors){
       const r={x:0,y:0,w:0,h:0,neighbors:g.length,score:g.reduce((a,b)=>Math.max(a,b.score),0)};
       for(const p of g){r.x+=p.x/g.length;r.y+=p.y/g.length;r.w+=p.w/g.length;r.h+=p.h/g.length;}
       faces.push(r);
     }
   }
   faces.sort((a,b)=>b.neighbors-a.neighbors||b.score-a.score);
   return faces.filter((f,i)=>!faces.slice(0,i).some(a=>iou(a,f)>.26)).slice(0,8);
 }
 function detectFaces(rgba,w,h,{scaleFactor=1.13,minNeighbors=2,minSize=24,maxRaw=1500}={}){
   check(rgba,w,h);
   if(!model||!model.stages||model.size!==24)throw new Error("Les paramètres du détecteur de visage sont absents.");
   if(scaleFactor<1.09||scaleFactor>1.6||minSize<24||!Number.isInteger(minNeighbors)||minNeighbors<1)throw new RangeError("Paramètres du détecteur invalides.");
   const g=gray(rgba,w,h),raw=[],cache=new Int16Array(model.rects.length),stamps=new Int32Array(model.rects.length);
   let evaluated=0;
   // Each 24x24 window is evaluated in an image pyramid. OpenCV model, local reader.
   for(let scale=minSize/24;Math.min(w,h)/scale>=24;scale*=scaleFactor){
     const W=Math.round(w/scale),H=Math.round(h/scale),scaled=W===w&&H===h?g:resizeLuma(g,w,h,W,H),I=integral(scaled,W,H);
     const sx=w/W,sy=h/H;
     for(let y=0;y<=H-24;y+=2)for(let x=0;x<=W-24;x+=2){
       evaluated++;const score=evaluate(I,x,y,cache,stamps,evaluated);if(score!==null)raw.push({x:x*sx,y:y*sy,w:24*sx,h:24*sy,score});
       if(raw.length>=maxRaw)return {faces:[],evaluated,uncertain:true,reason:"Trop de détections concurrentes."};
     }
   }
   return {faces:group(raw,minNeighbors).map(f=>({...canonical(f,w,h),neighbors:f.neighbors,score:Number(f.score.toFixed(2))})),evaluated,uncertain:false};
 }
 function estimateMouth(rgba,w,h,face){
   check(rgba,w,h);face=canonical(face,w,h);if(face.w<28||face.h<28)return null;
   const g=gray(rgba,w,h),red=new Int16Array(w*h);
   for(let i=0,j=0;i<red.length;i++,j+=4)red[i]=rgba[j]-rgba[j+1]-Math.round((rgba[j+1]-rgba[j+2])*.2);
   const L=integral(g,w,h),R=integral(red,w,h);
   const mean=(I,x,y,bw,bh)=>sum(I,x,y,bw,bh)/(bw*bh);
   let best=null;
   const step=Math.max(1,Math.round(face.w*.035));
   for(const fracW of [.28,.36,.44,.52]){
     const bw=Math.max(8,Math.round(face.w*fracW));
     for(const fracH of [.09,.14,.20,.25]){
       const bh=Math.max(4,Math.round(face.h*fracH)),flank=Math.max(2,Math.round(bh*.6));
       for(let cy=Math.round(face.y+face.h*.63);cy<=face.y+face.h*.88;cy+=step){
         for(let cx=Math.round(face.x+face.w*.38);cx<=face.x+face.w*.62;cx+=step){
           const x=Math.round(cx-bw/2),y=Math.round(cy-bh/2);
           if(x<0||x+bw>w||y-flank<0||y+bh+flank>h||y+bh+flank>face.y+face.h*1.06)continue;
           const inside=mean(L,x,y,bw,bh),above=mean(L,x,y-flank,bw,flank),below=mean(L,x,y+bh,bw,flank);
           const contrast=(above+below)/2-inside;
           const color=mean(R,x,y,bw,bh)-(mean(R,x,y-flank,bw,flank)+mean(R,x,y+bh,bw,flank))/2;
           const ring=Math.min(above,below)-inside;
           const prior=Math.abs(cx-(face.x+face.w*.5))/face.w*30+Math.abs(cy-(face.y+face.h*.76))/face.h*32;
           // Require dark/colored local evidence, not merely facial geometry.
           const score=contrast*.85+Math.max(0,color)*1.2+Math.max(0,ring)*.3-prior-2*Math.abs(fracW-.4)/.1;
           if(!best||score>best.score)best={x,y,w:bw,h:bh,score,contrast,color,ring};
         }
       }
     }
   }
   if(!best||best.score<9||best.contrast<4&&best.color<7)return null;
   // Slightly expand candidate within the lower-face region. Geometry is an estimate, never exact lip landmarks.
   const padX=Math.max(1,Math.round(best.w*.10)),padY=Math.max(1,Math.round(best.h*.24));
   const r=canonical({x:best.x-padX,y:best.y-padY,w:best.w+2*padX,h:best.h+2*padY},w,h);
   return {...r,evidence:Number(best.score.toFixed(1)),method:"local-contrast",status:"candidate"};
 }
 function normalize(r,w,h){return {x:r.x/w,y:r.y/h,w:r.w/w,h:r.h/h};}
 function denormalize(r,w,h){return canonical({x:r.x*w,y:r.y*h,w:r.w*w,h:r.h*h},w,h);}
 function makeMask(w,h,region){
   if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w*h>2073600)throw new RangeError("Dimensions du masque invalides.");
   const mask=new Uint8Array(w*h);if(!region)return mask;
   if(![region.x,region.y,region.w,region.h].every(Number.isFinite))throw new TypeError("Zone invalide.");
   const r=canonical(region,w,h);if(r.w<3||r.h<3)return mask;
   const cx=r.x+r.w/2,cy=r.y+r.h/2,rx=r.w/2,ry=r.h/2;
   for(let y=r.y;y<r.y+r.h;y++)for(let x=r.x;x<r.x+r.w;x++){
     const d=Math.hypot((x+.5-cx)/rx,(y+.5-cy)/ry);
     mask[y*w+x]=Math.round(clamp((1-d)*4.5,0,1)*255);
   }return mask;
 }
 // Normalized correlation of the mouth's surrounding texture between consecutive frames.
 // A tracked rectangle is a proposal; never continue after weak/ambiguous correlation.
 function matchRegion(previous,current,w,h,region){
   check(previous,w,h);check(current,w,h);
   if(!region||![region.x,region.y,region.w,region.h].every(Number.isFinite))throw new TypeError("Zone à suivre invalide.");
   const box=denormalize(region,w,h);
   if(box.w<8||box.h<5)return null;
   const a=gray(previous,w,h),b=gray(current,w,h);
   const cx=box.x+box.w/2,cy=box.y+box.h/2;
   const pw=Math.max(16,box.w*2.15),ph=Math.max(14,box.h*2.75),offset=-box.h*.48;
   const nx=16,ny=16,samples=[];
   for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){const ux=(i+.5)/nx-.5,uy=(j+.5)/ny-.5;
     if(Math.abs(ux*pw)<box.w*.58&&Math.abs(uy*ph+offset)<box.h*.60)continue;
     samples.push([ux,uy]);}
   const N=samples.length;
   function descriptor(im,x,y,width,height){
     if(x-width/2<0||y-height/2<0||x+width/2>=w||y+height/2>=h)return null;
     const v=new Float32Array(N);let sum=0,sq=0;
     for(let k=0;k<N;k++){
       const px=Math.round(x+samples[k][0]*width),py=Math.round(y+samples[k][1]*height);
       const vl=im[py*w+px];v[k]=vl;sum+=vl;sq+=vl*vl;
     }
     const mean=sum/N,variance=sq/N-mean*mean;if(variance<25)return null;
     const std=Math.sqrt(variance);
     for(let k=0;k<N;k++)v[k]=(v[k]-mean)/std;return v;
   }
   const ref=descriptor(a,cx,cy+offset,pw,ph);if(!ref)return null;
   const radius=Math.min(64,Math.max(12,Math.round(Math.max(box.w*1.15,box.h*1.7))));
   const step=radius<=42?1:2;
   let best=null,all=[];
   for(const scale of [.9,1,1.1])for(let dy=-radius;dy<=radius;dy+=step)for(let dx=-radius;dx<=radius;dx+=step){
     const d=descriptor(b,cx+dx,cy+dy+offset*scale,pw*scale,ph*scale);if(!d)continue;
     let corr=0;for(let i=0;i<N;i++)corr+=ref[i]*d[i];corr/=N;
     const score=corr-.022*Math.hypot(dx,dy)/radius-.014*Math.abs(scale-1);
     const candidate={dx,dy,scale,corr,score};all.push(candidate);
     if(!best||score>best.score)best=candidate;
   }
   if(!best||best.corr<.76)return null;
   const separation=Math.max(5,box.w*.42);
   const competitor=all.filter(r=>Math.hypot(r.dx-best.dx,r.dy-best.dy)>separation).reduce((x,r)=>Math.max(x,r.corr),-1);
   if(best.corr-competitor<.035)return null;
   const result=canonical({x:cx+best.dx-box.w*best.scale/2,y:cy+best.dy-box.h*best.scale/2,w:box.w*best.scale,h:box.h*best.scale},w,h);
   if(result.w<8||result.h<5)return null;
   return {...normalize(result,w,h),method:"texture-tracking",correlation:Number(best.corr.toFixed(3)),status:"candidate"};
 }
 class Tracker{
   constructor(){this.previous=null;this.nextId=1;}
   update(result,time){
     const r={...result,time,trackId:null};
     if(!result.face||!result.mouth){this.previous=null;return r;}
     const p=this.previous,dt=p?time-p.time:Infinity;
     // Match only adjacent measured regions, never invent a mouth during missed detections or cuts.
     const same=p&&dt>0&&dt<=2.01&&iou(p.face,result.face)>.18&&iou(p.mouth,result.mouth)>.10;
     r.trackId=same?p.trackId:this.nextId++;
     this.previous=r;return r;
   }
   reset(){this.previous=null;this.nextId=1;}
 }
 function analyse(rgba,w,h,options={}){
   const d=detectFaces(rgba,w,h,options);
   if(d.uncertain||!d.faces.length)return {face:null,mouth:null,faces:d.faces,status:"no-face",evaluated:d.evaluated};
   if(d.faces.length>1){
     const [f,other]=d.faces;
     if(!(f.neighbors>=other.neighbors+2&&area(f)>=area(other)*1.5))
       return {face:null,mouth:null,faces:d.faces.map(r=>normalize(r,w,h)),status:"multiple-faces",evaluated:d.evaluated};
   }
   const f=d.faces[0],m=estimateMouth(rgba,w,h,f);
   return {face:normalize(f,w,h),mouth:m?{...normalize(m,w,h),evidence:m.evidence,method:m.method,status:"candidate"}:null,faces:d.faces.map(r=>normalize(r,w,h)),status:m?"candidate":"no-mouth",evaluated:d.evaluated};
 }
 const api={version:"1.0.0",detectFaces,estimateMouth,analyse,matchRegion,makeMask,normalize,denormalize,iou,Tracker};
 if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.MeydenVision=Object.freeze(api);
})(globalThis);

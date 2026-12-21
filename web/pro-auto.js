/* MEYDEN AutoSync V1 — conservative local face tracking + acoustic pose proposals.
   Single visible frontal face, no learned speech recognition or mouth synthesis.
   No media upload. Detect/track on a reduced raster; render only native-resolution tiles. */
"use strict";
(function(root){
 const req=typeof module!=="undefined"&&module.exports,V=req?require("./vision.js"):root.MeydenVision,R=req?require("./render.js"):root.MeydenRender;
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),assert=(ok,msg)=>{if(!ok)throw Error(msg);};
 const LONG_EDGE=480,REFRESH=.20,MAX_UNCONFIRMED=.60;
 function rasterSize(w,h){const s=Math.min(1,LONG_EDGE/Math.max(w,h));return {w:Math.max(1,Math.round(w*s)),h:Math.max(1,Math.round(h*s))};}
 function luma(rgba,w,h){const out=new Uint8Array(w*h);for(let i=0,j=0;i<out.length;i++,j+=4)out[i]=(77*rgba[j]+150*rgba[j+1]+29*rgba[j+2])>>8;return out;}
 function sceneDelta(a,b,w,h){
   if(!a||a.length!==b.length)return 0;
   let total=0,n=0;for(let y=4;y<h;y+=8)for(let x=4;x<w;x+=8){total+=Math.abs(a[y*w+x]-b[y*w+x]);n++;}
   return total/Math.max(1,n);
 }
 // Track the forehead, eye and nose texture (never the mutable mouth).
 // Bounded search with a distinct runner-up and bounded geometry checks.
 const points=[];for(let j=0;j<8;j++)for(let i=0;i<10;i++)points.push([.12+i*.76/9,.12+j*.46/7]);
 function descriptor(g,w,h,face){
   const {x,y,w:fw,h:fh}=face;if(x<0||y<0||x+fw>1||y+fh>1)return null;
   const d=new Float32Array(points.length);let sum=0,sq=0;
   for(let i=0;i<points.length;i++){const q=points[i],px=clamp(Math.round((x+fw*q[0])*w),0,w-1),py=clamp(Math.round((y+fh*q[1])*h),0,h-1),v=g[py*w+px];d[i]=v;sum+=v;sq+=v*v;}
   const mean=sum/d.length,sd=Math.sqrt(Math.max(0,sq/d.length-mean*mean));if(sd<9)return null;
   for(let i=0;i<d.length;i++)d[i]=(d[i]-mean)/sd;return d;
 }
 function track(ref,current,w,h,face){
   const base=descriptor(ref,w,h,face);if(!base)return null;
   const cx=face.x+face.w/2,cy=face.y+face.h/2,rx=Math.max(3,Math.min(24,Math.round(face.w*w*.23))),ry=Math.max(3,Math.min(24,Math.round(face.h*h*.23))),step=rx>12||ry>12?2:1;
   let best=null;const all=[];
   function test(dx,dy,s){const r={x:cx+dx/w-face.w*s/2,y:cy+dy/h-face.h*s/2,w:face.w*s,h:face.h*s},d=descriptor(current,w,h,r);if(!d)return;
     let corr=0;for(let i=0;i<base.length;i++)corr+=base[i]*d[i];corr/=base.length;const score=corr-.015*Math.hypot(dx/rx,dy/ry)-.025*Math.abs(s-1);
     const c={face:r,dx,dy,s,corr,score};all.push(c);if(!best||score>best.score)best=c;
   }
   for(const s of [.94,1,1.06]){test(0,0,s);for(let dy=-ry;dy<=ry;dy+=step)for(let dx=-rx;dx<=rx;dx+=step)test(dx,dy,s);}
   if(!best)return null;const coarse=best;for(let dy=coarse.dy-1;dy<=coarse.dy+1;dy++)for(let dx=coarse.dx-1;dx<=coarse.dx+1;dx++)test(dx,dy,coarse.s);
   if(best.corr<.82)return null;
   const separation=Math.max(4,face.w*w*.19);let second=-1;for(const q of all)if(Math.hypot(q.dx-best.dx,q.dy-best.dy)>=separation)second=Math.max(second,q.corr);
   if(best.corr-second<.035)return null;
   return {face:best.face,correlation:best.corr};
 }
 function validRegion(r,face,w,h){
   if(!r||!face||![r.x,r.y,r.w,r.h,face.x,face.y,face.w,face.h].every(Number.isFinite))return false;
   const cx=r.x+r.w/2,cy=r.y+r.h/2;
   return r.x>=0&&r.y>=0&&r.x+r.w<=1&&r.y+r.h<=1&&r.w*w>=10&&r.h*h>=6&&r.w<=Math.min(.55,face.w*.72)&&r.h<=Math.min(.4,face.h*.42)&&cx>=face.x+face.w*.25&&cx<=face.x+face.w*.75&&cy>=face.y+face.h*.61&&cy<=face.y+face.h*.93&&r.y>=face.y+face.h*.48;
 }
 function aperture(gray,w,h,r){
   // Approximate dark mouth opening relative to its local border; not anatomical landmarks.
   const box=V.denormalize(r,w,h);if(box.w<10||box.h<6)return null;
   const cx=box.x+box.w/2,cy=box.y+box.h/2,rx=box.w/2,ry=box.h/2;
   let sum=0,n=0;const center=[];
   for(let y=box.y;y<box.y+box.h;y++)for(let x=box.x;x<box.x+box.w;x++){
     const ux=Math.abs((x+.5-cx)/rx),uy=Math.abs((y+.5-cy)/ry),v=gray[y*w+x];
     if(ux<.68&&uy<.7)center.push(v);else if(ux<.85&&uy>.68&&uy<.98){sum+=v;n++;}
   }
   if(!center.length||!n)return null;center.sort((a,b)=>a-b);const ring=sum/n,deep=center[Math.floor(center.length*.18)],contrast=ring-deep;
   if(contrast<9)return null;
   const threshold=ring-Math.max(9,contrast*.46),dark=center.filter(v=>v<threshold).length/center.length;
   return clamp(dark*1.8,.04,.90);
 }
 function audioPose(timeline,ms){
   if(!timeline||timeline.hopMs!==10)return null;
   const j=Math.floor((ms-timeline.offsetMs)/10),f=timeline.frames[j],p=timeline.poses[j];
   if(!f||!p||!Number.isFinite(f.score)||f.score<.15||!Number.isFinite(p.weight)||p.weight<=0||p.weight>1||!Number.isFinite(p.open)||p.open<0||p.open>1||!Number.isFinite(p.width)||p.width<.4||p.width>1.6)return null;
   // Require context agreement on BOTH sides so a short isolated guess is not applied.
   const before=timeline.frames[j-1],after=timeline.frames[j+1];
   if(!before||!after||before.key!==f.key||after.key!==f.key||before.score<.12||after.score<.12)return null;
   return {pose:{open:p.open,width:p.width,weight:p.weight},score:f.score,key:f.key};
 }
 class Planner{
   constructor(w,h,{detect=V.detectFaces,mouth=V.estimateMouth}={}){this.w=w;this.h=h;this.detect=detect;this.mouth=mouth;this.prev=null;this.face=null;this.lastDetection=-Infinity;this.lastScan=-Infinity;this.stable=0;this.lastTime=-Infinity;this.trackId=0;}
   reset(){this.face=null;this.lastDetection=-Infinity;this.lastScan=-Infinity;this.stable=0;}
   update(rgba,time,timeline,{strength=.65}={}){
     const w=this.w,h=this.h;assert(rgba.length===w*h*4&&Number.isFinite(time)&&time>this.lastTime,"Image ou chronologie auto invalide.");
     const g=luma(rgba,w,h),diff=sceneDelta(this.prev,g,w,h),gap=time-this.lastTime;this.lastTime=time;
     if(diff>27||gap>.5)this.reset();
     const tracked=this.face&&this.prev?track(this.prev,g,w,h,this.face):null;
     this.prev=g;
     const old=this.face,scan=!tracked||time-this.lastScan>=REFRESH;
     if(scan){
       this.lastScan=time;const d=this.detect(rgba,w,h,{scaleFactor:1.13,minNeighbors:2,minSize:30});
       if(d.uncertain||d.faces.length>1){this.reset();return {status:"multiple-or-uncertain"};}
       if(d.faces.length===1){
         const face=V.normalize(d.faces[0],w,h),same=tracked&&V.iou(face,tracked.face)>.50&&old&&V.iou(face,old)>.32;
         if(!same){this.stable=0;this.trackId++;}this.face=face;this.lastDetection=time;
       }else if(tracked&&time-this.lastDetection<=MAX_UNCONFIRMED)this.face=tracked.face;
       else{this.reset();return {status:"no-face"};}
     }else if(tracked&&time-this.lastDetection<=MAX_UNCONFIRMED)this.face=tracked.face;
     else{this.reset();return {status:"lost"};}
     this.stable++;
     if(this.stable<3)return {status:"acquiring"};
     const m=this.mouth(rgba,w,h,V.denormalize(this.face,w,h)),region=m&&V.normalize(m,w,h);
     if(!m||m.evidence<15||!validRegion(region,this.face,w,h))return {status:"mouth-uncertain"};
     const sourceOpen=aperture(g,w,h,region);if(sourceOpen===null)return {status:"mouth-uncertain"};
     const a=audioPose(timeline,time*1000);
     if(!a)return {status:"audio-uncertain",region};
     // Bounded correction: never warp an already similar aperture/width.
     if(Math.abs(a.pose.open-sourceOpen)<.09&&Math.abs(a.pose.width-1)<.08)return {status:"near-target",region};
     return {status:"proposal",region,pose:a.pose,sourceOpen,strength:clamp(strength,0,.75),score:a.score,key:a.key,trackId:this.trackId,signature:R.signature(rgba,w,h,region)};
   }
 }
 function validatePlan(p,auto){
   assert(auto&&auto.version===1&&auto.frameCount===p.presentation.length&&auto.sourceWidth===p.width&&auto.sourceHeight===p.height&&auto.approved===true&&auto.entries instanceof Map&&auto.entries.size<=p.presentation.length,"Plan automatique absent, non confirmé ou incompatible.");
   const {w,h}=rasterSize(p.width,p.height);assert(auto.w===w&&auto.h===h,"Raster automatique incompatible.");
   for(const [i,e] of auto.entries){const r=e.region,o=e.pose;assert(Number.isInteger(i)&&i>=0&&i<p.presentation.length&&e.timestamp===p.presentation[i].timestamp&&e.signature?.length===720&&e.signature.every(Number.isFinite)&&r&&[r.x,r.y,r.w,r.h].every(Number.isFinite)&&r.x>=0&&r.y>=0&&r.w>0&&r.h>0&&r.x+r.w<=1&&r.y+r.h<=1&&r.w<=.55&&r.h<=.4&&o&&[o.open,o.width,o.weight,e.sourceOpen,e.strength].every(Number.isFinite)&&o.open>=0&&o.open<=1&&o.width>=.4&&o.width<=1.6&&o.weight>0&&o.weight<=1&&e.sourceOpen>=0&&e.sourceOpen<=1&&e.strength>=0&&e.strength<=.75,"Entrée automatique invalide.");}
   return auto.entries;
 }
 function makeCanvas(w,h){const c=typeof OffscreenCanvas==="function"?new OffscreenCanvas(w,h):document.createElement("canvas");c.width=w;c.height=h;return c;}
 async function scan(source,p,timeline,{decode,onProgress=()=>{},cancelled=()=>false,strength=.65}={}){
   assert(typeof decode==="function"&&timeline&&Math.abs(timeline.durationMs-p.seconds*1000)<200,"Analyse audio manquante ou non alignée.");
   const {w,h}=rasterSize(p.width,p.height),c=makeCanvas(w,h),ctx=c.getContext("2d",{willReadFrequently:true}),planner=new Planner(w,h),entries=new Map(),counts={},samples=[];
   await decode(p,source,async(f,i,s)=>{
     if(cancelled())throw Error("Analyse automatique interrompue.");ctx.drawImage(f,0,0,w,h);const data=ctx.getImageData(0,0,w,h).data,r=planner.update(data,s.pts/p.v.scale,timeline,{strength});
     counts[r.status]=(counts[r.status]||0)+1;
     if(r.status==="proposal"){entries.set(i,{...r,timestamp:s.timestamp});if(samples.length<3&&(!samples.length||i-samples.at(-1).index>=Math.max(1,Math.round(p.presentation.length/20))))samples.push({index:i,time:s.pts/p.v.scale,region:r.region,pose:r.pose,sourceOpen:r.sourceOpen,strength:r.strength,data:new Uint8Array(data)});}
     if(i%8===0||i===p.presentation.length-1){onProgress({done:i+1,total:p.presentation.length,proposed:entries.size});await new Promise(resolve=>setTimeout(resolve,0));}
   },{cancelled});
   return {version:1,frameCount:p.presentation.length,sourceWidth:p.width,sourceHeight:p.height,w,h,approved:false,entries,counts,samples};
 }
 const api={version:"1.0.0",rasterSize,luma,sceneDelta,descriptor,track,validRegion,aperture,audioPose,Planner,validatePlan,makeCanvas,scan};
 if(req)module.exports=api;else root.MeydenProAuto=Object.freeze(api);
})(globalThis);

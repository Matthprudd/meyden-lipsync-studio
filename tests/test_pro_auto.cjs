"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),A=require("../web/pro-auto"),W=require("../web/timed-lyrics"),V=require("../web/vision"),R=require("../web/render");
const w=160,h=160,face={x:40,y:25,w:80,h:90},mouth={x:65,y:87,w:30,h:16,evidence:35};
const region=V.normalize(mouth,w,h);
function frame(dx=0,dy=0,flat=false){
 const x=new Uint8Array(w*h*4);
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
  const u=i-dx,v=j-dy,k=(j*w+i)*4;const grid=(a,b)=>{let z=Math.imul(a+195,73856093)^Math.imul(b+251,19349663);z=Math.imul(z^(z>>>13),1274126177);return (z>>>24)&255;};const X=Math.floor(u/5),Y=Math.floor(v/5),fx=u/5-X,fy=v/5-Y;
  let p=flat?220:Math.round((grid(X,Y)*(1-fx)+grid(X+1,Y)*fx)*(1-fy)+(grid(X,Y+1)*(1-fx)+grid(X+1,Y+1)*fx)*fy);
  if(u>=mouth.x&&u<mouth.x+mouth.w&&v>=mouth.y&&v<mouth.y+mouth.h)p=v>=92&&v<=97&&u>=69&&u<=90?25:168;
  x[k]=x[k+1]=x[k+2]=p;x[k+3]=255;
 }return x;
}
function guide(n=200){return {hopMs:10,durationMs:n*10,offsetMs:0,frames:Array.from({length:n},()=>({key:"A",score:.7})),poses:Array.from({length:n},()=>({open:.95,width:1.2,weight:.65}))};}
test("Tracks translated upper-face texture and refuses a flat cut",()=>{
 const a=A.luma(frame(),w,h),b=A.luma(frame(3,2),w,h),f=V.normalize(face,w,h),r=A.track(a,b,w,h,f);
 assert.ok(r);assert.ok(Math.abs((r.face.x-f.x)*w-3)<=1);assert.ok(Math.abs((r.face.y-f.y)*h-2)<=1);assert.equal(A.track(a,A.luma(frame(0,0,true),w,h),w,h,f),null);
});
test("Audio requires a consistent stable viseme and valid score",()=>{
 const t=guide();assert.ok(A.audioPose(t,90));t.frames[8].key="KEEP";assert.equal(A.audioPose(t,90),null);t.frames[8].key="A";t.frames[9].score=.01;assert.equal(A.audioPose(t,90),null);
 assert.equal(A.audioPose(t,-10),null);
});
test("Planner acquires a single face, proposes a bounded mouth change, and rejects ambiguity",()=>{
 let multi=false;
 const p=new A.Planner(w,h,{detect:()=>({faces:multi?[face,{...face,x:1}]:[face],uncertain:false}),mouth:()=>mouth}),t=guide();
 assert.equal(p.update(frame(),0,t).status,"acquiring");
 assert.equal(p.update(frame(),.04,t).status,"acquiring");
 const r=p.update(frame(),.08,t);assert.equal(r.status,"proposal");assert.equal(r.signature.length,720);assert.ok(A.validRegion(r.region,V.normalize(face,w,h),w,h));
 multi=true;assert.equal(p.update(frame(),.24,t).status,"multiple-or-uncertain");
 assert.equal(p.update(frame(),.28,t).status,"multiple-or-uncertain");
});
test("Planner preserves uncertain audio, visually implausible mouths, and scene cuts",()=>{
 const p=new A.Planner(w,h,{detect:()=>({faces:[face],uncertain:false}),mouth:()=>mouth}),t=guide();
 t.frames.forEach(x=>x.score=0);
 p.update(frame(),0,t);p.update(frame(),.04,t);assert.equal(p.update(frame(),.08,t).status,"audio-uncertain");
 assert.ok(!A.validRegion({x:.1,y:.1,w:.2,h:.1},V.normalize(face,w,h),w,h));
 assert.equal(p.update(frame(0,0,true),.12,t).status,"acquiring");
});
test("Plan supports >240 frames but requires global confirmation and exact timestamp",()=>{
 const n=300,p={width:w,height:h,presentation:Array.from({length:n},(_,i)=>({timestamp:i*33333}))},entry={region,signature:R.signature(frame(),w,h,region),pose:{open:.9,width:1.2,weight:.65},sourceOpen:.2,strength:.65};
 const plan={version:1,frameCount:n,sourceWidth:w,sourceHeight:h,w,h,approved:false,entries:new Map(p.presentation.map((s,i)=>[i,{...entry,timestamp:s.timestamp}]))};
 assert.throws(()=>A.validatePlan(p,plan),/non confirmé/);plan.approved=true;assert.equal(A.validatePlan(p,plan).size,n);plan.entries.get(299).timestamp=1;assert.throws(()=>A.validatePlan(p,plan),/invalide/);
});
test("Timed French SRT/VTT generate bounded visemes, leaving gaps untouched",()=>{
 const text="WEBVTT\n\n00:00:00.200 --> 00:00:01.800\nMama tu chantes\n\n00:00:02.200 --> 00:00:03.400\nBonjour";
 const t=W.timeline(text,4000);
 assert.equal(t.cueCount,2);assert.ok(t.usable>100);assert.equal(t.poses[10].weight,0);assert.equal(t.poses[190].weight,0);assert.equal(t.poses[350].weight,0);
 assert.ok(t.frames.some(x=>x.key==="M"));assert.ok(t.frames.some(x=>x.key==="SH"));assert.ok(t.frames.some(x=>x.key==="Y"));
 assert.ok(t.frames.some(x=>A.audioPose(t,x.timeMs)));
});
test("Reject malformed, overlapping and out-of-range caption timing",()=>{
 assert.throws(()=>W.parse("Paroles non chronométrées",1000),/horodatage/);
 assert.throws(()=>W.parse("1\n00:00:00,000 --> 00:00:02,000\nBonjour",1000),/hors durée/);
 assert.throws(()=>W.parse("1\n00:00:00,000 --> 00:00:01,000\nBonjour\n\n2\n00:00:00,500 --> 00:00:01,500\nSalut",2000),/chevauchants/);
 const t=W.timeline("1\n00:00:00,000 --> 00:00:00,050\nBeaucoup de syllabes",1000);assert.equal(t.usable,0);assert.equal(t.shortCues,1);
});

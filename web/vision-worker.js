"use strict";
importScripts("./vision-model.js","./vision.js");
self.onmessage=({data})=>{
  const {id,kind,width,height,current,previous,region}=data;
  try{
    const pixels=new Uint8Array(current);
    const result=kind==="track"?MeydenVision.matchRegion(new Uint8Array(previous),pixels,width,height,region):MeydenVision.analyse(pixels,width,height);
    self.postMessage({id,result});
  }catch(e){self.postMessage({id,error:String(e?.message||e)});}
};

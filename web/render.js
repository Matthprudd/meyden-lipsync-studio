/* MEYDEN Render V1 — explicit frame plan, WebCodecs AVC and exact original AAC remux.
   No remote compute; no claim of pixel identity after a lossy video encode. */
"use strict";
(function(root){
 const M=typeof module!=="undefined"&&module.exports?require("./render-mp4.js"):root.MeydenRenderMP4;
 const L=typeof module!=="undefined"&&module.exports?require("./lipmotion.js"):root.MeydenLipMotion;
 const C=typeof module!=="undefined"&&module.exports?require("./compute.js"):root.MeydenCompute;
 const clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),sleep=ms=>new Promise(r=>setTimeout(r,ms));
 function signature(src,w,h,region){
   if(!(src instanceof Uint8Array||src instanceof Uint8ClampedArray)||src.length!==w*h*4)throw new Error("Signature image invalide.");
   const values=[];
   function grid(x,y,W,H,nx,ny){
     for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
       const cx=clamp(Math.round((x+(i+.5)*W/nx)*w),0,w-1),cy=clamp(Math.round((y+(j+.5)*H/ny)*h),0,h-1);
       let r=0,g=0,b=0,n=0;for(let yy=Math.max(0,cy-1);yy<=Math.min(h-1,cy+1);yy++)for(let xx=Math.max(0,cx-1);xx<=Math.min(w-1,cx+1);xx++){
          const k=(yy*w+xx)*4;r+=src[k];g+=src[k+1];b+=src[k+2];n++;
       }
       values.push(Math.round((.299*r+.587*g+.114*b)/n),Math.round((r-g)/n)+255,Math.round((b-g)/n)+255);
     }
   }
   grid(0,0,1,1,12,12);grid(region.x,region.y,region.w,region.h,12,8);return values;
 }
 function compareSignature(a,b){
   if(!Array.isArray(a)||!Array.isArray(b)||a.length!==720||a.length!==b.length||!a.every(Number.isFinite)||!b.every(Number.isFinite))return {passed:false,mean:Infinity,localMean:Infinity};
   let sum=0,local=0,max=0;for(let i=0;i<a.length;i++){const d=Math.abs(a[i]-b[i]);sum+=d;if(i>=432)local+=d;max=Math.max(max,d);}
   const mean=sum/a.length,localMean=local/(a.length-432);
   // Guard against the wrong decoded frame/scene; not a cryptographic identity check.
   return {passed:mean<=3.5&&localMean<=5&&max<=45,mean:+mean.toFixed(3),localMean:+localMean.toFixed(3),max};
 }
 function indexAt(p,time){
   if(!Number.isFinite(time)||time<0||time>=p.seconds+.00001)throw new RangeError("Instant hors vidéo.");
   const tick=time*p.media.scale;let lo=0,hi=p.presentation.length;
   // Time identifies the frame whose presentation interval contains it (floor).
   while(lo<hi){const mid=(lo+hi)>>1;if(p.presentation[mid].pts<=tick+.001)lo=mid+1;else hi=mid;}return Math.max(0,lo-1);
 }
 function planMap(p,plan){
   if(!Array.isArray(plan)||plan.length>240)throw new Error("Maximum 240 retouches d’images approuvées.");
   const map=new Map();
   for(const e of plan){
     if(e.approved!==true||e.width!==p.width||e.height!==p.height||!Array.isArray(e.signature)||e.signature.length!==720||!e.signature.every(Number.isFinite))throw new Error("Retouche non validée ou signature incompatible.");
     const r=e.region,o=e.pose;if(!r||![r.x,r.y,r.w,r.h].every(Number.isFinite)||r.x<0||r.y<0||r.w<=0||r.h<=0||r.x+r.w>1.000001||r.y+r.h>1.000001||r.w>.55||r.h>.4||
      !o||![o.open,o.width,o.weight,e.sourceOpen,e.strength].every(Number.isFinite)||o.open<0||o.open>1||o.width<.4||o.width>1.6||o.weight<0||o.weight>1||e.sourceOpen<0||e.sourceOpen>1||e.strength<0||e.strength>1)throw new Error("Paramètres de retouche invalides.");
     const i=indexAt(p,e.time);if(map.has(i))throw new Error("Deux retouches ciblent la même image. Retirez l’une d’elles.");
     map.set(i,e);
   }
   return map;
 }
 const bytes=x=>new Uint8Array(x instanceof ArrayBuffer?x:x.buffer,x.byteOffset||0,x.byteLength).slice();
 function timeout(p,ms,label){let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(label+" : délai dépassé.")),ms);})]).finally(()=>clearTimeout(timer));}
 function requireCodecs(){if(typeof root.VideoDecoder!=="function"||typeof root.VideoEncoder!=="function"||typeof root.VideoFrame!=="function"||typeof root.EncodedVideoChunk!=="function")throw new Error("WebCodecs vidéo indisponible sur cet appareil.");}
 function canvas(w,h){
   const c=typeof OffscreenCanvas==="function"?new OffscreenCanvas(w,h):document.createElement("canvas");c.width=w;c.height=h;return c;
 }
 async function configs(p){
   requireCodecs();
   const decoder={codec:p.codec,codedWidth:p.width,codedHeight:p.height,description:p.description};
   if(!(await root.VideoDecoder.isConfigSupported(decoder)).supported)throw new Error("Décodage AVC non pris en charge.");
   const bitrate=Math.max(700000,Math.min(8000000,Math.floor(100*1024*1024*8/p.seconds),Math.round(p.width*p.height*p.fps*.35)));
   const codecs=["avc1.420033","avc1.420028","avc1.42001f","avc1.4d4033","avc1.640033"];
   for(const codec of codecs){const encoder={codec,width:p.width,height:p.height,bitrate,framerate:p.fps,latencyMode:"realtime",avc:{format:"avc"}};
    try{if((await root.VideoEncoder.isConfigSupported(encoder)).supported)return {decoder,encoder};}catch{}}
   throw new Error("Encodage AVC/H.264 non disponible. L’audio exact interdit un remplacement WebM silencieux.");
 }
 function inputChunk(p,s){return new root.EncodedVideoChunk({type:s.key?"key":"delta",timestamp:s.timestamp,duration:Math.round(s.duration*1e6/p.media.scale),data:p.a.subarray(s.offset,s.offset+s.size)});}
 async function firstFrame(p){
   requireCodecs();let frame=null,error=null;
   const dec=new root.VideoDecoder({output:f=>{if(!frame)frame=f;else f.close();},error:e=>error=e});
   try{dec.configure({codec:p.codec,codedWidth:p.width,codedHeight:p.height,description:p.description});dec.decode(inputChunk(p,p.samples[0]));await timeout(dec.flush(),10000,"Décodage de l’image témoin");
    if(error||!frame)throw error||new Error("Aucune image témoin.");const c=canvas(p.width,p.height),ctx=c.getContext("2d",{willReadFrequently:true});ctx.drawImage(frame,0,0);return ctx.getImageData(0,0,p.width,p.height).data;
   }finally{frame?.close();if(dec.state!=="closed")dec.close();}
 }
 async function render(input,plan,{allowReencode=false,onProgress=()=>{},cancelled=()=>false}={}){
   const p=M.parse(input),map=planMap(p,plan),active=[...map.values()].some(e=>e.pose.weight>0&&e.strength>0);
   if(!active){return {bytes:p.a.slice(),frames:p.presentation.length,framesEdited:0,framesSkipped:map.size,changedInside:0,changedOutside:0,audioPackets:p.audio.metadata.packets,audioExact:true,width:p.width,height:p.height,seconds:p.seconds,originalExact:true,warning:"Aucune retouche ; fichier original copié octet par octet."};}
   if(!allowReencode)throw new Error("Le réencodage vidéo peut changer des pixels hors masque. Autorisation explicite requise.");
   const config=await configs(p),engine=new C.Compute(),pending=new Map(),encoded=[];let error=null,description=null,index=0,videoBytes=0,framesEdited=0,framesSkipped=0,changedInside=0,changedOutside=0,checkedOutside=0;
   const c=canvas(p.width,p.height),ctx=c.getContext("2d",{willReadFrequently:true});
   let decoder,encoder;const fail=e=>{error=e instanceof Error?e:new Error(String(e));};
   const check=()=>{if(cancelled())throw new Error("Rendu interrompu.");if(error)throw error;};
   try{
     encoder=new root.VideoEncoder({output:(chunk,meta)=>{
       try{
         if(error)return;
         if(meta?.decoderConfig?.description){const d=bytes(meta.decoderConfig.description);if(description&&!(description.length===d.length&&description.every((v,i)=>v===d[i])))throw new Error("Configuration AVC changée pendant l’encodage.");description=d;}
         const e=p.presentation[encoded.length];if(!e||e.timestamp!==chunk.timestamp)throw new Error("Encodeur AVC a réordonné les images ou modifié les timestamps.");
         const b=new Uint8Array(chunk.byteLength);chunk.copyTo(b);videoBytes+=b.length;if(videoBytes+p.audio.metadata.rawBytes>M.MAX_BYTES)throw new Error("Vidéo encodée supérieure à 128 Mo.");
         encoded.push({timestamp:chunk.timestamp,key:chunk.type==="key",bytes:b});
       }catch(e){fail(e);}
     },error:fail});
     decoder=new root.VideoDecoder({output:f=>{
       if(error){f.close();return;}
       if(pending.has(f.timestamp)||pending.size>=40){f.close();fail(new Error("Décodage hors ordre ou mémoire tampon excessive."));return;}pending.set(f.timestamp,f);
     },error:fail});
     encoder.configure(config.encoder);decoder.configure(config.decoder);
     async function drain(){
       check();
       while(index<p.presentation.length&&pending.has(p.presentation[index].timestamp)){
         check();const s=p.presentation[index],f=pending.get(s.timestamp);pending.delete(s.timestamp);let prepared=null;
         try{
           if(f.displayWidth!==p.width||f.displayHeight!==p.height)throw new Error("Dimensions décodées différentes de la source.");
           // A uniform canvas path prevents switching between decoded YUV and edited RGB
           // frames, which can change the encoder AVC configuration midstream.
           ctx.drawImage(f,0,0);
           const e=map.get(index);
           if(e&&e.pose.weight>0&&e.strength>0){
             const original=ctx.getImageData(0,0,p.width,p.height);
             const guard=compareSignature(e.signature,signature(original.data,p.width,p.height,e.region));
             if(!guard.passed)framesSkipped++;
             else{
               const r=await L.render(original.data,p.width,p.height,e.region,e.pose,{sourceOpen:e.sourceOpen,strength:e.strength,approved:true},engine);
               if(!r.audit.passed||r.audit.outsideChanged)throw new Error("Audit RGBA hors masque échoué.");
               checkedOutside+=r.audit.outside;changedInside+=r.audit.insideChanged;changedOutside+=r.audit.outsideChanged;
               if(r.audit.insideChanged){ctx.putImageData(new ImageData(new Uint8ClampedArray(r.output),p.width,p.height),0,0);
                 framesEdited++;}
               else framesSkipped++;
             }
           }else if(e)framesSkipped++;
           let wait=0;while(encoder.encodeQueueSize>8){check();if(++wait>2000)throw new Error("Encodeur bloqué.");await sleep(5);}
           prepared=new root.VideoFrame(c,{timestamp:s.timestamp,duration:Math.round(s.duration*1e6/p.media.scale)});
           encoder.encode(prepared,{keyFrame:index===0||index%Math.max(1,Math.round(p.fps*2))===0});index++;
           if(index%10===0||index===p.presentation.length)onProgress({done:index,total:p.presentation.length,edited:framesEdited,skipped:framesSkipped});
         }finally{prepared?.close();f.close();}
       }
     }
     for(let i=0;i<p.samples.length;i++){
       check();decoder.decode(inputChunk(p,p.samples[i]));
       if(i%4===0)await sleep(0);
       await drain();
       let waits=0;while(decoder.decodeQueueSize>10||pending.size>20){
         check();await sleep(4);await drain();if(++waits>3000)throw new Error("Décodeur bloqué ou chronologie non compatible.");
       }
     }
     await timeout(decoder.flush(),30000,"Finalisation du décodage");await drain();check();
     if(index!==p.presentation.length||pending.size)throw new Error("Nombre d’images décodées différent de la source.");
     await timeout(encoder.flush(),30000,"Finalisation de l’encodage");check();
     if(!framesEdited)return {bytes:p.a.slice(),frames:p.presentation.length,framesEdited:0,framesSkipped,changedInside,changedOutside,checkedOutside,audioPackets:p.audio.metadata.packets,audioExact:true,width:p.width,height:p.height,seconds:p.seconds,originalExact:true,warning:"Toutes les retouches ont été protégées ou refusées ; original copié."};
     const result=M.mux(p,encoded,description);
     let postEncodeSample=null;
     try{
       const original=await firstFrame(p),final=await firstFrame(M.parse(result.bytes)),e=map.get(0);
       const mask=e?L.prepare(original,p.width,p.height,e.region,e.pose,{sourceOpen:e.sourceOpen,strength:e.strength,approved:true}).mask:new Uint8Array(p.width*p.height);
       const audit=L.audit(original,final,mask);postEncodeSample={frame:0,outside:audit.outside,outsideChanged:audit.outsideChanged,note:"Diagnostic de la première image décodée uniquement."};
     }catch(e){postEncodeSample={error:String(e.message||e)};}
     return {...result,postEncodeSample,framesEdited,framesSkipped,changedInside,changedOutside,checkedOutside,originalExact:false,codec:config.encoder.codec,bitrate:config.encoder.bitrate,warning:"Audio AAC identique. Identité RGBA hors masque vérifiée avant encodage uniquement. Le H.264 réencodé peut modifier d’autres pixels."};
   }finally{for(const f of pending.values())f.close();pending.clear();if(decoder&&decoder.state!=="closed")decoder.close();if(encoder&&encoder.state!=="closed")encoder.close();engine.close();}
 }
 async function selfTest(input,onProgress=()=>{},cancelled=()=>false){
   const p=M.parse(input);
   // A separate remux-only control uses an AVC fixture with no reordered frames.
   if(p.samples.some((s,i)=>s!==p.presentation[i]))throw new Error("Fixture avec réordonnancement inattendu.");
   const mux=M.mux(p,p.samples.map(s=>({timestamp:s.timestamp,key:s.key,bytes:p.a.slice(s.offset,s.offset+s.size)})),p.description);
   const base={muxPassed:mux.audioExact,frames:mux.frames,audioPackets:mux.audioPackets};
   try{
     const region={x:.24,y:.30,w:.52,h:.4},src=await firstFrame(p);
     const plan=[{time:0,approved:true,width:p.width,height:p.height,region,signature:signature(src,p.width,p.height,region),pose:{open:.9,width:1.2,weight:1},sourceOpen:.2,strength:1}];
     const result=await render(input,plan,{allowReencode:true,onProgress,cancelled});
     return {...base,muxResult:mux,result,codecPassed:result.framesEdited===1&&result.changedOutside===0&&result.audioExact&&!result.originalExact};
   }catch(e){return {...base,muxResult:mux,codecPassed:false,codecError:String(e.message||e),result:null};}
 }
 const api={version:"1.0.0",signature,compareSignature,indexAt,planMap,configs,firstFrame,render,selfTest};
 if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.MeydenRender=Object.freeze(api);
})(globalThis);

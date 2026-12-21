/* MEYDEN Compute 1.0 — local, deterministic RGBA compositing.
   No network, external models, or paid service. Not a lip-sync model.
   WebGPU, original WebAssembly integer kernel, and JS CPU fallback. */
"use strict";
(function(root){
 const VERSION="1.0.0", MAX_PIXELS=2073600, WORKGROUP=64;
 const WASM_BYTES=new Uint8Array([0,97,115,109,1,0,0,0,1,9,1,96,5,127,127,127,127,127,0,3,2,1,0,5,3,1,0,1,7,18,2,6,109,101,109,111,114,121,2,0,5,98,108,101,110,100,0,0,10,87,1,85,1,2,127,2,64,3,64,32,5,32,4,65,2,116,79,13,1,32,2,32,5,65,2,118,106,45,0,0,33,6,32,3,32,5,106,32,0,32,5,106,45,0,0,65,255,1,32,6,107,108,32,1,32,5,106,45,0,0,32,6,108,106,65,255,0,106,65,255,1,110,58,0,0,32,5,65,1,106,33,5,12,0,11,11,11]);
 const WGSL=`
 @group(0) @binding(0) var<storage,read> source: array<u32>;
 @group(0) @binding(1) var<storage,read> edited: array<u32>;
 @group(0) @binding(2) var<storage,read> masks: array<u32>;
 @group(0) @binding(3) var<storage,read_write> result: array<u32>;
 fn channel(s:u32,e:u32,a:u32)->u32 {return (s*(255u-a)+e*a+127u)/255u;}
 @compute @workgroup_size(64)
 fn main(@builtin(global_invocation_id) id:vec3<u32>){
   let i=id.x;
   if(i>=arrayLength(&result)){return;}
   let a=masks[i]; let s=source[i];let e=edited[i];
   if(a==0u){result[i]=s;return;}
   if(a==255u){result[i]=e;return;}
   var v=0u;
   for(var shift=0u;shift<32u;shift=shift+8u){
      v=v|(channel((s>>shift)&255u,(e>>shift)&255u,a)<<shift);
   }
   result[i]=v;
 }`;
 const err=e=>String(e?.message||e);
 const byteArray=x=>x instanceof Uint8Array||x instanceof Uint8ClampedArray;
 function validate(s,e,m){
   if(!byteArray(s)||!byteArray(e)||!byteArray(m)||s.length!==e.length||s.length!==m.length*4||!m.length)
     throw new TypeError("Entrées requises : deux images RGBA et un masque d'un octet par pixel.");
   if(m.length>MAX_PIXELS)throw new RangeError("Limite par lot : 2 073 600 pixels (traiter les images par tuiles).");
 }
 function blendCPU(s,e,m){
   validate(s,e,m);const out=new Uint8Array(s.length);
   for(let i=0,k=0;i<m.length;i++,k+=4){
     const a=m[i];for(let c=0;c<4;c++)out[k+c]=Math.floor((s[k+c]*(255-a)+e[k+c]*a+127)/255);
   }return out;
 }
 function pack(bytes){
   const result=new Uint32Array(bytes.length/4);
   for(let i=0,j=0;i<result.length;i++,j+=4)
     result[i]=(bytes[j]|bytes[j+1]<<8|bytes[j+2]<<16|bytes[j+3]<<24)>>>0;
   return result;
 }
 function unpack(words){
   const out=new Uint8Array(words.length*4);
   for(let i=0,j=0;i<words.length;i++,j+=4){let x=words[i];out[j]=x&255;out[j+1]=(x>>>8)&255;out[j+2]=(x>>>16)&255;out[j+3]=x>>>24;}
   return out;
 }
 function pattern(w,h){
   if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<4||h<4||w*h>MAX_PIXELS)throw new RangeError("Dimensions de test invalides.");
   const src=new Uint8Array(w*h*4),edit=new Uint8Array(src.length),mask=new Uint8Array(w*h);
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=y*w+x,k=i*4,grid=((x>>5)+(y>>5))%2;
      src[k]=grid?66:38;src[k+1]=grid?90:57;src[k+2]=grid?114:75;src[k+3]=255;
      edit[k]=255;edit[k+1]=111+(x%49);edit[k+2]=38;edit[k+3]=255;
      const distance=Math.hypot((x-w/2)/(w*.31),(y-h/2)/(h*.17));
      mask[i]=Math.round(Math.max(0,Math.min(1,(1-distance)*5))*255);
   }return {src,edit,mask,w,h};
 }
 function verify(s,e,m,actual){
   const expected=blendCPU(s,e,m);let mismatches=0,outside=0,outsideChanged=0,insideChanged=0;
   if(!byteArray(actual)||actual.length!==expected.length)throw new Error("Sortie de calcul invalide.");
   for(let i=0,k=0;i<m.length;i++,k+=4){
     let changed=false,bad=false;
     for(let c=0;c<4;c++){if(actual[k+c]!==expected[k+c])bad=true;if(actual[k+c]!==s[k+c])changed=true;}
     if(bad)mismatches++; if(m[i]===0){outside++;if(changed)outsideChanged++;}else if(changed)insideChanged++;
   }return {mismatches,outside,outsideChanged,insideChanged,passed:mismatches===0&&outsideChanged===0};
 }
 class Compute {
   constructor(){this.device=null;this.adapter=null;this.pipeline=null;this.wasm=null;this.queue=Promise.resolve();}
   capabilities(){
     const n=root.navigator||{};
     return {webgpu:!!n.gpu,wasm:typeof root.WebAssembly==="object",webcodecs:typeof root.VideoDecoder==="function"&&typeof root.VideoEncoder==="function",secure:!!root.isSecureContext,
       cpuThreads:Number.isFinite(n.hardwareConcurrency)?n.hardwareConcurrency:null,
       ramGB:Number.isFinite(n.deviceMemory)?n.deviceMemory:null};
   }
   async videoSupport(){
     if(typeof root.VideoDecoder!=="function"||typeof root.VideoEncoder!=="function")return {decode:false,encode:false};
     const cfg={codec:"avc1.42001f",codedWidth:576,codedHeight:1024};
     const dec=await root.VideoDecoder.isConfigSupported(cfg).then(r=>r.supported).catch(()=>false);
     const enc=await root.VideoEncoder.isConfigSupported({codec:cfg.codec,width:576,height:1024,bitrate:3000000,framerate:30}).then(r=>r.supported).catch(()=>false);
     return {decode:dec,encode:enc};
   }
   async initGPU(){
     if(this.device&&this.pipeline)return;
     const gpu=root.navigator?.gpu;if(!gpu)throw new Error("WebGPU indisponible dans ce navigateur.");
     const adapter=await gpu.requestAdapter({powerPreference:"high-performance"});
     if(!adapter)throw new Error("Aucun adaptateur WebGPU accessible.");
     const device=await adapter.requestDevice();this.device=device;this.adapter=adapter;
     device.lost.then(()=>{if(this.device===device){this.device=null;this.pipeline=null;this.adapter=null;}});
     try{
       const shader=device.createShaderModule({code:WGSL,label:"MEYDEN RGBA mask v1"});
       if(shader.getCompilationInfo){const info=await shader.getCompilationInfo();const errors=info.messages.filter(m=>m.type==="error");if(errors.length)throw new Error(errors.map(m=>m.message).join("; "));}
       this.pipeline=await device.createComputePipelineAsync({layout:"auto",compute:{module:shader,entryPoint:"main"}});
       if(this.device!==device)throw new Error("Adaptateur perdu pendant l'initialisation.");
     }catch(e){if(this.device===device){this.device=null;this.adapter=null;this.pipeline=null;}device.destroy();throw e;}
   }
   gpuInfo(){
     if(!this.adapter||!this.device)return null;
     const info=this.adapter.info||{};
     return {description:[info.vendor,info.architecture,info.description].filter(Boolean).join(" · ")||"Adaptateur non identifié",
       fallback:typeof info.isFallbackAdapter==="boolean"?info.isFallbackAdapter:typeof this.adapter.isFallbackAdapter==="boolean"?this.adapter.isFallbackAdapter:null,
       maxBufferMB:Math.floor(this.device.limits.maxBufferSize/1048576),
       maxStorageMB:Math.floor(this.device.limits.maxStorageBufferBindingSize/1048576)};
   }
   async gpuBlend(s,e,m){
     await this.initGPU();const d=this.device,p=this.pipeline;
     const U=root.GPUBufferUsage;const M=root.GPUMapMode;
     const max=Math.min(MAX_PIXELS,Math.floor(d.limits.maxStorageBufferBindingSize/4),Math.floor(d.limits.maxBufferSize/4),d.limits.maxComputeWorkgroupsPerDimension*WORKGROUP);
     if(max<1)throw new Error("Limites WebGPU insuffisantes.");
     const out=new Uint8Array(s.length);
     for(let offset=0;offset<m.length;offset+=max){
       const end=Math.min(offset+max,m.length),count=end-offset,size=count*4,buffers=[];
       const buffer=(usage)=>{const b=d.createBuffer({size,usage});buffers.push(b);return b;};
       try{
         const sb=buffer(U.STORAGE|U.COPY_DST),eb=buffer(U.STORAGE|U.COPY_DST),mb=buffer(U.STORAGE|U.COPY_DST),ob=buffer(U.STORAGE|U.COPY_SRC),rb=buffer(U.COPY_DST|U.MAP_READ);
         d.queue.writeBuffer(sb,0,pack(s.subarray(offset*4,end*4)));d.queue.writeBuffer(eb,0,pack(e.subarray(offset*4,end*4)));
         d.queue.writeBuffer(mb,0,Uint32Array.from(m.subarray(offset,end)));
         const bind=d.createBindGroup({layout:p.getBindGroupLayout(0),entries:[sb,eb,mb,ob].map((b,binding)=>({binding,resource:{buffer:b}}))});
         const encoder=d.createCommandEncoder(),pass=encoder.beginComputePass();
         pass.setPipeline(p);pass.setBindGroup(0,bind);pass.dispatchWorkgroups(Math.ceil(count/WORKGROUP));pass.end();
         encoder.copyBufferToBuffer(ob,0,rb,0,size);d.queue.submit([encoder.finish()]);
         await rb.mapAsync(M.READ);out.set(unpack(new Uint32Array(rb.getMappedRange())),offset*4);rb.unmap();
       }finally{for(const b of buffers)b.destroy();}
     }return out;
   }
   async wasmBlend(s,e,m){
     if(!this.wasm){const {instance}=await WebAssembly.instantiate(WASM_BYTES);this.wasm=instance.exports;}
     const {memory,blend}=this.wasm,bytes=s.length,outOffset=bytes*2+m.length,needed=outOffset+bytes;
     if(memory.buffer.byteLength<needed)memory.grow(Math.ceil((needed-memory.buffer.byteLength)/65536));
     const data=new Uint8Array(memory.buffer);
     data.set(s,0);data.set(e,bytes);data.set(m,bytes*2);
     blend(0,bytes,bytes*2,outOffset,m.length);
     return data.slice(outOffset,outOffset+bytes);
   }
   /** Results are tagged by the backend actually used. Never silently relabel CPU as GPU. */
   blend(s,e,m,{backend="auto",check=false}={}){
     validate(s,e,m);
     if(!["auto","webgpu","wasm","cpu"].includes(backend))throw new TypeError("Moteur inconnu.");
     const task=async()=>{
       const failures=[];
       for(const candidate of backend==="auto"?["webgpu","wasm","cpu"]:[backend]){
         try{
           const t=performance.now();
           const output=candidate==="webgpu"?await this.gpuBlend(s,e,m):candidate==="wasm"?await this.wasmBlend(s,e,m):blendCPU(s,e,m);
           const ms=performance.now()-t;
           const verification=check?verify(s,e,m,output):null;
           if(verification&&!verification.passed)throw new Error("Le résultat diverge du calcul de référence.");
           return {output,backend:candidate,ms,verification,failures,gpu:candidate==="webgpu"?this.gpuInfo():null};
         }catch(e){failures.push({backend:candidate,reason:err(e)});}
       }
       throw new Error(failures.map(f=>f.backend+": "+f.reason).join(" | "));
     };
     // GPU and WASM memory are shared only within this engine instance; serialize jobs.
     const pending=this.queue.then(task,task);this.queue=pending.catch(()=>{});return pending;
   }
   async selfTest({width=576,height=1024,backend="auto"}={}){
     const frame=pattern(width,height);
     const result=await this.blend(frame.src,frame.edit,frame.mask,{backend,check:true});
     if(!result.verification.insideChanged)throw new Error("Le test n'a modifié aucun pixel sous le masque.");
     return {...result,frame,capabilities:this.capabilities(),video:await this.videoSupport()};
   }
   close(){if(this.device){this.device.destroy();this.device=null;this.pipeline=null;this.adapter=null;}this.wasm=null;}
 }
 const api={version:VERSION,MAX_PIXELS,Compute,blendCPU,pattern,verify};
 if(typeof module!=="undefined"&&module.exports)module.exports=api;
 else root.MeydenCompute=Object.freeze(api);
})(globalThis);

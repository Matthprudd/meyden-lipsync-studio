import "./audio.js";
import "./phonetics.js";
import "./neural-voice.js";
import * as ort from "./vendor/ort/ort.webgpu.min.mjs";
const M=globalThis.MeydenNeuralVoice,A=globalThis.MeydenAudio,P=globalThis.MeydenPhonetics;
ort.env.wasm.wasmPaths=new URL("./vendor/ort/",import.meta.url).href;
ort.env.wasm.numThreads=1;
ort.env.wasm.proxy=false;
const progress=(phase,done=0,total=1)=>postMessage({type:"progress",phase,done,total});
async function loadModel(local){
 if(local){if(local.size!==M.MODEL.bytes)throw Error("Taille du modèle local incorrecte.");progress("vérification du fichier",0,1);return M.verifyModel(await local.arrayBuffer());}
 progress("téléchargement du modèle 166 Mo",0,M.MODEL.bytes);
 const resp=await fetch(M.MODEL.url,{credentials:"omit",referrerPolicy:"no-referrer"});
 if(!resp.ok||!resp.body)throw Error("Téléchargement du modèle indisponible. Importez le fichier ONNX vérifié.");
 const bytes=new Uint8Array(M.MODEL.bytes),reader=resp.body.getReader();let pos=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;if(pos+value.length>bytes.length)throw Error("Modèle trop volumineux.");bytes.set(value,pos);pos+=value.length;progress("téléchargement du modèle",pos,bytes.length);}}finally{await reader.cancel().catch(()=>{});}
 if(pos!==bytes.length)throw Error("Téléchargement incomplet.");
 progress("vérification SHA-256",0,1);return M.verifyModel(bytes.buffer);
}
self.onmessage=async({data})=>{
 let session;
 try{
  const model=await loadModel(data.model);
  const providers=data.backend==="wasm"?["wasm"]:navigator.gpu?["webgpu","wasm"]:["wasm"];
  let result,actual,last;
  for(const ep of providers){
   try{
    progress("initialisation "+ep,0,1);
    session=await ort.InferenceSession.create(model,{executionProviders:ep==="webgpu"?["webgpu","wasm"]:["wasm"],graphOptimizationLevel:"all"});
    if(!session.inputNames.includes("mix")||!session.outputNames.includes("stems"))throw Error("Interface ONNX incompatible.");
    result=await M.separate(data.left,data.right,async(chunk,n)=>{
      const input=new ort.Tensor("float32",chunk,[1,2,n]);
      const outputs=await session.run({mix:input});
      const stem=outputs.stems;
      if(stem.dims.join(",")!==[1,4,2,n].join(","))throw Error("Dimensions de sortie ONNX incorrectes.");
      const values=Float32Array.from(stem.data);for(const t of Object.values(outputs))t.dispose?.();input.dispose?.();return values;
    },{onProgress:p=>postMessage({type:"progress",...p})});
    actual=ep==="webgpu"?"WebGPU demandé (repli WASM par opérateur possible)":"WASM";
    break;
   }catch(e){last=e;progress("échec "+ep+" ; "+(ep==="webgpu"?"repli WASM":"arrêt"),0,1);}
   finally{if(session){await session.release().catch(()=>{});session=null;}}
  }
  if(!result)throw Error("Inférence ONNX impossible sur cet appareil : "+(last?.message||"mémoire ou opérateurs incompatibles"));
  progress("analyse phonétique",0,1);
  // Use 16 kHz only after inference; original AAC is not touched.
  const voice=A.resample(result.voice,M.RATE,16000),backing=A.resample(result.backing,M.RATE,16000);
  const timeline=P.timeline(A.analyse(voice,16000));
  const accepted=timeline.frames.filter((f,i)=>f.score>=.15&&timeline.poses[i].weight>0).length;
  postMessage({type:"done",result:{voice,backing,sampleRate:16000,timeline,accepted,total:timeline.frames.length,metrics:{...result.metrics,backend:actual}}},[voice.buffer,backing.buffer]);
 }catch(e){postMessage({type:"error",error:e?.message||String(e)});}
};

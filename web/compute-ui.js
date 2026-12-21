"use strict";
(() => {
 const $=id=>document.getElementById(id);
 const engine=new MeydenCompute.Compute();
 const names={webgpu:"WebGPU",wasm:"WebAssembly · CPU",cpu:"JavaScript · CPU",auto:"Automatique"};
 const number=n=>n.toLocaleString("fr-CA");
 const caps=engine.capabilities();
 const yes=v=>v?"Disponible":"Non disponible";
 $("computeWebGPU").textContent=yes(caps.webgpu);
 $("computeWasm").textContent=yes(caps.wasm);
 $("computeCodec").textContent=caps.webcodecs?"API détectée":"API non disponible";
 $("computeThreads").textContent=caps.cpuThreads?number(caps.cpuThreads):"Non communiqué";
 $("computeBackend").querySelector('[value="webgpu"]').disabled=!caps.webgpu;
 $("computeBackend").querySelector('[value="wasm"]').disabled=!caps.wasm;
 function paint(canvas,bytes,w,h){
   canvas.width=w;canvas.height=h;const ctx=canvas.getContext("2d");
   ctx.putImageData(new ImageData(new Uint8ClampedArray(bytes),w,h),0,0);
 }
 const {src,w,h}=MeydenCompute.pattern(288,512);
 paint($("computeBefore"),src,w,h);
 $("computeAfter").hidden=true;
 $("computeRun").addEventListener("click",async()=>{
   $("computeRun").disabled=true;$("computeBackend").disabled=true;
   $("computeState").textContent="Test en cours";$("computeState").className="compute-state running";
   $("computeMessage").textContent="Calcul sur cet appareil uniquement…";
   $("computeReport").hidden=true;$("computeAfter").hidden=true;$("computePlaceholder").hidden=false;
   try{
     const requested=$("computeBackend").value;
     // Démonstration autonome sur une image synthétique de la résolution du clip de référence.
     // Elle ne charge ni n'altère le fichier vidéo de l'utilisateur.
     const r=await engine.selfTest({backend:requested,width:576,height:1024});
     const v=r.verification;
     $("computeActual").textContent=names[r.backend]+(r.gpu?.fallback===true?" (logiciel)":"");
     $("computeMs").textContent=r.ms.toFixed(1).replace(".",",")+" ms";
     $("computePixels").textContent=number(r.frame.mask.length);
     $("computeOutside").textContent=number(v.outside-v.outsideChanged)+" / "+number(v.outside);
     $("computeChanged").textContent=number(v.insideChanged);
     $("computeErrorCount").textContent=number(v.mismatches);
     $("computeCodec").textContent=(r.video.decode?"Décodage H.264 : oui":"Décodage H.264 : non confirmé")+" / "+(r.video.encode?"Encodage H.264 : oui":"Encodage H.264 : non confirmé");
     $("computeAdapter").textContent=r.gpu?r.gpu.description+(r.gpu.fallback===true?" · adaptateur logiciel":r.gpu.fallback===false?" · adaptateur non signalé comme logiciel":" · type matériel non confirmé")+", tampon max. "+number(r.gpu.maxBufferMB)+" Mo":"Calcul processeur sur cet appareil.";
     $("computeFallback").textContent=r.failures.map(f=>names[f.backend]+": "+f.reason).join("\n");$("computeFallback").hidden=!r.failures.length;
     paint($("computeBefore"),r.frame.src,r.frame.w,r.frame.h);
     paint($("computeAfter"),r.output,r.frame.w,r.frame.h);
     $("computePlaceholder").hidden=true;$("computeAfter").hidden=false;
     $("computeReport").hidden=false;$("computeState").textContent="Calcul validé";$("computeState").className="compute-state verified";
     $("computeMessage").textContent="Test réussi : recomposition correcte et aucun pixel modifié hors du masque. Ce test ne synchronise pas encore la voix et les lèvres.";
   }catch(e){
     $("computeState").textContent="Test non validé";$("computeState").className="compute-state failed";
     $("computeMessage").textContent=String(e?.message||e)+". Essayez le mode automatique ou le moteur CPU.";
   }finally{$("computeRun").disabled=false;$("computeBackend").disabled=false}
 });
})();

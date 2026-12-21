"use strict";
(()=>{
 const $=id=>document.getElementById(id),L=MeydenLipMotion,P=MeydenPhonetics,C=MeydenCompute;
 const engine=new C.Compute(),before=$("lipBefore"),after=$("lipAfter");
 let source=null,approved=null,timeline=null,fixture=null,busy=false,generation=0,output=null,lastEntry=null;
 const status=s=>$("lipState").textContent=s;
 const message=(s,kind="")=>{$("lipMessage").textContent=s;$("lipMessage").className="audio-message"+(kind?" "+kind:"");};
 const targetData=()=>fixture||approved;
 function poseAt(){
   if(!approved||!timeline||timeline.info?.fixture)return null;
   const t=approved.time*1000,r=timeline.timeline,i=Math.floor((t-r.offsetMs)/r.hopMs);
   const p=r.poses[i];return p&&p.weight>0?{...p}:null;
 }
 function describe(){
   const p=poseAt();$("lipAutoPose").disabled=busy||!p||!!fixture;
   $("lipTimelineState").textContent=p?"Pose proposée à cette image : "+P.shapes[p.viseme].label+". Vérifiez-la avant de l’appliquer.":"Aucune pose phonétique retenue pour cette image. Choisissez une forme manuelle.";
 }
 function controls(){
   $("lipPreview").disabled=!targetData()||busy;$("lipSelfTest").disabled=busy;$("lipResume").disabled=!approved||!fixture||busy;
   $("lipSave").disabled=!output||busy;$("lipPlan").disabled=!lastEntry||busy;$("lipTarget").disabled=busy;$("lipSourceOpen").disabled=busy;$("lipStrength").disabled=busy;
   $("lipSourceValue").textContent=Math.round(Number($("lipSourceOpen").value)*100)+" %";$("lipStrengthValue").textContent=Math.round(Number($("lipStrength").value)*100)+" %";describe();
 }
 function draw(canvas,bytes,w,h){canvas.width=w;canvas.height=h;canvas.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(bytes),w,h),0,0);}
 function invalidate(msg=""){
   generation++;busy=false;output=null;lastEntry=null;$("lipStats").hidden=true;$("lipAfterEmpty").hidden=false;after.hidden=true;
   const f=targetData();
   if(f){draw(before,f.src,f.w,f.h);before.hidden=false;$("lipBeforeEmpty").hidden=true;status(f.fixture?"Image synthétique":"Image validée");$("lipFrameInfo").textContent=f.fixture?"Image synthétique · "+f.w+" × "+f.h:f.sourceName+" · "+f.time.toFixed(3)+" s · "+f.w+" × "+f.h+" pixels natifs";}
   else{before.hidden=true;$("lipBeforeEmpty").hidden=false;status("Aucune image validée");$("lipFrameInfo").textContent="Sélection et validation dans MEYDEN Vision.";}
   message(msg|| (f?"Choisissez l’ouverture actuelle et la forme cible. La déformation utilise uniquement la texture présente.":"Validez la zone exacte de la bouche dans MEYDEN Vision, ou lancez l’autotest synthétique."));controls();
 }
 function setRegion(d){
   if(!d||d.unsupported){approved=null;if(!fixture)invalidate(d?.unsupported?"Cette image dépasse la limite de 2 073 600 pixels natifs. Pas de redimensionnement silencieux.":"");return;}
   approved={src:d.image.data,w:d.image.width,h:d.image.height,region:d.region,time:d.time,approved:d.approved===true,sourceName:d.sourceName,fixture:false};
   fixture=null;$("lipSourceOpen").value=.35;$("lipStrength").value=.65;invalidate();
 }
 window.addEventListener("meyden:source",e=>{source=e.detail.file;approved=null;timeline=null;fixture=null;invalidate();});
 window.addEventListener("meyden:vision-region",e=>setRegion(e.detail));
 window.addEventListener("meyden:phonetics",e=>{timeline=e.detail;controls();});
 for(const [key,shape] of Object.entries(P.shapes)){if(!shape.weight&&key!=="KEEP")continue;const opt=document.createElement("option");opt.value=key;opt.textContent=shape.label;$("lipTarget").append(opt);}
 $("lipTarget").value="A";
 function show(r,f){
   output=r;draw(after,r.output,f.w,f.h);after.hidden=false;$("lipAfterEmpty").hidden=true;$("lipStats").hidden=false;
   $("lipBackend").textContent={webgpu:"WebGPU",wasm:"WebAssembly",cpu:"JavaScript CPU",preserve:"Conservation"}[r.backend]||r.backend;
   $("lipOutside").textContent=r.audit.outside.toLocaleString("fr-CA");
   $("lipChangedOutside").textContent=r.audit.outsideChanged.toLocaleString("fr-CA");
   $("lipChangedInside").textContent=r.audit.insideChanged.toLocaleString("fr-CA");
   $("lipAlpha").textContent=r.audit.alphaChanged.toLocaleString("fr-CA");
   $("lipScales").textContent=r.scaleX.toFixed(2)+" × "+r.scaleY.toFixed(2);
   status(r.reason==="warp"?"Prévisualisation vérifiée":"Original conservé");
   message(r.reason==="warp"?"Contrôle réussi : aucun pixel RGBA modifié hors du masque. Vérifiez visuellement le résultat dans les lèvres. Il s’agit d’une déformation de texture, pas d’une reconstruction neuronale.":"Aucune retouche : zone protégée, pose neutre ou intensité nulle.","ok");
 }
 async function preview(pose){
   const f=targetData();if(!f||busy)return;
   const g=generation;busy=true;output=null;lastEntry=null;$("lipStats").hidden=true;after.hidden=true;$("lipAfterEmpty").hidden=false;controls();status("Calcul local");message("Déformation bornée et vérification octet par octet du masque…");
   try{
     const r=await L.render(f.src,f.w,f.h,f.region,pose,{sourceOpen:Number($("lipSourceOpen").value),strength:Number($("lipStrength").value),approved:f.approved},engine);
     if(g!==generation)return;show(r,f);
     if(!f.fixture&&source&&f.approved&&r.audit.passed&&r.audit.insideChanged>0){
       lastEntry={time:f.time,approved:true,width:f.w,height:f.h,region:{...f.region},signature:MeydenRender.signature(f.src,f.w,f.h,f.region),pose:{...pose},sourceOpen:Number($("lipSourceOpen").value),strength:Number($("lipStrength").value),label:$("lipTarget").selectedOptions[0].textContent};
     }
   }catch(e){if(g===generation){status("Retouche refusée");message(e.message,"err");}}
   finally{if(g===generation){busy=false;controls();}}
 }
 $("lipPreview").onclick=()=>{const p=P.shapes[$("lipTarget").value];if(p)preview(p);};
 $("lipAutoPose").onclick=()=>{const p=poseAt();if(p){$("lipTarget").value=p.viseme;preview(p);}};
 $("lipResume").onclick=()=>{if(!busy&&approved){fixture=null;invalidate();}};
 $("lipSelfTest").onclick=async()=>{
   if(busy)return;fixture=L.fixture();$("lipSourceOpen").value=fixture.sourceOpen;$("lipStrength").value=1;$("lipTarget").value="A";invalidate();
   const g=generation;busy=true;controls();status("Autotest");message("Test sur texture buccale synthétique; contrôle de la zone non validée…");
   try{const d=await L.selfTest();if(g!==generation)return;fixture=d.fixture;draw(before,fixture.src,fixture.w,fixture.h);show(d.result,fixture);
     status(d.passed?"Autotest validé":"Autotest échoué");if(!d.passed)output=null;message("Contrôle : "+d.result.audit.insideChanged.toLocaleString("fr-CA")+" pixels modifiés à l’intérieur, "+d.result.audit.outsideChanged+" à l’extérieur. Zone non validée : "+(d.withheld==="unapproved"?"intacte":"échec")+".",""+(d.passed?"ok":"err"));
   }catch(e){if(g===generation){status("Autotest échoué");message(e.message,"err");}}finally{if(g===generation){busy=false;controls();}}
 };
 for(const id of ["lipTarget","lipSourceOpen","lipStrength"])$(id).oninput=()=>{if(output){output=null;lastEntry=null;after.hidden=true;$("lipStats").hidden=true;$("lipAfterEmpty").hidden=false;message("Réglages modifiés. Relancez la prévisualisation.");}controls();};
 $("lipPlan").onclick=()=>{if(!lastEntry||!source||busy)return;window.dispatchEvent(new CustomEvent("meyden:render-plan-add",{detail:{file:source,entry:lastEntry}}));message("Retouche proposée au plan MEYDEN Render. Vérifiez la liste et exportez seulement après validation.","ok");};
 $("lipSave").onclick=()=>{if(!output||busy)return;const f=targetData(),revision=generation;after.toBlob(blob=>{if(!blob||revision!==generation)return;const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=f.fixture?"MEYDEN_LipMotion_Test.png":"MEYDEN_LipMotion_Image.png";a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);},"image/png");};
 invalidate();
})();

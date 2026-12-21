/* MEYDEN Timed Lyrics V1 — deterministic French spelling-to-viseme approximation.
   Accepts user-provided SRT/WebVTT cues. No transcription, no acoustic forced alignment.
   Never treats raw text or invented timestamps as recognised speech. */
"use strict";
(function(root){
 const req=typeof module!=="undefined"&&module.exports,Ph=req?require("./phonetics.js"):root.MeydenPhonetics;
 const assert=(x,m)=>{if(!x)throw Error(m);};
 function timestamp(s){const m=s.trim().match(/^(?:(\d{1,2}):)?(\d{2}):(\d{2})[.,](\d{3})$/);assert(m&&+m[2]<60&&+m[3]<60,"Horodatage SRT/VTT invalide : "+s);return ((+(m[1]||0)*60+ +m[2])*60+ +m[3])*1000+ +m[4];}
 function parse(text,durationMs){
   assert(typeof text==="string"&&text.length<=256000&&Number.isFinite(durationMs)&&durationMs>0,"Sous-titres invalides ou trop volumineux.");
   const blocks=text.replace(/^\uFEFF/,"").replace(/\r/g,"").trim().split(/\n\s*\n/),out=[];
   for(const block of blocks){
     const lines=block.split("\n"),i=lines.findIndex(x=>x.includes("-->"));if(i<0){if(/^WEBVTT(?:\s|$)|^NOTE(?:\s|$)/.test(lines[0]))continue;throw Error("Bloc sans horodatage SRT/VTT.");}
     const [a,b]=lines[i].split("-->");assert(a&&b,"Horodatage incomplet.");const start=timestamp(a),end=timestamp(b.trim().split(/\s+/)[0]),lyric=lines.slice(i+1).join(" ").replace(/<[^>]*>/g,"").replace(/\[[^\]]*\]/g,"").trim();
     assert(start>=0&&end>start&&end<=durationMs+30&&(!out.length||start>=out.at(-1).end),"Sous-titres hors durée, non triés ou chevauchants.");
     if(lyric)out.push({start,end:Math.min(end,durationMs),lyric});
   }
   assert(out.length>0&&out.length<=1000,"Aucun sous-titre exploitable ou trop de blocs.");return out;
 }
 // French grapheme pairs (longest first); deliberately limited and dialect-agnostic.
 const groups=[["eau","O"],["ain","E"],["ein","E"],["oin","EU"],["ien","E"],["œu","EU"],["ou","U"],["au","O"],["eu","EU"],["oi","A"],["ai","E"],["ei","E"],["an","A"],["en","A"],["on","O"],["in","E"],["un","EU"],["ch","SH"],["ph","F"],["gn","L"],["qu","K"],["ss","S"],["th","L"]];
 const single={a:"A",à:"A",â:"A",ä:"A",e:"EU",é:"E",è:"E",ê:"E",ë:"E",i:"I",î:"I",ï:"I",y:"I",o:"O",ô:"O",ö:"O",u:"Y",ù:"Y",û:"Y",ü:"Y",b:"M",p:"M",m:"M",f:"F",v:"F",s:"S",z:"S",c:"K",ç:"S",g:"K",j:"SH",k:"K",q:"K",r:"K",l:"L",t:"L",d:"L",n:"L",x:"S"};
 const vowel=new Set(["A","E","EU","I","O","U","Y"]);
 function sequence(text){
   const result=[];
   for(const raw of text.toLowerCase().normalize("NFC").match(/[a-zàâäéèêëîïôöùûüçœ]+/g)||[]){
     for(let i=0;i<raw.length;){
       // Many French word-final consonants and unstressed 'e' are silent.
       // Sung French sometimes pronounces them; this is not a phonetic transcription.
       if(i===raw.length-1&&raw.length>2&&"estdx".includes(raw[i])){i++;continue;}
       const pair=groups.find(([g])=>raw.startsWith(g,i));let key;
       if(pair){key=pair[1];i+=pair[0].length;}else{key=single[raw[i++]];}
       if(key&&result.at(-1)!==key)result.push(key);
     }
   }
   return result;
 }
 function timeline(text,durationMs){
   const cues=parse(text,durationMs),count=Math.ceil(durationMs/10),frames=Array.from({length:count},(_,i)=>({timeMs:i*10,key:"KEEP",score:0,origin:"no-cue"})),poses=frames.map(f=>({timeMs:f.timeMs,open:.35,width:1,weight:0,viseme:"KEEP"}));let usable=0,short=0;
   for(const cue of cues){const seq=sequence(cue.lyric);if(!seq.length)continue;
     const weights=seq.map(k=>vowel.has(k)?2.35:1),sum=weights.reduce((a,b)=>a+b,0),unit=(cue.end-cue.start)/sum;
     // Protect cues too dense to place at least three 10ms frames per consonant.
     if(unit<35){short++;continue;}
     let start=cue.start;
     for(let k=0;k<seq.length;k++){const key=seq[k],end=start+weights[k]*unit,shape=Ph.shapes[key];
       for(let i=Math.max(0,Math.ceil(start/10));i<Math.min(count,Math.ceil(end/10));i++){frames[i]={timeMs:i*10,key,score:.65,origin:"timed-lyrics"};poses[i]={timeMs:i*10,open:shape.open,width:shape.width,weight:.65,viseme:key};usable++;}start=end;}
   }
   return {version:"1.0.0",method:"user-timed-cues-approximate-french-graphemes",hopMs:10,durationMs,offsetMs:0,frames,poses,cueCount:cues.length,shortCues:short,usable,warning:"Répartition approximative des formes dans les sous-titres fournis. Pas d’alignement acoustique ni reconnaissance de chant."};
 }
 const api={parse,timestamp,sequence,timeline};if(req)module.exports=api;else root.MeydenTimedLyrics=Object.freeze(api);
})(globalThis);

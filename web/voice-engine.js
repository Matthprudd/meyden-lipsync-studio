/* MEYDEN Voice Engine V1 — deterministic, local, reference cancellation and
   repeated-background estimation. No neural weights, no hosted service.
   All output is analysis-only mono PCM at 16 kHz. Mix = voice + backing. */
"use strict";
(function(root){
 const req=typeof module!=="undefined"&&module.exports,A=req?require("./audio.js"):root.MeydenAudio;
 const RATE=16000,N=1024,H=256,K=N/2+1,STRIDE=4,BANDS=24,MAX_SECONDS=180;
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),assert=(x,m)=>{if(!x)throw Error(m);},round=n=>Math.round(n*1000)/1000;
 const rev=Uint16Array.from({length:N},(_,i)=>{let x=0;for(let j=0;j<10;j++){x=x*2+(i&1);i>>=1;}return x;});
 const win=Float64Array.from({length:N},(_,i)=>Math.sqrt(.5-.5*Math.cos(2*Math.PI*(i+.5)/N)));
 const co=Float64Array.from({length:N/2},(_,i)=>Math.cos(-2*Math.PI*i/N)),si=Float64Array.from({length:N/2},(_,i)=>Math.sin(-2*Math.PI*i/N));
 function fft(re,im,inverse=false){
   for(let i=0;i<N;i++){const j=rev[i];if(j>i){let x=re[i];re[i]=re[j];re[j]=x;x=im[i];im[i]=im[j];im[j]=x;}}
   for(let n=2;n<=N;n*=2){const half=n/2,step=N/n;for(let i=0;i<N;i+=n)for(let j=0;j<half;j++){const k=i+j,l=k+half,c=co[j*step],s=si[j*step]*(inverse?-1:1),r=re[l]*c-im[l]*s,v=re[l]*s+im[l]*c;re[l]=re[k]-r;im[l]=im[k]-v;re[k]+=r;im[k]+=v;}}
   if(inverse)for(let i=0;i<N;i++){re[i]/=N;im[i]/=N;}
 }
 function validate(pcm,rate){
   assert(pcm instanceof Float32Array&&Number.isInteger(rate)&&rate>=8000&&rate<=192000&&pcm.length>0&&pcm.length<=rate*MAX_SECONDS,"PCM invalide ou supérieur à 3 minutes.");
   for(const x of pcm)assert(Number.isFinite(x),"PCM non fini.");
 }
 function energy(x){let e=0;for(const v of x)e+=v*v;return e;}
 function summarize(mix,voice,backing,extra){
   assert(mix.length===voice.length&&voice.length===backing.length,"Longueur de séparation différente.");
   let err=0,peak=0;
   for(let i=0;i<mix.length;i++){err=Math.max(err,Math.abs(mix[i]-voice[i]-backing[i]));peak=Math.max(peak,Math.abs(voice[i]));}
   return {sampleRate:RATE,voice,backing,metrics:{...extra,seconds:round(mix.length/RATE),voiceEnergyFraction:round(energy(voice)/Math.max(1e-12,energy(mix))),backingEnergyFraction:round(energy(backing)/Math.max(1e-12,energy(mix))),closurePeak:err,voicePeak:round(peak)}};
 }
 // Exact-reference mode: cross-correlate broad-band waveforms, use robust
 // gain estimation over independent blocks and reject unrelated masters.
 function reference(mixInput,rate,refInput,refRate,{onProgress=()=>{}}={}){
   validate(mixInput,rate);validate(refInput,refRate);
   const mix=A.resample(mixInput,rate,RATE),ref=A.resample(refInput,refRate,RATE);
   assert(Math.abs(mix.length-ref.length)<=RATE*3,"Durée de l’instrumental différente de plus de trois secondes.");
   assert(energy(mix)>1e-9&&energy(ref)>1e-9,"Piste mixée ou instrumentale silencieuse.");
   const m=A.voiceBand(mix,RATE),r=A.voiceBand(ref,RATE),limit=2*RATE,coarseStep=16;
   // Coarse correlation over at most 12 s of distributed samples, then local full-resolution refinement.
   const sampleStep=Math.max(16,Math.floor(m.length/10000)),xs=[];
   for(let i=limit;i<m.length-limit;i+=sampleStep)xs.push(i);
   if(xs.length<150){xs.length=0;for(let i=0;i<m.length;i+=Math.max(8,Math.floor(m.length/4000)))xs.push(i);}
   function score(delay,indices){let dot=0,xx=0,yy=0,n=0;for(const i of indices){const j=i-delay;if(j<0||j>=r.length)continue;const x=m[i],y=r[j];dot+=x*y;xx+=x*x;yy+=y*y;n++;}return n<100||xx*yy<1e-12?0:dot/Math.sqrt(xx*yy);}
   let best={delay:0,corr:-1,rank:-1};
   const rank=(d,c)=>c-.035*Math.abs(d)/limit;
   const candidates=[];
   for(let d=-limit;d<=limit;d+=coarseStep){const corr=score(d,xs);if(rank(d,corr)>best.rank)best={delay:d,corr,rank:rank(d,corr)};if(corr>.25)candidates.push({delay:d,corr,rank:rank(d,corr)});}
   // Refine several peaks (avoid a single periodic waveform alias).
   candidates.sort((a,b)=>b.rank-a.rank);const top=candidates.slice(0,8);
   for(const c of top)for(let d=c.delay-coarseStep+1;d<c.delay+coarseStep;d++){if(Math.abs(d)>limit)continue;const corr=score(d,xs);if(rank(d,corr)>best.rank)best={delay:d,corr,rank:rank(d,corr)};}
   onProgress({phase:"alignement",done:1,total:3});
   assert(best.corr>=.50,"Instrumental non concordant : corrélation insuffisante. Utilisez le même mix sans voix.");
   // Validate in multiple one-second blocks and robustly estimate level.
   const gains=[],correlations=[],BLOCK=RATE;
   for(let a=0;a<mix.length;a+=BLOCK){
     let xy=0,xx=0,yy=0,n=0;for(let i=a;i<Math.min(mix.length,a+BLOCK);i++){const j=i-best.delay;if(j<0||j>=ref.length)continue;const x=mix[i],y=ref[j];xy+=x*y;xx+=x*x;yy+=y*y;n++;}
     if(n>=RATE/4&&yy>1e-5&&xx>1e-5){const corr=xy/Math.sqrt(xx*yy);correlations.push(corr);if(corr>=.45)gains.push(xy/yy);}
   }
   gains.sort((a,b)=>a-b);assert(gains.length>=Math.max(1,Math.ceil(correlations.length*.55)),"Instrumental incohérent sur une partie importante du clip.");
   const gain=gains[Math.floor(gains.length*.5)],lo=gains[Math.floor((gains.length-1)*.15)],hi=gains[Math.floor((gains.length-1)*.85)];
   assert(gain>=.15&&gain<=4&&hi-lo<=gain*.55,"Niveau instrumental instable : version ou mastering probablement différent.");
   onProgress({phase:"alignement",done:2,total:3});
   const voice=new Float32Array(mix.length),backing=new Float32Array(mix.length);let overlap=0;
   for(let i=0;i<mix.length;i++){const j=i-best.delay,b=j>=0&&j<ref.length?gain*ref[j]:0;backing[i]=b;voice[i]=mix[i]-backing[i];if(j>=0&&j<ref.length)overlap++;}
   assert(overlap/mix.length>=.94,"Instrumental ne couvre pas suffisamment le clip.");
   onProgress({phase:"alignement",done:3,total:3});
   return summarize(mix,voice,backing,{method:"reference-cancellation",delayMs:round(best.delay/RATE*1000),gain:round(gain),correlation:round(best.corr),matchedBlocks:gains.length,totalBlocks:correlations.length,coverage:round(overlap/mix.length),warning:"Résidu après soustraction de l’instrumental. Exact seulement si le mix correspond réellement, hors mastering et effets."});
 }
 // Blind mode: use spectrally similar distant frames to estimate repeating
 // accompaniment, never a learned voice classifier. Bounded STFT memory.
 const edges=Float64Array.from({length:BANDS+1},(_,i)=>50*Math.pow(7800/50,i/BANDS));
 const band=Int16Array.from({length:K},(_,i)=>Math.min(BANDS-1,Math.max(0,Math.floor(Math.log(Math.max(50,i*RATE/N)/50)/Math.log(7800/50)*BANDS))));
 function windowed(pcm,t,re,im){const start=t*H-N/2;for(let j=0;j<N;j++){const i=start+j;re[j]=i>=0&&i<pcm.length?pcm[i]*win[j]:0;im[j]=0;}fft(re,im);}
 function spectral(pcm,onProgress){
   const count=Math.ceil(pcm.length/H)+1,power=new Float32Array(count*K),feat=new Float32Array(Math.ceil(count/STRIDE)*BANDS),re=new Float64Array(N),im=new Float64Array(N);
   for(let t=0;t<count;t++){
     windowed(pcm,t,re,im);for(let k=0;k<K;k++)power[t*K+k]=re[k]*re[k]+im[k]*im[k];
     if(t%STRIDE===0){const j=t/STRIDE*BANDS;for(let k=2;k<K;k++)feat[j+band[k]]+=power[t*K+k];let norm=0;
       // Compressed magnitude, moderately emphasize the low-frequency backing fingerprint.
       for(let b=0;b<BANDS;b++){const v=Math.pow(feat[j+b],.32)*(b<9?1.28:1);feat[j+b]=v;norm+=v*v;}
       norm=Math.sqrt(norm)||1;for(let b=0;b<BANDS;b++)feat[j+b]/=norm;
     }
     if(t%100===0)onProgress({phase:"spectre",done:t,total:count});
   }
   onProgress({phase:"spectre",done:count,total:count});return {count,power,feat};
 }
 function neighbors(feat,count,onProgress){
   const groups=feat.length/BANDS,exclude=Math.ceil(.8*RATE/(H*STRIDE)),keep=11,list=new Array(groups),sim=new Float32Array(groups);
   let coverage=0;
   for(let i=0;i<groups;i++){
     const top=[];for(let j=0;j<groups;j++){if(Math.abs(i-j)<exclude)continue;let v=0;for(let b=0;b<BANDS;b++)v+=feat[i*BANDS+b]*feat[j*BANDS+b];sim[j]=v;}
     // Select distinct remote neighborhoods, to avoid all votes from one adjacent passage.
     for(let k=0;k<keep;k++){let max=.89,best=-1;for(let j=0;j<groups;j++)if(Math.abs(i-j)>=exclude&&sim[j]>max){max=sim[j];best=j;}if(best<0)break;top.push({index:best,similarity:max});for(let j=Math.max(0,best-4);j<=Math.min(groups-1,best+4);j++)sim[j]=0;}
     sim.fill(0);list[i]=top;if(top.length>=4)coverage++;
     if(i%40===0)onProgress({phase:"répétitions",done:i,total:groups});
   }
   onProgress({phase:"répétitions",done:groups,total:groups});return {list,coverage:coverage/groups};
 }
 function percentile(s,n,p){for(let i=1;i<n;i++){const v=s[i];let j=i-1;while(j>=0&&s[j]>v){s[j+1]=s[j];j--;}s[j+1]=v;}return s[Math.floor((n-1)*p)];}
 function blind(mixInput,rate,{onProgress=()=>{}}={}){
   validate(mixInput,rate);const mix=A.resample(mixInput,rate,RATE);
   if(mix.length<RATE*4||energy(mix)<1e-8)return summarize(mix,mix.slice(),new Float32Array(mix.length),{method:"repeated-background",coverage:0,applied:false,warning:"Signal trop court ou silencieux : aucun retrait estimé."});
   const {count,power,feat}=spectral(mix,onProgress),{list,coverage}=neighbors(feat,count,onProgress);
   if(coverage<.25)return summarize(mix,mix.slice(),new Float32Array(mix.length),{method:"repeated-background",coverage:round(coverage),applied:false,warning:"Pas assez de répétitions comparables : piste conservée sans séparation."});
   const out=new Float64Array(mix.length),norm=new Float64Array(mix.length),re=new Float64Array(N),im=new Float64Array(N),scratch=new Float64Array(11),prevMask=new Float32Array(K);prevMask.fill(1);
   for(let t=0;t<count;t++){
     windowed(mix,t,re,im);const group=Math.min(list.length-1,Math.round(t/STRIDE)),delta=t-group*STRIDE,ns=list[group];
     for(let k=0;k<K;k++){
       const p=power[t*K+k];let gain=1;
       if(ns.length>=4){
         let n=0;for(const q of ns){const j=clamp(q.index*STRIDE+delta,0,count-1);scratch[n++]=power[j*K+k];}
         const repeating=percentile(scratch,n,.35);
         // Soft spectral subtraction; a floor protects unmodelled phonetic content.
         gain=Math.sqrt(clamp(1-1.10*repeating/Math.max(p,1e-12),.035,1));
         // Low bass is commonly backing, but no absolute high/low voice assumption.
         if(k*RATE/N<85)gain=Math.min(gain,.38);
       }
       gain=.78*gain+.22*prevMask[k];prevMask[k]=gain;re[k]*=gain;im[k]*=gain;if(k>0&&k<N/2){re[N-k]*=gain;im[N-k]*=gain;}
     }
     fft(re,im,true);const start=t*H-N/2;
     for(let j=0;j<N;j++){const i=start+j;if(i>=0&&i<mix.length){out[i]+=re[j]*win[j];norm[i]+=win[j]*win[j];}}
     if(t%100===0)onProgress({phase:"résidu",done:t,total:count});
   }
   const voice=Float32Array.from(out,(v,i)=>v/Math.max(1e-12,norm[i])),backing=Float32Array.from(mix,(v,i)=>v-voice[i]);
   onProgress({phase:"résidu",done:count,total:count});
   return summarize(mix,voice,backing,{method:"repeated-background",coverage:round(coverage),applied:true,warning:"Résidu de l’accompagnement répétitif estimé. La voix répétitive peut être retirée et des instruments peuvent rester ; ne constitue pas une séparation vocale certifiée."});
 }
 function sisdr(estimated,truth){
   assert(estimated.length===truth.length&&truth.length>0,"Références différentes.");
   let xy=0,xx=0;for(let i=0;i<truth.length;i++){xy+=truth[i]*estimated[i];xx+=truth[i]*truth[i];}
   assert(xx>1e-12,"Référence silencieuse.");const a=xy/xx;let err=0;for(let i=0;i<truth.length;i++)err+=(estimated[i]-a*truth[i])**2;
   return 10*Math.log10((a*a*xx+1e-12)/(err+1e-12));
 }
 function fixture(){
   // Synthetic unique formant-like lead; repeated musical background. Stems known exactly.
   const len=RATE*12,voice=new Float32Array(len),back=new Float32Array(len),mix=new Float32Array(len),freq=[137,183,151,211,163,194,229,143,175,217,132,201,187,247,169,155,205,179,236,149,191,221,167,199];
   let phase=0;
   for(let i=0;i<len;i++){
     const t=i/RATE,beat=t%2,bar=Math.floor(beat/.5),f=[110,130.8128,146.8324,98][bar],u=t%.5,g=Math.exp(-u*7)*Math.min(1,u*120);
     back[i]=.26*g*Math.sin(2*Math.PI*f*u)+.14*g*Math.sin(2*Math.PI*f*2*u)+.09*g*Math.sin(2*Math.PI*f*3*u)+.10*Math.sin(2*Math.PI*f*4*u)*Math.exp(-u*3)*Math.min(1,u*100);
     const n=Math.min(freq.length-1,Math.floor(t/.5)),env=Math.sin(Math.PI*(t%.5)/.5)**2;phase+=2*Math.PI*(freq[n]+3*Math.sin(2*Math.PI*t*5))/RATE;
     voice[i]=.13*env*(Math.sin(phase)+.57*Math.sin(phase*3)+.36*Math.sin(phase*5)+.21*Math.sin(phase*8));
     mix[i]=voice[i]+back[i];
   }return {mix,voice,back,rate:RATE};
 }
 function selfTest(){
   const f=fixture(),r=blind(f.mix,RATE),baseline=sisdr(f.mix,f.voice),result=sisdr(r.voice,f.voice),exact=reference(f.mix,RATE,f.back,RATE);
   return {passed:r.metrics.applied&&result-baseline>1&&r.metrics.closurePeak<1e-6&&sisdr(exact.voice,f.voice)>15,baselineDb:round(baseline),blindDb:round(result),improvementDb:round(result-baseline),referenceDb:round(sisdr(exact.voice,f.voice)),blindMetrics:r.metrics,referenceMetrics:exact.metrics};
 }
 const api={version:"1.0.0",RATE,reference,blind,sisdr,fixture,selfTest};if(req)module.exports=api;else root.MeydenVoiceEngine=Object.freeze(api);
})(globalThis);

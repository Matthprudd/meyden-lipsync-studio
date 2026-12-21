/* MEYDEN VoiceFocus V1: stereo center and harmonic emphasis, not source separation. */
"use strict";
(function(root){
 const A=typeof module!=="undefined"&&module.exports?require("./audio.js"):root.MeydenAudio;
 const N=1024,H=256,RATE=16000,K=N/2+1,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 const reverse=Uint16Array.from({length:N},(_,i)=>{let v=0;for(let j=0;j<10;j++){v=(v<<1)|(i&1);i>>=1;}return v;});
 const win=Float64Array.from({length:N},(_,i)=>Math.sqrt(.5-.5*Math.cos(2*Math.PI*(i+.5)/N)));
 const cos=Float64Array.from({length:N/2},(_,i)=>Math.cos(-2*Math.PI*i/N)),sin=Float64Array.from({length:N/2},(_,i)=>Math.sin(-2*Math.PI*i/N));
 function fft(re,im,inverse=false){
   for(let i=0;i<N;i++){const j=reverse[i];if(j>i){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]];}}
   for(let n=2;n<=N;n*=2){let half=n/2,step=N/n;for(let i=0;i<N;i+=n)for(let j=0;j<half;j++){
     const k=i+j,l=k+half,c=cos[j*step],s=sin[j*step]*(inverse?-1:1),tr=re[l]*c-im[l]*s,ti=re[l]*s+im[l]*c;
     re[l]=re[k]-tr;im[l]=im[k]-ti;re[k]+=tr;im[k]+=ti;
   }}
   if(inverse)for(let i=0;i<N;i++){re[i]/=N;im[i]/=N;}
 }
 function median(a,n){for(let i=1;i<n;i++){let v=a[i],j=i-1;while(j>=0&&a[j]>v){a[j+1]=a[j];j--;}a[j+1]=v;}return a[n>>1];}
 function validate(channels,rate){
   if(!Array.isArray(channels)||!channels.length||channels.length>2||!Number.isInteger(rate)||rate<8000||rate>192000||
    !channels.every(c=>c instanceof Float32Array&&c.length===channels[0].length&&c.length>0&&c.length<=rate*180))throw new RangeError("VoiceFocus accepte une piste mono/stéréo de 3 minutes maximum.");
   for(const c of channels)for(const v of c)if(!Number.isFinite(v))throw new TypeError("PCM invalide.");
 }
 function enhance(channels,rate,{center=true,harmonic=true,onProgress=null}={}){
   validate(channels,rate);
   const x=channels.map(c=>A.resample(c,rate,RATE)),len=x[0].length,stereo=x.length===2,mid=new Float32Array(len),side=new Float32Array(len);let mE=0,sE=0;
   for(let i=0;i<len;i++){const l=x[0][i],r=stereo?x[1][i]:l;mid[i]=(l+r)/2;side[i]=(l-r)/2;mE+=mid[i]**2;sE+=side[i]**2;}
   // A bounded sliding spectral cache; centered windows + weighted overlap/add keep sample timing and length.
   const count=Math.ceil(len/H)+3,cache=new Map(),out=new Float64Array(len),norm=new Float64Array(len),scratch=new Float64Array(9);
   const get=t=>{
     t=clamp(t,0,count-1);if(cache.has(t))return cache.get(t);
     const start=(t-2)*H,re=new Float64Array(N),im=new Float64Array(N),sr=new Float64Array(N),si=new Float64Array(N);
     for(let j=0;j<N;j++){const i=start+j;if(i>=0&&i<len){re[j]=mid[i]*win[j];sr[j]=side[i]*win[j];}}
     fft(re,im);if(stereo&&center)fft(sr,si);
     const power=new Float64Array(K),sidePower=new Float64Array(K);
     for(let k=0;k<K;k++){power[k]=re[k]**2+im[k]**2;sidePower[k]=sr[k]**2+si[k]**2;}
     const v={re,im,power,sidePower,start};cache.set(t,v);return v;
   };
   let retained=0,total=0;
   for(let t=0;t<count;t++){
     const frame=get(t),neighbors=Array.from({length:9},(_,i)=>get(t+i-4)),{re,im,power,sidePower,start}=frame;
     for(let k=0;k<K;k++){
       const f=k*RATE/N,p=power[k],s=sidePower[k];let g=1;
       if(center&&stereo)g*=.13+.87*p/(p+2.3*s+1e-12);
       if(harmonic){
         for(let j=0;j<9;j++)scratch[j]=neighbors[j].power[k];const temporal=median(scratch,9);
         for(let j=0;j<9;j++)scratch[j]=power[clamp(k+j-4,0,K-1)];const spectral=median(scratch,9);
         // Preserve some transient components (consonants); this is not vocal-only.
         g*=.45+.55*Math.sqrt(temporal/(temporal+1.3*spectral+1e-12));
       }
       // Broad emphasis, not a sharp removal of consonants.
       if(center||harmonic)g*=clamp(f/125,.04,1)*clamp((7800-f)/2000,.12,1);
       retained+=p*g*g;total+=p;
       re[k]*=g;im[k]*=g;if(k>0&&k<N/2){re[N-k]*=g;im[N-k]*=g;}
     }
     // Cached power remains read-only; only the processed frame's complex coefficients change.
     fft(re,im,true);
     for(let j=0;j<N;j++){const i=start+j;if(i>=0&&i<len){out[i]+=re[j]*win[j];norm[i]+=win[j]**2;}}
     if(t>=4)cache.delete(t-4);
     if(onProgress&&t%100===0)onProgress(Math.round(100*t/count));
   }
   const pcm=Float32Array.from(out,(v,i)=>v/Math.max(1e-9,norm[i]));
   // Restore only a bounded RMS loss; no limiting or change to source media.
   let e=0;for(const v of pcm)e+=v*v;const gain=clamp(Math.sqrt(mE/Math.max(e,1e-12)),1,2.5);let peak=0;
   for(let i=0;i<len;i++){pcm[i]*=gain;peak=Math.max(peak,Math.abs(pcm[i]));}if(peak>.98)for(let i=0;i<len;i++)pcm[i]*=.98/peak;
   if(onProgress)onProgress(100);
   return {pcm,sampleRate:RATE,metrics:{version:"1.0.0",channels:channels.length,centerSideDb:+(10*Math.log10((mE+1e-12)/(sE+1e-12))).toFixed(2),spectralEnergyRetained:+(retained/Math.max(total,1e-12)).toFixed(4),gain:+gain.toFixed(3),seconds:len/RATE,center,harmonic,warning:"Accentuation centre/harmoniques : instruments centraux et voix latérales possibles. Pas d’isolation vocale garantie."}};
 }
 function selfTest(){
   const len=RATE*2,l=new Float32Array(len),r=new Float32Array(len),voice=new Float32Array(len),music=new Float32Array(len);
   for(let i=0;i<len;i++){const t=i/RATE;voice[i]=.22*Math.sin(2*Math.PI*440*t)+.09*Math.sin(2*Math.PI*880*t);music[i]=.30*Math.sin(2*Math.PI*713*t);l[i]=voice[i]+music[i];r[i]=voice[i]-music[i]*.55;}
   const out=enhance([l,r],RATE);const amplitude=(p,f)=>{let c=0,s=0;for(let i=512;i<p.length-512;i++){c+=p[i]*Math.cos(2*Math.PI*f*i/RATE);s+=p[i]*Math.sin(2*Math.PI*f*i/RATE);}return Math.hypot(c,s)*2/(p.length-1024);};
   const before=A.mono([l,r]),beforeRatio=amplitude(before,440)/amplitude(before,713),afterRatio=amplitude(out.pcm,440)/amplitude(out.pcm,713),improvement=20*Math.log10(afterRatio/beforeRatio);
   return {...out,improvementDb:+improvement.toFixed(2),passed:out.pcm.length===len&&improvement>8&&amplitude(out.pcm,440)>.09,mixed:before};
 }
 const api={version:"1.0.0",enhance,selfTest};
 if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.MeydenVoiceFocus=Object.freeze(api);
})(globalThis);

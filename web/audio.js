/* MEYDEN Audio V1 — original DSP engine. PCM, band-focused analysis, FFT,
   log-mel, MFCC and acoustic activity. NOT source separation or speech recognition. */
"use strict";
(function(root){
 const TARGET_RATE=16000,MAX_SECONDS=600,FRAME=400,HOP=160,FFT=512,MEL=24,EPS=1e-12;
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),round=(n,d=2)=>Number(n.toFixed(d)),dbPower=x=>10*Math.log10(Math.max(EPS,x));
 function validate(pcm,rate){
   if(!(pcm instanceof Float32Array)||!Number.isInteger(rate)||rate<8000||rate>192000||!pcm.length||pcm.length>rate*MAX_SECONDS)throw new RangeError("Audio PCM invalide ou supérieur à 10 minutes.");
   for(let i=0;i<pcm.length;i++)if(!Number.isFinite(pcm[i]))throw new TypeError("Échantillon audio non fini.");
 }
 function mono(channels){
   if(!Array.isArray(channels)||!channels.length||channels.length>32||!channels.every(c=>c instanceof Float32Array&&c.length===channels[0].length))throw new TypeError("Canaux audio PCM invalides.");
   const out=new Float32Array(channels[0].length);for(const ch of channels)for(let i=0;i<out.length;i++)out[i]+=ch[i]/channels.length;return out;
 }
 function resample(pcm,rate,target=TARGET_RATE){
   validate(pcm,rate);if(!Number.isInteger(target)||target<8000||target>192000)throw new RangeError("Fréquence de destination invalide.");
   if(rate===target)return pcm.slice();
   // Fractional-delay windowed-sinc kernel; anti-alias before downsampling.
   const taps=32,phases=256,half=taps/2,cutoff=.94*Math.min(1,target/rate),kernel=[];
   for(let phase=0;phase<phases;phase++){
     const f=phase/phases,k=new Float64Array(taps);let total=0;
     for(let j=0;j<taps;j++){
       const z=j-(half-1)-f,x=Math.PI*cutoff*z;
       const sinc=Math.abs(x)<1e-12?cutoff:cutoff*Math.sin(x)/x;
       const window=.42+.5*Math.cos(Math.PI*z/half)+.08*Math.cos(2*Math.PI*z/half);
       k[j]=Math.abs(z)<=half?sinc*window:0;total+=k[j];
     }
     for(let j=0;j<taps;j++)k[j]/=total;kernel.push(k);
   }
   const n=Math.max(1,Math.round(pcm.length*target/rate)),out=new Float32Array(n),ratio=rate/target;
   for(let i=0;i<n;i++){const pos=i*ratio,base=Math.floor(pos),phase=Math.min(phases-1,Math.floor((pos-base)*phases)),k=kernel[phase];let y=0;
     for(let j=0;j<taps;j++)y+=pcm[clamp(base+j-(half-1),0,pcm.length-1)]*k[j];out[i]=y;}
   return out;
 }
 function biquad(x,rate,hz,kind){
   const w=2*Math.PI*hz/rate,c=Math.cos(w),alpha=Math.sin(w)/(2*Math.SQRT1_2),a0=1+alpha,a1=-2*c/a0,a2=(1-alpha)/a0;
   const b0=(kind==="highpass"?(1+c)/2:(1-c)/2)/a0,b1=(kind==="highpass"?-(1+c):1-c)/a0,b2=b0;
   const y=new Float32Array(x.length);let x1=0,x2=0,y1=0,y2=0;
   for(let i=0;i<x.length;i++){const s=x[i],v=b0*s+b1*x1+b2*x2-a1*y1-a2*y2;y[i]=v;x2=x1;x1=s;y2=y1;y1=v;}return y;
 }
 function voiceBand(pcm,rate=TARGET_RATE){return biquad(biquad(pcm,rate,90,"highpass"),rate,Math.min(4200,rate*.45),"lowpass");}
 const fftReverse=(()=>{const a=new Uint16Array(FFT);for(let i=0;i<FFT;i++){let n=i,x=0;for(let j=0;j<9;j++){x=(x<<1)|(n&1);n>>=1;}a[i]=x;}return a;})();
 const fftCos=Float64Array.from({length:FFT/2},(_,i)=>Math.cos(-2*Math.PI*i/FFT));
 const fftSin=Float64Array.from({length:FFT/2},(_,i)=>Math.sin(-2*Math.PI*i/FFT));
 const hann=Float64Array.from({length:FRAME},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(FRAME-1)));
 function fft(re,im){
   for(let n=2;n<=FFT;n*=2){const half=n/2,step=FFT/n;for(let i=0;i<FFT;i+=n)for(let j=0;j<half;j++){
    const k=i+j,l=k+half,c=fftCos[j*step],s=fftSin[j*step],tr=re[l]*c-im[l]*s,ti=re[l]*s+im[l]*c;
    re[l]=re[k]-tr;im[l]=im[k]-ti;re[k]+=tr;im[k]+=ti;
   }}
 }
 const mel=f=>2595*Math.log10(1+f/700),hz=m=>700*(Math.pow(10,m/2595)-1);
 const edges=Float64Array.from({length:MEL+2},(_,i)=>hz(mel(80)+(mel(7600)-mel(80))*i/(MEL+1)));
 const filters=Array.from({length:MEL},(_,m)=>{
   const list=[];for(let k=0;k<=FFT/2;k++){const f=k*TARGET_RATE/FFT;
     const weight=f<edges[m+1]?(f-edges[m])/(edges[m+1]-edges[m]):(edges[m+2]-f)/(edges[m+2]-edges[m+1]);
     if(weight>0)list.push([k,weight]);
   }return list;
 });
 const dct=Array.from({length:13},(_,k)=>Float64Array.from({length:MEL},(_,j)=>Math.sqrt((k?2:1)/MEL)*Math.cos(Math.PI*k*(j+.5)/MEL)));
 function spectral(band,start,re,im,power){
   re.fill(0);im.fill(0);
   for(let j=0;j<FRAME;j++){const i=start+j;re[fftReverse[j]]=(i>=0&&i<band.length?band[i]:0)*hann[j];}
   fft(re,im);let e=0,c=0;
   for(let k=0;k<power.length;k++){const p=(re[k]*re[k]+im[k]*im[k])/(FFT*FFT);power[k]=p;e+=p;c+=p*k*TARGET_RATE/FFT;}
   const logMel=filters.map(f=>dbPower(f.reduce((s,[k,v])=>s+power[k]*v,0)));
   const mfcc=dct.map(a=>round(a.reduce((s,v,i)=>s+v*logMel[i],0)));
   return {centroidHz:round(e>EPS?c/e:0,1),logMelDb:logMel.map(x=>round(x,1)),mfcc};
 }
 function percentile(a,q){if(!a.length)return -100;const b=[...a].sort((x,y)=>x-y);return b[Math.floor(q*(b.length-1))];}
 function activity(frames,threshold,durationMs){
   // 30 ms attack + 60 ms release. Short/weak activity isn't declared vocal speech.
   const intervals=[];let start=-1,on=0,off=0;
   for(let i=0;i<frames.length;i++){
     const level=frames[i].bandDb;
     if(start<0){on=level>=threshold?on+1:0;if(on>=3){start=i-2;off=0;}}
     else{off=level<threshold-3?off+1:0;if(off>=6){intervals.push([start,i-5]);start=-1;on=0;}}
   }
   if(start>=0)intervals.push([start,frames.length]);
   const merged=[];
   for(const [a,b] of intervals){if((b-a)*10<50)continue;const last=merged[merged.length-1];if(last&&a*10-last.endMs<=80)last.endMs=Math.min(b*10,durationMs);else merged.push({startMs:a*10,endMs:Math.min(b*10,durationMs)});}
   let j=0;for(let i=0;i<frames.length;i++){const t=i*10;while(j<merged.length&&t>=merged[j].endMs)j++;frames[i].active=j<merged.length&&t>=merged[j].startMs;}
   return merged;
 }
 function waveform(pcm,limit=400){
   const bins=Math.min(limit,pcm.length),out=[];
   for(let i=0;i<bins;i++){const a=Math.floor(i*pcm.length/bins),b=Math.floor((i+1)*pcm.length/bins);let lo=Infinity,hi=-Infinity,e=0;for(let j=a;j<b;j++){const x=pcm[j];lo=Math.min(lo,x);hi=Math.max(hi,x);e+=x*x;}out.push([round(lo,4),round(hi,4),round(Math.sqrt(e/Math.max(1,b-a)),4)]);}
   return out;
 }
 function analyse(pcm,rate,{offsetMs=0,thresholdDb=null,onProgress=null}={}){
   validate(pcm,rate);
   if(!Number.isFinite(offsetMs)||Math.abs(offsetMs)>5000)throw new RangeError("Décalage autorisé : ± 5 000 ms.");
   if(thresholdDb!==null&&(!Number.isFinite(thresholdDb)||thresholdDb<-80||thresholdDb>-5))throw new RangeError("Seuil autorisé : -80 à -5 dBFS.");
   const x=resample(pcm,rate),band=voiceBand(x),durationMs=round(x.length/TARGET_RATE*1000,3);
   const frames=[],re=new Float64Array(FFT),im=new Float64Array(FFT),power=new Float64Array(FFT/2+1);
   let sum=0,peak=0,clipped=0;
   for(const v of x){sum+=v*v;peak=Math.max(peak,Math.abs(v));if(Math.abs(v)>=.999)clipped++;}
   const count=Math.ceil(x.length/HOP);
   for(let i=0;i<count;i++){
     const middle=i*HOP,start=middle-Math.floor(FRAME/2);let ss=0,bs=0,z=0,last=0,n=0;
     for(let j=Math.max(0,start);j<Math.min(x.length,start+FRAME);j++){
        const s=x[j],b=band[j];ss+=s*s;bs+=b*b;if(n&&(b>=0)!==(last>=0))z++;last=b;n++;
     }
     const f=spectral(x,start,re,im,power);
     frames.push({timeMs:i*10+offsetMs,rmsDb:round(dbPower(ss/Math.max(1,n))),bandDb:round(dbPower(bs/Math.max(1,n))),zeroCrossing:round(z/Math.max(1,n-1),4),...f,active:false});
     if(onProgress&&i%250===0)onProgress(Math.floor(100*i/count));
   }
   const floor=percentile(frames.map(f=>f.bandDb),.2),threshold=thresholdDb===null?round(clamp(floor+8,-55,-22),1):thresholdDb;
   const intervals=activity(frames,threshold,durationMs);
   const activeMs=round(intervals.reduce((n,r)=>n+r.endMs-r.startMs,0),1);
   const timeline=intervals.map(r=>({startMs:r.startMs+offsetMs,endMs:round(r.endMs+offsetMs,3)}));
   if(onProgress)onProgress(100);
   return {version:"1.0.0",sampleRate:TARGET_RATE,sourceSampleRate:rate,durationMs,offsetMs,frameMs:25,hopMs:10,thresholdDb:threshold,noiseEstimateDb:round(floor,1),
      rmsDb:round(dbPower(sum/x.length)),peakDb:round(dbPower(peak*peak)),clippedSamples:clipped,activeMs,activeFraction:round(activeMs/durationMs,4),
      filter:"90–4200 Hz (analyse filtrée, pas isolation vocale)",melBands:MEL,mfccCount:13,frames,intervals:timeline,waveform:waveform(x),filtered:band};
 }
 function wav(pcm,rate=TARGET_RATE){
   validate(pcm,rate);const out=new Uint8Array(44+pcm.length*2),d=new DataView(out.buffer);
   const str=(p,s)=>{for(let i=0;i<s.length;i++)out[p+i]=s.charCodeAt(i)};
   str(0,"RIFF");d.setUint32(4,out.length-8,true);str(8,"WAVE");str(12,"fmt ");d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,rate,true);d.setUint32(28,rate*2,true);d.setUint16(32,2,true);d.setUint16(34,16,true);str(36,"data");d.setUint32(40,pcm.length*2,true);
   for(let i=0;i<pcm.length;i++){const x=clamp(pcm[i],-1,1);d.setInt16(44+i*2,Math.round(x*(x<0?32768:32767)),true);}return out;
 }
 const api={version:"1.0.0",TARGET_RATE,MAX_SECONDS,mono,resample,voiceBand,analyse,wav,waveform};
 if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.MeydenAudio=Object.freeze(api);
})(globalThis);

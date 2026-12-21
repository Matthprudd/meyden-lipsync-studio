"""Private native ONNX diagnostic. Requires ffmpeg, numpy, onnxruntime.
Usage: python tools/test_neural_model.py MODEL.onnx SOURCE.mp4 [vocals.f32]
No media is uploaded. Native CPU inference does NOT certify WebGPU/WASM.
"""
import argparse, hashlib, json, subprocess, time
from pathlib import Path
import numpy as np
import onnxruntime as ort

RATE, N = 44100, 343980
OVERLAP = N//4
STRIDE = N-OVERLAP
SHA = "d05c269d0178d2a72ad484b10b11dd370193fc923201c3b27a99f848745db70a"

def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("model",type=Path);ap.add_argument("source",type=Path)
    ap.add_argument("output",type=Path,nargs="?")
    a=ap.parse_args()
    with a.model.open("rb") as f:
        if hashlib.file_digest(f,"sha256").hexdigest()!=SHA:
            raise ValueError("Unexpected model digest")
    raw=subprocess.check_output(["ffmpeg","-v","error","-i",str(a.source),"-vn","-t","181","-ar",str(RATE),"-ac","2","-f","f32le","-"])
    x=np.frombuffer(raw,dtype="<f4").reshape(-1,2).T.copy()
    length=x.shape[1]
    if not 0<length<=180.05*RATE:raise ValueError("Audio duration out of range")
    opts=ort.SessionOptions()
    opts.intra_op_num_threads=4;opts.inter_op_num_threads=1
    # CPU arena retention exhausted memory on the second segment in initial test.
    opts.enable_cpu_mem_arena=False;opts.enable_mem_pattern=False
    t=time.monotonic()
    session=ort.InferenceSession(str(a.model),sess_options=opts,providers=["CPUExecutionProvider"])
    if session.get_inputs()[0].shape != [1,2,N]:raise ValueError("Unexpected input shape")
    y=np.zeros(length,np.float32);w=np.zeros(length,np.float32)
    win=np.ones(N,np.float32);ramp=(np.arange(OVERLAP)+1)/(OVERLAP+1)
    win[:OVERLAP]=ramp;win[-OVERLAP:]=ramp[::-1]
    n=max(1,int(np.ceil((length-N)/STRIDE))+1)
    for i in range(n):
        start=i*STRIDE;c=min(N,length-start)
        b=np.zeros((1,2,N),np.float32);b[0,:,:c]=x[:,start:start+c]
        result=session.run(["stems"],{"mix":b})[0]
        if result.shape!=(1,4,2,N) or not np.isfinite(result).all():raise ValueError("Invalid stems")
        y[start:start+c]+=result[0,3,:,:c].mean(0)*win[:c];w[start:start+c]+=win[:c]
        print(f"{i+1}/{n}",flush=True)
    y/=w
    if a.output:y.astype("<f4").tofile(a.output)
    print(json.dumps({"seconds":length/RATE,"samples":length,"chunks":n,"finite":bool(np.isfinite(y).all()),"vocalRMS":float(np.sqrt(np.mean(y*y))),"elapsedSeconds":time.monotonic()-t}))
if __name__=="__main__":main()

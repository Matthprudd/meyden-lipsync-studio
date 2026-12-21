"""Recompose uniquement la région péribuccale, conserve les images source ailleurs et l'audio original."""
import argparse, json, pathlib, shutil, subprocess
from fractions import Fraction
import numpy as np
import cv2
import mediapipe as mp

# Contour extérieur des lèvres du maillage MediaPipe.
LIPS=(61,185,40,39,37,0,267,269,270,409,291,375,321,405,314,17,84,181,91,146)

def info(path):
    data=json.loads(subprocess.check_output(["ffprobe","-v","error","-select_streams","v:0","-show_streams","-of","json",str(path)]))
    return data["streams"][0]

def read_exact(pipe,n):
    chunks=[]; total=0
    while total<n:
        b=pipe.read(n-total)
        if not b: break
        chunks.append(b); total+=len(b)
    return b"".join(chunks)

def landmarks(mesh,frame,w,h):
    rgb=cv2.cvtColor(frame.reshape(h*3//2,w),cv2.COLOR_YUV2RGB_I420)
    found=mesh.process(rgb).multi_face_landmarks
    if not found: return None
    pts=np.array([(found[0].landmark[i].x*w,found[0].landmark[i].y*h) for i in LIPS])
    if not np.isfinite(pts).all(): return None
    return pts

def mouth_mask(a,b,w,h):
    if a is None or b is None: return None
    width=max(np.ptp(a[:,0]),np.ptp(b[:,0]))
    if width<5 or width>0.45*w or np.linalg.norm(a.mean(0)-b.mean(0))>max(5,width*.25):
        return None
    pts=np.vstack((a,b))
    center=pts.mean(0)
    spread=np.maximum(np.max(np.abs(pts-center),axis=0),[2,2])
    spread+=max(3,width*.17)
    # Limiter le masque aux lèvres et à leur bord immédiat.
    cx,cy=np.round(center).astype(int)
    rx,ry=np.ceil(spread).astype(int)
    mask=np.zeros((h,w),dtype=np.uint8)
    cv2.ellipse(mask,(cx,cy),(max(1,rx),max(1,ry)),0,0,360,255,-1)
    # Fondu vers zéro à l'intérieur du masque (aucun halo ailleurs).
    dist=cv2.distanceTransform(mask,cv2.DIST_L2,3)
    return np.minimum(1.,dist/max(2,width*.07)).astype(np.float32)

def blend(src,edit,mask,w,h):
    n=w*h
    result=src.copy()
    if mask is None:return result
    weights=(mask,cv2.resize(mask,(w//2,h//2),interpolation=cv2.INTER_AREA))
    for start,end,weight in ((0,n,weights[0]),(n,n+n//4,weights[1]),(n+n//4,n+n//2,weights[1])):
        alpha=weight.reshape(-1)
        area=alpha>0
        out=result[start:end]
        out[area]=np.rint(src[start:end][area]*(1-alpha[area])+edit[start:end][area]*alpha[area]).astype(np.uint8)
    return result

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--source",type=pathlib.Path,required=True)
    p.add_argument("--synchro",type=pathlib.Path,required=True)
    p.add_argument("--sortie",type=pathlib.Path,default=pathlib.Path("MEYDEN_LipSync_FINAL.mp4"))
    args=p.parse_args()
    s,e,o=map(lambda x:x.resolve(),(args.source,args.synchro,args.sortie))
    if o.exists() or o in (s,e): p.error("La sortie doit être un nouveau fichier.")
    if not s.is_file() or not e.is_file(): p.error("Il manque un fichier d'entrée.")
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"): p.error("FFmpeg et FFprobe sont requis.")
    a,b=info(s),info(e)
    w,h=a["width"],a["height"]
    fps=Fraction(a["avg_frame_rate"])
    if (w,h)!=(b["width"],b["height"]) or fps!=Fraction(b["avg_frame_rate"]):
        raise RuntimeError("Dimensions ou cadence différentes. Aucune modification effectuée; vérifier l'intermédiaire.")
    if w%2 or h%2: raise RuntimeError("Dimensions impaires non prises en charge.")
    expected=int(a["nb_frames"]) if a.get("nb_frames","N/A").isdigit() else None
    nbytes=w*h*3//2
    def decode(file):
        return subprocess.Popen(["ffmpeg","-v","error","-i",str(file),"-map","0:v:0","-f","rawvideo","-pix_fmt","yuv420p","-vsync","0","-"],stdout=subprocess.PIPE)
    src,edited=decode(s),decode(e)
    command=["ffmpeg","-v","error","-f","rawvideo","-pix_fmt","yuv420p","-s",f"{w}x{h}","-r",str(fps),"-i","-","-i",str(s),"-map","0:v:0","-map","1:a:0","-map_metadata","1","-c:v","libx264","-crf","0","-preset","fast","-c:a","copy","-movflags","+faststart"]
    for key,flag in (("color_space","-colorspace"),("color_primaries","-color_primaries"),("color_transfer","-color_trc"),("color_range","-color_range")):
        if a.get(key) not in (None,"unknown","unspecified"):command.extend((flag,a[key]))
    # Export temporaire; renom seulement si l'encodage a abouti.
    temp=o.parent/(o.stem+".part.mp4")
    if temp.exists():p.error("Un export temporel existe déjà.")
    writer=subprocess.Popen(command+[str(temp)],stdin=subprocess.PIPE)
    total=modified=missing=0
    try:
        with mp.solutions.face_mesh.FaceMesh(static_image_mode=True,max_num_faces=1,refine_landmarks=False,min_detection_confidence=.5) as mesh:
            while True:
                raw=read_exact(src.stdout,nbytes)
                if not raw: break
                if len(raw)!=nbytes: raise RuntimeError("Image source incomplète.")
                original=np.frombuffer(raw,dtype=np.uint8)
                changed=read_exact(edited.stdout,nbytes)
                if len(changed)==nbytes:
                    synced=np.frombuffer(changed,dtype=np.uint8)
                    mask=mouth_mask(landmarks(mesh,original,w,h),landmarks(mesh,synced,w,h),w,h)
                    if mask is not None:
                        out=blend(original,synced,mask,w,h)
                        modified+=int(np.any(out!=original))
                    else:
                        out=original; missing+=1
                else:
                    out=original; missing+=1
                writer.stdin.write(out.tobytes());total+=1
                if total%150==0:print(f"{total} images traitées",flush=True)
        writer.stdin.close()
        if writer.wait()!=0 or src.wait()!=0:raise RuntimeError("Erreur FFmpeg.")
        if expected and total!=expected:raise RuntimeError(f"Nombre d'images incohérent : {total}/{expected}")
        if modified==0:raise RuntimeError("Aucune correction détectée; ne pas livrer un résultat trompeur.")
        temp.rename(o)
        print(f"Export : {o}\nImages : {total}; retouchées : {modified}; sans détection fiable : {missing}.")
        print("Vérifier visuellement la synchronisation et les images non retouchées.")
    finally:
        for proc in (src,edited,writer):
            if proc.poll() is None:proc.kill();proc.wait()
        if temp.exists():temp.unlink()

if __name__=="__main__":main()

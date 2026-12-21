"""Local-only assistant service. No subscription APIs, no cloud media transfer."""
import json, os, pathlib, re, secrets, shutil, subprocess, threading, uuid
from typing import Optional
from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.staticfiles import StaticFiles
from starlette.datastructures import UploadFile

HERE=pathlib.Path(__file__).resolve().parent
ROOT=HERE.parent
SAVED=ROOT/"local_jobs"
SAVED.mkdir(exist_ok=True)
TOKEN=os.environ.get("MEYDEN_TOKEN") or secrets.token_urlsafe(24)
REPO=os.environ.get("MEYDEN_MUSETALK_REPO","")
MUSE_PY=os.environ.get("MEYDEN_MUSE_PYTHON","")
FINISH_PY=os.environ.get("MEYDEN_FINISH_PYTHON","")
ORIGIN=os.environ.get("MEYDEN_ALLOWED_ORIGIN","").rstrip("/")
if ORIGIN and not re.fullmatch(r"https://[a-zA-Z0-9.-]+(?::[0-9]+)?",ORIGIN):
    raise RuntimeError("MEYDEN_ALLOWED_ORIGIN doit être l'origine HTTPS exacte de votre site.")
MAX_FILE=512*1024*1024
LOCK=threading.Lock()
JOBS={}
READY=False
REASON="Moteur non vérifié."
app=FastAPI(title="MEYDEN LipSync Studio",docs_url=None,redoc_url=None,openapi_url=None)
app.add_middleware(TrustedHostMiddleware,allowed_hosts=["127.0.0.1","localhost"])
if ORIGIN:
    app.add_middleware(CORSMiddleware,allow_origins=[ORIGIN],allow_methods=["GET","POST","DELETE"],allow_headers=["Authorization","Content-Type"],allow_credentials=False)
@app.middleware("http")
async def no_cache(request,call_next):
    response=await call_next(request)
    if request.url.path.startswith("/api/"):response.headers["Cache-Control"]="no-store"
    response.headers["X-Content-Type-Options"]="nosniff"
    return response

def auth_ok(req):
    header=req.headers.get("authorization","")
    return secrets.compare_digest(header.encode(),("Bearer "+TOKEN).encode())

def authorize(req):
    if not auth_ok(req):raise HTTPException(401,"Jeton local invalide. Copiez celui affiché dans le terminal.")

def tool_exists(x):
    return bool(x and (pathlib.Path(x).is_file() or shutil.which(x)))

def preflight():
    global READY,REASON
    checks=[(bool(REPO) and (pathlib.Path(REPO)/"scripts/inference.py").is_file(),"Configurer MEYDEN_MUSETALK_REPO."),
            (tool_exists(MUSE_PY),"Configurer MEYDEN_MUSE_PYTHON."),
            (tool_exists(FINISH_PY),"Configurer MEYDEN_FINISH_PYTHON."),
            (bool(shutil.which("ffmpeg") and shutil.which("ffprobe")),"Installer FFmpeg et FFprobe.")]
    for ok,reason in checks:
        if not ok:READY=False;REASON=reason;return
    for model in ("models/musetalkV15/unet.pth","models/musetalkV15/musetalk.json"):
        if not (pathlib.Path(REPO)/model).is_file():
            READY=False;REASON="Télécharger les poids officiels MuseTalk 1.5.";return
    try:
        gpu=subprocess.run([MUSE_PY,"-c","import torch; assert torch.cuda.is_available(), 'CUDA absent'"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=60)
        finish=subprocess.run([FINISH_PY,"-c","import numpy,cv2,mediapipe; assert hasattr(mediapipe,'solutions')"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=60)
        if gpu.returncode:READY=False;REASON="CUDA/PyTorch n'est pas disponible dans l'environnement MuseTalk.";return
        if finish.returncode:READY=False;REASON="Installer NumPy, OpenCV et MediaPipe compatibles dans l'environnement de finition.";return
    except (OSError,subprocess.TimeoutExpired):
        READY=False;REASON="Échec du contrôle des environnements Python.";return
    READY=True;REASON="Moteur prêt."

@app.get("/api/health")
def health(req:Request):
    return {"ready":READY,"authenticated":auth_ok(req),"message":("Jeton local incorrect." if not auth_ok(req) else REASON),"version":"1.0.0"}

def get_job(id):
    with LOCK:
        if id not in JOBS:raise HTTPException(404,"Traitement introuvable. Le suivi est réinitialisé au redémarrage du moteur.")
        return dict(JOBS[id])

def update(id,**kwargs):
    with LOCK:JOBS[id].update(kwargs)

def inspect_media(file):
    try:
        p=subprocess.run(["ffprobe","-v","error","-show_streams","-show_format","-of","json",str(file)],capture_output=True,text=True,timeout=30,check=True)
        return json.loads(p.stdout)
    except (subprocess.SubprocessError,ValueError,OSError):
        raise HTTPException(400,"Le fichier n'est pas un média lisible.")

async def save_file(upload,dest):
    if not isinstance(upload,UploadFile):raise HTTPException(400,"Fichier manquant.")
    n=0
    try:
        with dest.open("xb") as f:
            while chunk:=await upload.read(1024*1024):
                n+=len(chunk)
                if n>MAX_FILE:raise HTTPException(413,"Fichier supérieur à 512 Mo.")
                f.write(chunk)
    finally:await upload.close()
    if not n:raise HTTPException(400,"Le fichier est vide.")

def pipeline(id,source,vocals):
    directory=source.parent
    intermediate=directory/"musetalk_intermediaire.mp4"
    result=directory/"MEYDEN_LipSync_FINAL.mp4"
    try:
        update(id,status="sync",message="MuseTalk 1.5 synchronise les lèvres. Cette étape peut durer plusieurs minutes.")
        arguments=[MUSE_PY,str(HERE/"preparer.py"),"--source",str(source),"--repo",REPO,"--sortie",str(intermediate),"--work-id",id]
        if vocals:arguments.extend(["--voix",str(vocals)])
        log=directory/"traitement.log"
        with log.open("w",encoding="utf-8") as f:
            subprocess.run(arguments,stdout=f,stderr=subprocess.STDOUT,check=True)
        update(id,status="compose",message="Recomposition locale de la bouche et réintégration du son original.")
        with log.open("a",encoding="utf-8") as f:
            subprocess.run([FINISH_PY,str(HERE/"finaliser.py"),"--source",str(source),"--synchro",str(intermediate),"--sortie",str(result)],stdout=f,stderr=subprocess.STDOUT,check=True)
        if not result.is_file() or not result.stat().st_size:raise RuntimeError("Aucun fichier final produit.")
        report=re.search(r"Images : (\d+); retouchées : (\d+); sans détection fiable : (\d+)",log.read_text(encoding="utf-8",errors="replace"))
        message="Export terminé. Vérifiez les mouvements des lèvres dans le moniteur."
        if report:message+=f" Images retouchées : {report[2]} / {report[1]}. Détection incertaine : {report[3]} (images originales conservées)."
        update(id,status="complete",message=message)
    except Exception:
        update(id,status="failed",message="Le moteur n'a pas terminé le rendu. Consultez traitement.log dans local_jobs sur l'ordinateur; les fichiers sources n'ont pas été écrasés.")
    finally:
        # Les fichiers de travail contiennent une copie de la source. Le modèle reste intact.
        scratch=pathlib.Path(REPO)/"meyden_work"/id
        if scratch.is_dir():shutil.rmtree(scratch,ignore_errors=True)

@app.post("/api/jobs",status_code=202)
async def create_job(req:Request):
    authorize(req)
    if not READY:raise HTTPException(503,REASON)
    try:length=int(req.headers.get("content-length","0"))
    except ValueError:raise HTTPException(400,"Taille de requête invalide.")
    if length>2*MAX_FILE+1024*1024:raise HTTPException(413,"Importation trop volumineuse.")
    with LOCK:
        if any(j["status"] in ("uploaded","sync","compose") for j in JOBS.values()):raise HTTPException(409,"Un traitement est déjà en cours.")
        id=uuid.uuid4().hex
        JOBS[id]={"id":id,"status":"uploaded","message":"Préparation de la vidéo."}
    directory=SAVED/id
    directory.mkdir()
    try:
        async with req.form(max_files=2,max_fields=2) as form:
            video=form.get("video")
            voice=form.get("vocals")
            if not isinstance(video,UploadFile):raise HTTPException(400,"Vidéo manquante.")
            ext=pathlib.Path(video.filename or "").suffix.lower()
            if ext not in (".mp4",".mov",".webm"):raise HTTPException(400,"Format vidéo non pris en charge.")
            source=directory/("source"+ext)
            await save_file(video,source)
            media=inspect_media(source)
            kinds={s.get("codec_type") for s in media.get("streams",[])}
            if not {"video","audio"}.issubset(kinds):raise HTTPException(400,"La vidéo doit comporter une image et une piste audio originale.")
            vocals=None
            if voice:
                if not isinstance(voice,UploadFile):raise HTTPException(400,"Piste vocale invalide.")
                ext=pathlib.Path(voice.filename or "").suffix.lower()
                if ext not in (".wav",".mp3",".m4a",".flac",".ogg",".aac"):raise HTTPException(400,"Format audio non pris en charge.")
                vocals=directory/("vocals"+ext)
                await save_file(voice,vocals)
                if not any(s.get("codec_type")=="audio" for s in inspect_media(vocals).get("streams",[])):raise HTTPException(400,"La piste vocale ne contient pas d'audio.")
        threading.Thread(target=pipeline,args=(id,source,vocals),daemon=True).start()
        return {"id":id,"status":"uploaded"}
    except HTTPException:
        shutil.rmtree(directory,ignore_errors=True)
        with LOCK:JOBS.pop(id,None)
        raise
    except Exception:
        shutil.rmtree(directory,ignore_errors=True)
        with LOCK:JOBS.pop(id,None)
        raise HTTPException(400,"Échec de l'importation locale.")

@app.get("/api/jobs/{id}")
def status(id:str,req:Request):
    authorize(req);return get_job(id)

@app.get("/api/jobs/{id}/result")
def download(id:str,req:Request):
    authorize(req)
    j=get_job(id)
    if j["status"]!="complete":raise HTTPException(409,"Le fichier n'est pas prêt.")
    file=SAVED/id/"MEYDEN_LipSync_FINAL.mp4"
    if not file.is_file():raise HTTPException(404,"Le résultat a été supprimé du disque.")
    return FileResponse(file,media_type="video/mp4",filename="MEYDEN_LipSync_FINAL.mp4")

@app.delete("/api/jobs/{id}")
def delete(id:str,req:Request):
    authorize(req)
    with LOCK:
        j=JOBS.get(id)
        if not j:raise HTTPException(404,"Traitement introuvable.")
        if j["status"] not in ("complete","failed"):raise HTTPException(409,"Un traitement actif ne peut pas être effacé.")
        shutil.rmtree(SAVED/id)
        del JOBS[id]
    return {"deleted":True}

app.mount("/",StaticFiles(directory=ROOT/"web",html=True),name="web")

if __name__=="__main__":
    import uvicorn
    preflight()
    print("\nMEYDEN LipSync Studio\nhttp://127.0.0.1:8765\nJeton local (ne pas partager):",TOKEN,"\n",REASON,flush=True)
    uvicorn.run(app,host="127.0.0.1",port=8765,log_level="warning")

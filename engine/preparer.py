"""Préparation et lancement local de MuseTalk 1.5. Aucun service payant."""
import argparse, json, pathlib, shutil, subprocess, sys, uuid, re
from fractions import Fraction

def run(args, **kwargs):
    subprocess.run([str(x) for x in args], check=True, **kwargs)

def video_info(file):
    result = subprocess.check_output(["ffprobe","-v","error","-select_streams","v:0","-show_entries","stream=width,height,avg_frame_rate,nb_frames,duration","-of","json",str(file)], text=True)
    s = json.loads(result)["streams"][0]
    fps = Fraction(s["avg_frame_rate"])
    count = int(s["nb_frames"]) if s.get("nb_frames","N/A").isdigit() else round(float(s["duration"])*float(fps))
    return count, fps, s["width"], s["height"]

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--source", required=True, type=pathlib.Path)
    p.add_argument("--repo", required=True, type=pathlib.Path, help="Dossier officiel MuseTalk déjà installé")
    p.add_argument("--voix", type=pathlib.Path, help="Voix isolée et synchronisée sur le début du clip (facultative)")
    p.add_argument("--sortie", type=pathlib.Path, default=pathlib.Path("musetalk_intermediaire.mp4"))
    p.add_argument("--preparation-seule", action="store_true")
    p.add_argument("--work-id", help="Identifiant local de traitement (32 chiffres hexadécimaux)")
    a=p.parse_args()
    source=a.source.resolve()
    repo=a.repo.resolve()
    output=a.sortie.resolve()
    if not source.is_file() or not (repo/"scripts"/"inference.py").is_file():
        p.error("Vérifier le fichier source et le dossier MuseTalk.")
    if output == source or output.exists():
        p.error("La sortie doit être un nouveau fichier; aucune écriture sur l'original.")
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        p.error("FFmpeg et FFprobe doivent être sur le PATH.")
    count,fps,w,h=video_info(source)
    duration=float(Fraction(count)/fps)
    work_id=a.work_id or uuid.uuid4().hex
    if not re.fullmatch(r"[a-f0-9]{32}",work_id): p.error("Identifiant de travail invalide.")
    work=pathlib.Path("meyden_work")/work_id
    (repo/work).mkdir(parents=True,exist_ok=False)
    shutil.copyfile(source,repo/work/"input.mp4")
    driver=a.voix.resolve() if a.voix else source
    # Garde le début de la voix à t=0; la bande originale sera remultiplexée à la fin.
    run(["ffmpeg","-v","error","-i",driver,"-map","0:a:0","-vn","-ac","1","-ar","16000","-c:a","pcm_s16le","-af","apad","-t",f"{duration:.9f}",repo/work/"driver.wav"])
    config={"meyden":{"video_path":(work/"input.mp4").as_posix(),"audio_path":(work/"driver.wav").as_posix(),"result_name":"lipsync.mp4"}}
    (repo/work/"config.json").write_text(json.dumps(config,indent=2),encoding="utf-8")
    print(f"Source: {count} images, {float(fps):.3f} ips, {w}x{h}, {duration:.3f}s.")
    print("Fichiers préparés:",repo/work)
    if a.preparation_seule: return
    for f in ("models/musetalkV15/unet.pth","models/musetalkV15/musetalk.json"):
        if not (repo/f).is_file(): p.error("Modèle absent: "+f)
    try:
        import torch
        if not torch.cuda.is_available(): p.error("Carte NVIDIA/CUDA non disponible dans cet environnement.")
    except ImportError: p.error("Activer d'abord l'environnement MuseTalk.")
    run([sys.executable,"-m","scripts.inference","--inference_config",(work/"config.json").as_posix(),"--result_dir",(work/"results").as_posix(),"--unet_model_path","models/musetalkV15/unet.pth","--unet_config","models/musetalkV15/musetalk.json","--version","v15","--ffmpeg_path",str(pathlib.Path(shutil.which("ffmpeg")).parent),"--use_float16","--batch_size","4"],cwd=repo)
    rendered=repo/work/"results/v15/lipsync.mp4"
    if not rendered.is_file(): raise RuntimeError("MuseTalk n'a pas produit le MP4 attendu. Consulter ses logs.")
    shutil.copyfile(rendered,output)
    print("Intermédiaire :",output)

if __name__=="__main__":
    main()

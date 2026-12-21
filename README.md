# MEYDEN LipSync Studio

Interface HTML/CSS/JavaScript statique et moteur Python local. Aucun appel API de génération payant. Version 1.1 de travail.

## Pilote de calcul en ligne gratuit (non commercial)

Le notebook `web/MEYDEN_LipSync_Cloud.ipynb` fournit un parcours de test personnel dans Kaggle, sans installation sur l'appareil. Télécharger depuis le studio web, ouvrir un notebook privé Kaggle, importer le fichier, activer un GPU T4/P100 et Internet, ajouter les médias uniquement comme données privées, puis exécuter les cellules. Télécharger le MP4 final et le comparer à l'original dans le studio. Le GPU gratuit dépend du quota et de la disponibilité. Aucun appel à des API de génération payantes. Ce pilote n'est **pas** un moteur connecté automatiquement à Vercel et n'a pas été exécuté de bout en bout sur Kaggle.

Kaggle limite ses services aux usages personnels non commerciaux : https://www.kaggle.com/terms. Ne jamais publier le notebook, la source ni les résultats. Vercel ne reçoit aucun média. Un hébergement GPU intégré reste à valider ; Hugging Face ZeroGPU permet sous conditions les comptes personnels dont l'adresse est validée et l'ancienneté dépasse 30 jours, avec quota quotidien : https://huggingface.co/docs/hub/en/spaces-zerogpu.

## Architecture

- `web/` : hébergement statique Vercel, import, moniteur, connexion, suivi, export.
- `engine/` : serveur FastAPI lié à 127.0.0.1. Lance MuseTalk 1.5 puis une recomposition péribuccale, remet l'audio original sans réencodage. Il refuse d'accepter une vidéo tant que les prérequis n'ont pas passé le contrôle.
- `local_jobs/` : fichiers de travail privés, exclus de Git. Pas de transfert de vidéo à GitHub/Vercel.

**Vercel ne réalise pas l'inférence GPU.** Il distribue seulement l'interface. Vous pouvez aussi utiliser l'interface intégralement en local, sans connexion Vercel.

## 1 — Installer les modèles localement

Sur Windows ou Linux doté d'un GPU NVIDIA, installer FFmpeg (les commandes `ffmpeg` et `ffprobe` doivent fonctionner dans un terminal). Suivre les instructions d'installation et télécharger les poids de MuseTalk 1.5 depuis :
- https://github.com/TMElyralab/MuseTalk
- https://huggingface.co/TMElyralab/MuseTalk

Créer un environnement de finition séparé afin de ne pas perturber MuseTalk :

```
conda create -n meyden-finition python=3.10
conda activate meyden-finition
pip install "numpy<2" "mediapipe==0.10.21"
python -c "import cv2, mediapipe, numpy"
```

Installer le petit serveur dans un troisième environnement Python, par exemple :

```
conda create -n meyden-studio python=3.11
conda activate meyden-studio
pip install -r engine/requirements.txt
```

## 2 — Démarrer le moteur

Sur Windows, le lanceur `DEMARRER_WINDOWS.ps1` demande les chemins lors du premier démarrage puis relance le moteur avec ces paramètres. Exécuter `.\DEMARRER_WINDOWS.ps1` dans PowerShell; ajouter `-Configurer` pour réinitialiser la configuration. Ou, depuis le dossier du projet, adapter les trois chemins ci-dessous aux chemins réels. Pour trouver le Python d'un environnement, activez-le et exécutez `python -c "import sys; print(sys.executable)"`.

PowerShell (exemple, à adapter) :

```powershell
$env:MEYDEN_MUSETALK_REPO = "C:\MuseTalk"
$env:MEYDEN_MUSE_PYTHON = "C:\Users\VOTRE_NOM\miniconda3\envs\MuseTalk\python.exe"
$env:MEYDEN_FINISH_PYTHON = "C:\Users\VOTRE_NOM\miniconda3\envs\meyden-finition\python.exe"
# Facultatif : uniquement si vous utilisez l'interface hébergée sur Vercel.
$env:MEYDEN_ALLOWED_ORIGIN = "https://VOTRE-PROJET.vercel.app"
conda activate meyden-studio
python engine/server.py
```

Sur Linux, utiliser les mêmes variables avec `export` et les chemins Unix.

Ouvrir http://127.0.0.1:8765 dans le navigateur sur LE MÊME ordinateur ; copier le jeton du terminal dans le studio et cliquer sur « Connecter le moteur ». Importer la vidéo et éventuellement la voix isolée (synchronisée avec t=0 du clip). Démarrer le traitement puis regarder le résultat et exporter le MP4.

## 3 — GitHub / Vercel

Créer un nouveau dépôt (ne jamais y mettre de médias ni de poids de modèles). Déposer tous les fichiers de ce projet, y compris .gitignore. Sur Vercel, importer ce dépôt et choisir **Root Directory = web**, Framework Preset = Other, aucune commande de build ou d'installation nécessaire ; laisser l'output directory par défaut. Utiliser l'URL HTTPS exacte déployée dans MEYDEN_ALLOWED_ORIGIN et relancer le moteur. L'application hébergée appelle uniquement le moteur loopback de l'ordinateur sur lequel le navigateur est ouvert ; elle ne peut pas atteindre automatiquement le PC depuis un téléphone. Autoriser l'accès loopback dans le navigateur si une demande apparaît. En cas de blocage, utiliser le studio local direct.

La configuration Vercel ne nécessite aucun serveur GPU, aucun secret ni API payante. L'hébergement Hobby Vercel est prévu pour les usages personnels/non commerciaux suivant ses conditions. Pour un studio commercial, utiliser le plan Vercel approprié ou simplement utiliser le studio local.
https://vercel.com/docs/functions/limitations
https://vercel.com/legal/terms

## 4 — Limites et validation

- Le moteur est expérimental : les scripts ont été vérifiés côté intégration, mais le rendu GPU complet de la vidéo n'a pas été exécuté dans l'environnement de création. Valider sur une vidéo courte puis la vidéo complète.
- On préserve cadence et dimensions d'origine dans la recomposition. Le rendu est refusé si celles de l'intermédiaire ne correspondent pas. Le masque autour des lèvres est volontairement conservateur. Les images sans détection fiable sont conservées à l'identique, donc certains passages peuvent rester désynchronisés. Les clignements, orientations extrêmes et éclairages changés doivent être vérifiés.
- Le résultat H.264 sans perte peut occuper beaucoup d'espace disque. Une piste de chant isolée améliore souvent la qualité. La piste audio de sortie est toujours celle de la source, copiée sans réencodage.
- GPU, RAM et espace disque requis, surtout pour les clips longs. Aucune garantie de coût d'électricité ou de matériel. Aucun abonnement de génération n'est requis.
- Le jeton de session reste sur l'ordinateur ; ne jamais le partager, ne jamais exposer le port 8765 à Internet. Pour une origine cloud, le serveur n'autorise que l'origine HTTPS configurée.
- Le traitement s'effectue séquentiellement. Garder le serveur ouvert. Le suivi est réinitialisé à chaque redémarrage ; les anciens résultats restent dans local_jobs jusqu'à suppression manuelle.

Respecter les licences des composants tiers de MuseTalk et les droits d'utilisation des médias.

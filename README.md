# MEYDEN LipSync Studio

Interface HTML/CSS/JavaScript statique et moteur Python local. Aucun appel API de génération payant. Version 3.2 pilote (branche de validation).

## MEYDEN Neural Voice — V3.2 pilote, issue #1

- Modèle externe open source **StemSplitio/htdemucs-onnx**, révision d54ed9eb60e258ea82131c6ee14578628816456a, fichier htdemucs_fp16weights.onnx (165 612 636 octets), SHA-256 d05c269d0178d2a72ad484b10b11dd370193fc923201c3b27a99f848745db70a. Licence MIT annoncée par la fiche du modèle ; attribution Demucs (Meta). https://huggingface.co/StemSplitio/htdemucs-onnx
- Le worker browser télécharge ce fichier exact depuis Hugging Face (aucun compte requis), ou reçoit un fichier local, puis contrôle sa taille et son SHA-256. Le runtime ONNX Runtime Web 1.22.0 est épinglé dans package-lock et servi depuis le déploiement. Aucun média n'est transmis. La piste originale AAC reste indépendante.
- Décodage AAC stéréo 44,1 kHz, fenêtre fixe 343 980 échantillons / 7,8 s, chevauchement 25 %, estimation des stems par ONNX et extraction de la ligne vocals (index 3). Le résultat d'analyse mono est rééchantillonné à 16 kHz puis transmis à Phonetics. Le résidu d'accompagnement est mix moins vocal estimé ; l'égalité de recomposition ne prouve pas l'isolation correcte. Écoute et sélection explicite avant utilisation dans AutoSync ; zéro proposition implique aucune retouche automatique.
- **Limite déterminante :** test natif ONNX Runtime CPU sur le clip privé intégré de 75,465 s : 13 segments, 3 328 000 échantillons de sortie, valeurs finies, durée inchangée, 74,8 s, pic RSS 6 298 Mio. Premier essai avec CPU arena par défaut interrompu par manque de mémoire au deuxième segment. Sans arena ni mem pattern, la séparation a fini. Aucune voix de référence, donc pas de SI-SDR réel ni certification de la qualité de séparation. Phonetics : 0 proposition retenue sur 7 547 trames, même avec la piste neuronale. Aucune synchronisation labiale complète démontrée.
- L'exécution navigateur et Android n'est pas validée ; le test de lancement Chromium local n'a pas pu démarrer (binaire absent). Une mémoire déclarée inférieure à 8 Gio bloque l'essai ; même au-dessus, la mémoire réelle peut être insuffisante. WebGPU avec repli WASM reste expérimental. Consentement avant chargement modèle, annulation du worker, expiration d'inactivité. Pas d'activation automatique dans le flux historique.
- Construction statique : `cd web && npm ci --ignore-scripts && npm run build`, sortie `web/dist` ; Vercel root web. Runtime et notices inclus dans la sortie. Le modèle est téléchargé à l'exécution plutôt que commis au dépôt. Le site local historique sans build ne distribue pas ce runtime. 73 tests Node réussis, dont 5 nouveaux tests d'adaptation (simulés, pas inférence browser). `tools/test_neural_model.py` reproduit le diagnostic natif avec votre fichier privé et le poids vérifié.
- Ne pas fusionner cette branche en production tant que le build Preview et une inférence browser réaliste n'ont pas été validés, et que la charge mémoire n'a pas été évaluée sur Android. Ne pas annoncer la synchronisation de 20 Go ni l'autonomie complète à ce stade.

## MEYDEN Voice Engine V1 — séparation d’analyse indépendante

Dans Pro Media V3.1, choisir un fichier compatible puis, dans Voice Engine, « Estimer la piste vocale ». Sans instrumental, le moteur calcule un résidu en recherchant les passages spectraux comparables éloignés dans le temps, puis estime un fond répétitif par percentile et filtre doux dans une STFT 1 024 échantillons / pas 256. Les signaux courts, silencieux ou insuffisamment répétitifs sont conservés. Avec un instrumental correspondant, le moteur estime le retard (±2 s) par corrélation multirésolution et le gain par blocs ; il refuse les pistes mal appariées, incohérentes, insuffisamment couvrantes ou de niveaux instables. L'annulation ne fonctionne précisément que lorsque les deux versions du mix correspondent réellement (phase, mastering, effets).

- Le worker local `pro-voice-worker.js` traite le PCM mono 16 kHz jusqu’à 180 s, fournit une progression annulable et calcule la chronologie acoustique existante. Les médias ne quittent pas le navigateur. `pro-stream.js` extrait l'AAC original par plages, puis décode la petite piste audio d’analyse. La vidéo n’est pas chargée entièrement.
- Deux lecteurs permettent d’écouter le résidu et l’accompagnement estimés ; export WAV du résidu. Le signal d'analyse conserve la durée ; la somme des deux sorties reconstitue le mix mono rééchantillonné à la précision flottante près. Cette propriété n’est pas une preuve de qualité de séparation. Le WAV d'écoute peut être atténué si nécessaire pour éviter l'écrêtage. Les paquets AAC originaux exportés dans le MOV ne sont **jamais** modifiés. Le résidu ne guide AutoSync que sur confirmation explicite après écoute et si des propositions phonétiques dépassent le seuil. Une voix isolée fournie par vous a priorité.
- Tests synthétiques à partir de deux pistes connues, 12 s : SI-SDR du résidu sans référence amélioré de **1,735 dB** (de -2,181 à -0,446 dB), amélioration modeste sur cette seule fixture. Annulation instrumentale exacte : SI-SDR 109,702 dB (fixture mathématique idéale, pas un enregistrement réel). Test indépendant de retard de 109 échantillons et gain 0,73, refus d'instrumental sans rapport, préservation des signaux courts/silencieux.
- Diagnostic privé sur le clip de référence 75,465 s : 95,1 % des groupes spectraux ont des voisins comparables ; énergie du résidu 28 % de celle du mix, erreur maximale de recomposition 1,49 × 10⁻⁸. Pas de piste instrumentale ou voix de référence disponible durant le test : impossible de quantifier la qualité d’isolation réelle. Toujours zéro proposition phonétique au-dessus du seuil sur 7 547 trames. Ce n'est donc pas encore une séparation neuronale robuste ni un moteur de reconnaissance de chant. Aucun média privé n'est publié.
- Stress test audio synthétique de 170 s (2 min 50) : 2 720 000 échantillons, durée inchangée, erreur maximale 1,49 × 10⁻⁸ ; 4,843 s de calcul dans l’environnement Node de contrôle, RSS maximum de processus 418 808 Kio, pas une mesure sur Android ni un test de vidéo 20 Gio. Les 68 tests Node passent (`node --test tests/*.cjs`). L'autotest du navigateur utilise uniquement le mix synthétique et un clip AAC 4K court, pas un enregistrement privé.

## MEYDEN AutoSync V1 — proposition automatique de retouches Pro

- Dans Pro Media V3, importer un MP4/MOV AVC1/AAC SDR compatible, éventuellement une piste vocale isolée synchronisée, puis « Analyser automatiquement tout le clip ». Le moteur parcourt les échantillons indexés en ordre de présentation, sans charger le fichier en entier. Il réduit les images à 480 pixels de côté long pour analyser le visage ; le PNG final est toujours rendu à la définition source.
- `pro-auto.js` utilise le détecteur LBP frontal embarqué, exige un seul visage, associe la texture supérieure (hors lèvres) sur les images consécutives, re-détecte périodiquement, réinitialise sur changement de plan/perte, estime la zone de bouche par contraste puis l’ouverture approximative. Une forme vocale doit être stable et avoir un score suffisant. Les images sans détection, ambiguës, sans forme vocale fiable ou déjà proches sont conservées. La détection et les scores ne constituent pas des probabilités ni des repères anatomiques certifiés.
- `pro-audio-worker.js` exécute l'analyse acoustique locale dans un worker annulable. Aucun service distant ; la piste de sortie reste AAC originale et identique.
- Option `timed-lyrics.js` : des paroles françaises déjà chronométrées SRT/VTT peuvent servir à générer une chronologie approximative par règles de graphèmes et durée pondérée des formes. Les intervalles hors sous-titres et les cues trop denses sont protégés. Ce n’est ni une transcription des paroles, ni un alignement acoustique syllabe par syllabe. Une piste vocale isolée ou un modèle de reconnaissance validé peut être nécessaire.
- Le plan automatique accepte jusqu'à 10 800 images (limite de rendu), conserve des coordonnées/signatures réduites, trois aperçus max et un compteur d’images proposées/protégées. Vérifier les aperçus puis confirmer une fois le plan global. À l’export, chaque signature réduite est recalculée ; les corrections manuelles priment sur les automatiques. L’audit RGBA 8 bits hors masque et la vérification PNG/AAC après écriture restent obligatoires.
- L'autotest AutoSync intègre une proposition synthétique connue au pipeline de 4 images 4K/45 paquets AAC. Il ne mesure ni la reconnaissance du visage humain ni la qualité labiale d'un chant réel. Les tests Node couvrent le suivi sur texture synthétique, le rejet des cas ambigus et des cues invalides, et le plan >240 images.
- Diagnostic privé : 8 secondes du clip de référence à 30 i/s, raster 270 × 480, premier essai du suivi : 160 images avec zone et ouverture estimées mais aucune forme audio fiable ; le reste protégé. Analyse audio de l'intégralité du clip de 75,465 s : zéro forme acoustique retenue parmi 7 547 trames, même après accentuation centre/harmoniques. Aucun média réel n’est inclus dans le dépôt. L’automatisation phonétique fiable du chant et les textures labiales photoréalistes restent à développer. Le logiciel ne doit pas être considéré comme un remplaçant prêt pour la production de ces technologies. Validation réelle 20 Gio encore requise.

## MEYDEN Pro Stream V1 — rendu progressif en 4K, MOV 64 bits

- `web/pro-stream.js` relie la lecture des échantillons AVC source par plages, le décodage WebCodecs dans l’ordre de décodage puis de présentation, le compositing natif par tuile, le PNG 8 bits redécodé et audité, et l’écriture progressive dans un QuickTime MOV PNG/AAC. La limite d’entrée de l’index est 20 Gio, durée de rendu 180 s, 10 800 images et 4096 × 2160 pixels (ou surface équivalente). Source conventionnelle avec exactement une piste AVC1 SDR 8 bits compatible et une piste AAC mp4a, sans rotation, recadrage, pixels non carrés, montage complexe ni pré-roll. Les formats HDR/HEVC/ProRes ne sont pas pris en charge par le rendu actuel.
- Le fichier de sortie utilise une boîte mdat étendue, une table co64 par piste et le moov en fin de fichier. Les images PNG sont écrites individuellement ; seuls offsets, tailles et SHA-256 de chaque PNG sont gardés. Les chunks AAC originaux sont copiés par blocs, et les métadonnées audio sont conservées hors offsets. Limite théorique de sortie du logiciel 256 Gio, sous réserve de stockage et capacités réels. Après fermeture, relecture du fichier, comparaison des timestamps/dimensions et de chaque SHA-256 PNG stocké, des métadonnées audio et des octets AAC. L’identité des pixels signifie l’identité des RGBA décodés par le navigateur, pas conservation bit-à-bit du flux H.264, ni du HDR.
- Le panneau Pro permet de capturer une image de la source, dessiner une zone buccale, prévisualiser et valider une pose. Interpolation prudente d’ancres proches (0,4 s maximum) avec signatures visuelles, sans correction au-delà des intervalles approuvés. Le mode audio facultatif extrait l’AAC seul (max 64 Mio), décode en PCM et propose des visèmes via le modèle acoustique expérimental ; les candidats incertains entre les ancres sont ignorés. Une piste vocale isolée alignée peut être fournie. Pas de reconnaissance fiable du chant, d’alignement automatique des paroles ou de synthèse neuronale photoréaliste.
- Le bouton d’export écrit via l’API File System Access sur disque ou, si indisponible et supporté, via OPFS (stockage privé du navigateur) sous réserve de quota, puis permet le téléchargement de ce fichier vérifié. Le navigateur doit rester ouvert, disposer de mémoire suffisante pour les images natives et d’espace disque, possiblement très important. L’export strict n’est pas un MP4 H.264.
- Tests Node : 55 contrôles cumulés. Un vrai fichier MOV de contrôle 4K de 4 images/1 s et 45 paquets AAC a été écrit vers un fichier sur disque par le muxeur et relu avec audit SHA-256 ; FFmpeg a confirmé dimensions, durée, codec PNG, et empreintes RGB/AAC identiques aux données fournies au muxeur. Ce contrôle indépendant de conteneur ne démontre pas la synchronisation automatique. Autotest navigateur synthétique `web/pro-fixture.js` (1 s 4K, quatre images, AAC) couvre le décodage, la retouche d’une image, le PNG, l’écriture via un sink mémoire plafonné à 64 Mio exclusivement pour l’autotest, et la relecture des données. Fixture reproductible : `tools/build_pro_fixture.sh`. Le rendu réel utilise l’écriture progressive sur disque. Aucun rendu complet d’une source 20 Gio réelle ni clip 4K de 170 s n’a été validé.

## MEYDEN Pro Media V1 — fondations 4K / 20 Gio

Le cahier des charges cible les vidéoclips 4K Ultra HD de 2 min 50 et des sources de 10 à 20 Go. Ce module est une étape de l’architecture, pas encore un moteur de rendu automatique de fichiers de cette taille.

- `web/pro-media.js` indexe des fichiers MP4/MOV conventionnels jusqu’à 20 Gio (21 474 836 480 octets) avec lecture par plages `File.slice()` ; ignore le payload des grands `mdat`, lit les en-têtes 32 et 64 bits, les tables `stco/co64`, tailles, durées, PTS/DTS et images clés ; vérifie les offsets dans les plages mdat ; fournit une lecture individuelle des paquets (64 Mio maximum). Métadonnées 32 Mio maximum, 600 000 échantillons maximum par piste. Les fichiers fragmentés, descriptions non conventionnelles, tables compactes non prises en charge sont refusés explicitement.
- Le panneau Pro indique la taille, la résolution, le codec, la durée et le nombre d’échantillons ; peut vérifier des paquets du début, milieu et fin. Il propose une prévisualisation via URL objet, si le navigateur prend en charge le codec. La copie de l’original par blocs de 8 Mio vers le disque est disponible uniquement si le navigateur expose File System Access / showSaveFilePicker. Cette copie ne réalise aucune retouche.
- `web/pro-tile.js` calcule une tuile contenant la bouche approuvée et réintègre les pixels dans l’image RGBA native 4K, puis audite l’intégralité du masque à résolution originale. Test 3 840 × 2 160 : 7 770 pixels modifiés dans le masque, 8 284 180 hors masque audités, 0 modifié à l’extérieur. Il ne décode/encode pas encore une séquence 4K entière.
- Tests Node : 49 contrôles cumulés, dont un conteneur virtuel à offsets 64 bits et taille 20 Gio. Essai indépendant : vrai flux H.264 synthétique 4K de 4 images dans un fichier creux (sparse) de 21 474 836 480 octets logiques, 40 960 octets alloués ; lecture positionnelle réelle via fichier du 1er et dernier paquets vidéo à plus de 21 milliards d’octets, 1 693 octets d’index lus. Cela valide les offsets et l’index, pas la lecture de 20 Go de données vidéo réelles ni leur rendu. Sur le clip privé de 19 089 051 octets reçu, dimensions 576 × 1 024, 2 264 images, 3 252 paquets AAC, 73 375 octets d’index lus. Aucun média utilisateur publié.
- Reste à relier le décodeur indexé à la retouche par tuiles et à un muxeur avec sortie disque en streaming et offsets 64 bits, puis à la reconnaissance et au suivi labial automatique. Les modes historiques restent limités à leur propre capacité. La puissance matérielle et l’espace disque disponibles ne sont pas fournis par l’hébergement statique.

## MEYDEN Render Lossless V1 — MOV PNG, audit intégral et interpolation prudente

- Le mode strict décode le MP4 AVC/AAC original avec WebCodecs, applique uniquement les retouches validées de LipMotion, encode chaque image au format PNG 8 bits, redécode le PNG, compare chaque octet RGBA attendu puis vérifie les pixels hors masque contre l’image originale décodée. Pour les images sans correction, tous les pixels sont comparés. Une différence refuse le rendu. Ce contrôle définit l’identité par rapport aux pixels décodés dans ce navigateur, pas aux octets du flux H.264 ni à un autre décodeur.
- Le conteneur MOV (codec vidéo PNG indépendant par image, AAC original) est assemblé à partir de Blobs immuables et vérifie les tables vidéo, dimensions, durées, offsets et l’intégralité du track audio hors offsets ainsi que tous les octets AAC. Le navigateur prévisualise une image retouchée vérifiée ; le MOV PNG peut nécessiter un lecteur/logiciel de montage compatible. Ne pas confondre avec un MP4 H.264 sans perte.
- Limite sortie 2 Go, contrôlée pendant le calcul, indépendamment des limites source de Render V1. Sur un échantillon d’images du véritable clip à intervalles de cinq secondes, le PNG donne un ordre de grandeur de 1,5–1,7 Go pour les 2 264 images. Cela ne garantit ni la taille finale ni les capacités de mémoire et stockage d’un téléphone. Le bouton MP4 avec pertes reste disponible.
- Interpolation facultative : seulement entre deux poses approuvées, au plus 0,4 s d’écart, avec signatures proches et petits déplacements continus des régions. Chaque image intermédiaire est contrôlée par rapport à une signature interpolée avant retouche. Ni reconnaissance fiable du chant, ni traduction texte-visème automatique, ni détection anatomique parfaite. Les longues lacunes, changements de scène détectés et correspondances douteuses ne sont pas corrigés.
- Tests : 44 contrôles Node. FFmpeg a décodé le MOV PNG synthétique 18 images/66 paquets AAC, les empreintes du flux RGB avant/après assemblage et du flux AAC étaient identiques. Contrôle privé du conteneur avec la chronologie intégrale du vrai clip (images PNG noires répétées comme témoin, pas un résultat de lip-sync) : 2 264 images à 30 i/s, dimensions 576 × 1 024, 75,466016 s vidéo, 75,465011 s audio, 3 252 paquets AAC avec la même empreinte SHA-256. Aucun média utilisateur dans GitHub.

## MEYDEN Render V1 — MP4 local, plan d’images et piste AAC exacte

Le module `web/render-mp4.js` lit le MP4 conventionnel AVC1/AAC, les tables d’échantillons, les timestamps de composition (y compris les B-frames d’entrée), les listes d’édition et les offsets. Le module `web/render.js` décode en ordre de décodage via WebCodecs et vérifie l’ordre de présentation, applique les corrections explicites et encode en AVC avec la sortie au format AVC (pas Annex B). Il refuse les sorties réordonnées, les changements de configuration, images manquantes et durées incompatibles. Référence : https://www.w3.org/TR/webcodecs-avc-codec-registration/ . Disponibilité de l’encodeur selon le navigateur et l’appareil ; aucun appel à un service GPU distant.

- Importer un MP4/MOV AVC1/AAC compatible, une piste vidéo et une piste audio exactement. Limites : 128 Mo en entrée et en sortie, 3 minutes, 5 400 images, dimensions paires jusqu’à 2 073 600 pixels par image. Les MP4 fragmentés, transformations de rotation, recadrages, montages à plusieurs edits, pré-roll vidéo, pistes annexes et timelines discontinues sont refusés.
- Dans Vision, sélectionner et valider la région buccale sur une image native. Dans LipMotion, prévisualiser la déformation, puis « Ajouter la retouche au plan ». Une image doit avoir été modifiée et validée pour être ajoutée. Le plan contient au plus 240 retouches d’images, une par intervalle de présentation ; il ne propage ni région ni pose aux autres images. Un garde-fou de signature visuelle de la zone vérifie la correspondance entre image validée et image décodée. C’est une comparaison approximative de couleurs échantillonnées, pas une preuve cryptographique d’identité. Les retouches douteuses sont ignorées.
- Export/import d’un plan JSON local lié à l’empreinte SHA-256 du fichier vidéo. Le plan ne contient pas de médias complets. Les corrections sont conservées en mémoire pendant la session. Le fichier source reste sur l’appareil.
- « Copier l’original intact » retourne le même fichier sans lire ou réencoder ses octets. Pour un MP4 retouché, cocher explicitement le consentement au réencodage : **le contrôle d’identité hors masque ne porte que sur l’image RGBA avant encodage**. Le H.264 réencodé peut modifier les pixels ailleurs. Le diagnostic après encodage compare uniquement la première image décodée, à titre indicatif, pas toute la vidéo. Si toutes les retouches sont ignorées, le fichier original est retourné.
- Le nouveau MP4 reprend les échantillons AVC et leurs durées dans l’horloge source, ainsi que le track AAC complet et ses paquets originaux. L’audit reparcourt le MP4, compare les durées/timestamps vidéo, le nombre d’images, les dimensions et compare octet par octet les paquets et l’intégralité du track AAC (hors offsets de réimplantation). Le test privé de remultiplexage du vrai clip, avec un flux vidéo AVC de contrôle réencodé sans B-frames par FFmpeg, a conservé 2 264 images à 30 i/s, 576 × 1 024, 75,466016 s vidéo, 75,465011 s audio, et 3 252 paquets AAC ; empreintes SHA-256 audio identiques. Ce test valide l’assemblage, pas la synchronisation de ce clip. Aucune donnée média personnelle n’est déposée dans GitHub.
- Autotest navigateur : clip synthétique AVC/AAC de 18 images en 320 × 200, 1,5 s, 66 paquets AAC. Vérification du remux sans réencodage puis tentative de décodage/retouche/encodage WebCodecs d’une image. La disponibilité réelle du codec est indiquée séparément. Fixture reproductible : `bash tools/build_render_fixture.sh`.
- Tests automatisés : `node --test tests/test_compute.cjs tests/test_vision.cjs tests/test_audio.cjs tests/test_phonetics.cjs tests/test_voice_focus.cjs tests/test_lipmotion.cjs tests/test_render.cjs` (40 tests). Le remux de la fixture a aussi été décodé intégralement par FFmpeg. La reconnaissance fiable des phonèmes chantés, le suivi labial continu et la synthèse photoréaliste restent à développer ; ce pilote est un éditeur par corrections explicites.

## MEYDEN VoiceFocus V1 et LipMotion V1 — accentuation et déformation d’une image

### VoiceFocus : analyse de la voix dans un signal musical

Dans MEYDEN Audio, cocher « Accentuer la voix centrée (expérimental) » avant d’analyser. Le worker traite en mono/stéréo, 16 kHz, jusqu’à trois minutes. Le module original `web/voice-focus.js` calcule une STFT de 1 024 échantillons (pas 256), un gain fréquentiel centre/latéral et un gain harmoniques/transitoires par médianes locales. Il reconstruit par recouvrement-addition pondéré avec exactement la même longueur PCM ; il préserve une partie des transitoires. Le signal accentué est réservé à l’analyse, jamais à la bande son exportée. Les instruments au centre demeurent possibles, et les voix latérales peuvent être atténuées. Ce n’est ni une séparation de sources validée ni un modèle de reconnaissance de chant.

- Test synthétique stéréo : amélioration du rapport amplitude du signal centré / tonalité latérale de 15,83 dB, durée inchangée. Ce n’est pas une mesure de qualité de séparation musicale réelle.
- Sur le clip de référence, durée 75,465 s, rapport énergie centre/latéral 16,76 dB ; le signal est déjà très centré. Les 7 547 trames ont été analysées après accentuation. Encore zéro visème automatique retenu (6 646 incertaines, 901 peu actives). Le seuil de rejet n’a pas été abaissé ; une piste vocale réellement isolée ou un modèle de reconnaissance validé serait nécessaire.

### LipMotion : retouche contrôlée de texture

Dans MEYDEN Vision, analyser une image, sélectionner une ellipse entourant les lèvres et valider la zone. Le module transmet uniquement l’image RGBA native de cette position (maximum 2 073 600 pixels, pas de sous-échantillonnage silencieux). Dans LipMotion, choisir une pose et estimer l’ouverture actuelle, régler l’intensité et lancer la prévisualisation. Si une pose Phonetics réelle (non fixture) existe à l’instant validé, elle peut être explicitement appliquée. Aucune retouche n’est effectuée automatiquement sur une région non validée, sur une pose KEEP/REST ou avec une intensité de zéro.

- `web/lipmotion.js` déforme la texture déjà présente par rééchantillonnage bilinéaire inverse à l’intérieur d’un masque elliptique adouci. Les échelles sont bornées et la déformation s’annule à la bordure. Le compositing passe par MEYDEN Compute (WebGPU, WebAssembly ou CPU effectif). Un audit indépendant valide l’égalité des octets RGBA hors masque et celle de tous les canaux alpha. Une violation refuse le résultat.
- Autotest : image synthétique 320 × 200, 7 770 pixels modifiés dans le masque, 53 780 hors masque préservés ; zone non validée intégralement intacte.
- Test privé sur une image native du clip (576 × 1 024) à environ 60 s, avec région manuellement choisie pour l’essai : 1 369 pixels modifiés dans le masque, 587 809 hors masque inchangés, zéro canal alpha modifié. Aucun média utilisateur publié.
- Le masque reste une ellipse validée et ne constitue pas une segmentation anatomique parfaite. La déformation n’invente pas de dents ni de langue, et n’est pas une synthèse photoréaliste. L’export PNG ne porte que sur une image. La vérification RGBA ne couvre pas un futur réencodage vidéo. Le module Render V1 accepte des corrections d’images explicites ; synchronisation automatique et continuité des régions restent à développer.
- Tests : `node --test tests/test_compute.cjs tests/test_vision.cjs tests/test_audio.cjs tests/test_phonetics.cjs tests/test_voice_focus.cjs tests/test_lipmotion.cjs` (34 contrôles cumulés).

## MEYDEN Phonetics V1 — projection acoustique expérimentale

Lancer l’analyse dans MEYDEN Audio puis ouvrir **Construire les formes de bouche**. Le calcul s’exécute dans le navigateur, dans un worker si disponible. Aucune API, aucun poids neuronal externe, aucun transfert de voix ou de vidéo. Le module est un prototype de classificateur par références acoustiques : il ne transcrit pas les paroles et ne constitue pas une reconnaissance fiable de phonèmes en conditions réelles.

- `web/phonetics.js` génère 120 références synthétiques par modèle source-filtre (7 familles de voyelles, variantes de formants et de fréquence fondamentale). Les fréquences sont des paramètres de conception approximatifs, non des moyennes populationnelles certifiées. Les 24 bandes log-mel sont normalisées en gain ; une distance spectrale et une marge entre classes rejettent les correspondances ambiguës. Les scores ne sont pas des probabilités.
- 13 poses de bouche contrôlables : A, É/È, I, O, OU, U, EU, M/B/P, F/V, S/Z, CH/J, L/T/D/N et une pose arrière K/G/R (13 classes en tout), plus KEEP (incertain) et REST (faible activité). Seules les sept familles vocaliques disposent de références synthétiques automatiques. Les autres peuvent être annotées manuellement ou calibrées à partir d’exemples actifs sélectionnés. Une étiquette phonétique n’est pas une transcription et une même forme peut représenter plusieurs sons.
- L’utilisateur choisit les bornes de l’intervalle en millisecondes vidéo et applique une correction. La calibration crée trois références spectrales à partir de 60–2 000 ms annotées sur la piste ; elle n’entraîne aucun réseau et reste limitée à la session.
- Export JSON : forme par trame (10 ms), origine, candidat, score, segments, paramètres de pose (ouverture, largeur, arrondissement, dents) et poids de retouche. KEEP/REST ont un poids de zéro. Une retouche automatique proposée n’est pas une validation. Une correction manuelle a son propre statut ; la fermeture M/B/P est respectée. Les timestamps négatifs et au-delà de la vidéo devront être tronqués par le futur moteur de rendu.
- Autotest : sept voyelles synthétiques avec un pitch et une échelle de formants différents des références, silence et tonalité 440 Hz. Six voyelles sur sept retenues au centre, silence préservé et tonalité rejetée. Ce test ne mesure pas la qualité de reconnaissance sur la parole naturelle. Sur le clip de référence mixé, aucune des 7 547 trames n’a atteint le seuil de proposition ; toutes restent à préserver. La calibration vocale et/ou un vrai modèle phonétique validé sont nécessaires. Aucun rendu labial n’est effectué.
- `node --test tests/test_compute.cjs tests/test_vision.cjs tests/test_audio.cjs tests/test_phonetics.cjs` : 24 tests cumulés. Références scientifiques de contexte : https://doi.org/10.1016/j.specom.2007.06.004 (variabilité des voyelles françaises) et https://doi.org/10.1016/j.specom.2017.07.001 (ambiguïté phonèmes/visèmes).

## MEYDEN Audio V1 — extraction sans réencodage et analyse acoustique

Importer la vidéo et éventuellement une piste vocale isolée déjà calée sur le début vidéo. Ouvrir **Analyser la piste sonore**. Aucune transmission de média à GitHub, Vercel ou un service tiers. L'interface utilise un worker local pour l'extraction et le DSP, et le décodeur Web Audio du navigateur pour convertir l'entrée en PCM. Les capacités de décodage dépendent de l'appareil. Limite de protection : 128 Mo par fichier, 10 minutes PCM.

- `web/audio-mp4.js` : lecteur ISO-BMFF et extracteur de la première piste AAC non chiffrée des MP4/MOV classiques (non fragmentés). Remultiplexage en M4A sans réencodage ; recopie des paquets, de la table temporelle et des listes d'édition, correction des offsets. Fichiers chiffrés, fragmentés ou tables non compatibles : refus explicite. Si l'extraction échoue, l'analyse tente le décodage direct par le navigateur. Pour le clip de référence, 3 252 paquets, stéréo 44,1 kHz, durée 75,465 s ; empreinte SHA-256 du flux compressé extrait identique à l'original, vérifiée par FFmpeg : `1a8ad432853be7d7f9e64aac9e6547f122ec21f1346c4d330776f6d1430c6ed3`. La vidéo de référence n'est pas incluse dans le dépôt.
- `web/audio.js` : DSP original (moyenne des canaux mono, rééchantillonnage sinc à 16 kHz, filtrage d'activité 90–4200 Hz, FFT, 24 bandes log-mel et 13 MFCC sur le signal rééchantillonné, fenêtre 25 ms et pas 10 ms). Seuil d'activité acoustique adaptatif ou manuel. Le signal mixé reste mixé ; aucune reconnaissance de phonèmes, séparation voix/musique ni synchronisation labiale dans Audio V1.
- `web/audio-ui.js` / `web/audio-worker.js` : forme d'onde réelle, zones d'activité, lecteur, offset relatif à la vidéo (±5 s), export audio original M4A, analyse JSON et WAV mono filtré (un outil d'analyse, pas une nouvelle bande son). Les durées décodées peuvent différer légèrement suivant le navigateur ; le studio affiche la comparaison à la durée de présentation MP4 et exige une vérification du calage.
- `tests/test_audio.cjs` : copie octet par octet des paquets, conservation des listes d'édition, validation du conteneur, antirepliement, trames et tonalité, silence, offset et WAV. Autotest browser avec un MP4 synthétique original (image noire, silence, tonalité de 440 Hz), régénérable par `bash tools/build_audio_fixture.sh` si FFmpeg est disponible. Aucun clip utilisateur n'est publié avec les tests.
- Le JSON fournit les données acoustiques destinées à un futur moteur phonétique. Il ne contient pas de transcription ni de prétendus visèmes ; seules des mesures de signal.

## MEYDEN Vision V1 — repérage expérimental, local au navigateur

Importer la vidéo dans le moniteur, puis ouvrir **Analyser le visage et les lèvres**. Choisir un instant, analyser l'image ou balayer à raison d'une image toutes les deux secondes (intervalle plus long au-delà de 120 échantillons). L'ellipse orange est une proposition de région buccale, pas un contour anatomique exact. Le détecteur frontal utilise le modèle LBP d'OpenCV 4.x, fourni dans `third_party/opencv` avec sa licence Apache-2.0 ; téléchargement depuis le même déploiement et aucun appel à une API tierce. Notre lecteur LBP, l'estimation adaptative par contraste/couleur, l'association temporelle et le suivi par corrélation de texture sont implémentés dans `web/vision.js`.

- Si une détection manque ou est incorrecte, cliquer sur **Sélectionner la bouche**, tracer précisément une zone sur l'image et **Valider la zone**. Une validation ne concerne que l'image affichée.
- **Suivre 2 secondes** recherche des correspondances de texture autour de la zone validée à 5 échantillons/seconde et s'arrête en cas de correspondance insuffisante. Chaque résultat est une nouvelle proposition non validée.
- Export JSON des mesures normalisées et de leur statut (y compris `approved: true` pour la validation explicite par l'utilisateur). Aucun fichier vidéo n'est réencodé ni modifié dans cette étape.
- Plans lointains, rotation de tête, éclairage fort ou occultation : détections souvent manquantes. Les estimations ne doivent pas être utilisées pour retoucher sans confirmation. Le test sur le clip de référence a proposé 5 régions sur 15 images échantillonnées, non validées ; la couverture automatique ne suffit pas pour une production.
- `node --test tests/test_vision.cjs` vérifie l'absence de faux visage sur une image uniforme, le masque hors-zone nul, le suivi d'une texture synthétique translatée, la rupture de suivi, et les coordonnées. Le test synthétique de suivi n'atteste pas de la réussite sur chaque plan réel. `python tools/build_vision_model.py` régénère le module de paramètres.
- La connexion à MEYDEN Compute et un modèle de nouveaux mouvements labiaux guidés par l'audio constituent des étapes distinctes. Le module ne synchronise pas encore les lèvres.

## MEYDEN Compute V1 — moteur autonome

Dans le studio HTTPS, cliquer sur **Tester mon appareil**. Ce test n'envoie aucun média ni aucune image à un serveur. Il calcule une recomposition RGBA sur une image synthétique de 576 × 1 024 pixels. Le noyau WebGPU (WGSL) utilise l'adaptateur réel exposé par le navigateur, avec repli vers un noyau WebAssembly original et JavaScript CPU. Les résultats sont comparés octet par octet au calcul de référence, notamment les pixels hors masque.

- `web/compute.js` : API `new MeydenCompute.Compute()`, `blend(sourceRGBA, editedRGBA, mask, {backend:"auto",check:true})`, `selfTest()`. Les images RGBA (4 octets/pixel) ont les mêmes dimensions; le masque contient un octet (0–255) par pixel. Le calcul arrondit `(source*(255-mask)+edited*mask+127)/255` vers le bas, composante par composante. Pour un masque nul, tous les octets d'origine restent identiques. Limite de 2 073 600 pixels par lot; le moteur répartit le calcul GPU si nécessaire.
- `web/compute-ui.js` : diagnostic WebGPU, WebAssembly, WebCodecs/H.264, test de performance incluant initialisation et transferts, prévisualisations de test et rapport réel.
- `tests/test_compute.cjs` : tests Node.js (exécuter `node --test tests/test_compute.cjs`). Le test WebGPU réel doit être fait dans un navigateur compatible; Node sans adaptateur teste la bascule CPU.
- Le module WebAssembly (octets intégrés) est un noyau original et ne charge aucune dépendance. La directive CSP `wasm-unsafe-eval` permet uniquement la compilation WebAssembly (pas d'évaluation JS arbitraire).
- Le test de composition n'est pas une synchronisation labiale, ni un export vidéo. Les modules d'analyse phonétique, détection faciale, inference et remultiplexage doivent être intégrés séparément. Aucune prétention de pouvoir créer une carte physique ou remplacer un GPU. Une disponibilité WebGPU peut désigner un adaptateur logiciel; le diagnostic l'indique quand le navigateur le communique.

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

Le noyau WebAssembly est reproductible : `tools/compute_kernel.wat` décrit sa fonction, et `python tools/build_compute_wasm.py` produit la séquence d'octets intégrée à `web/compute.js`. Aucun compilateur ou package externe nécessaire pour régénérer ces octets.

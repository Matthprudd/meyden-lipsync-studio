#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp="$(mktemp -d)";trap 'rm -rf "$tmp"' EXIT
node - "$tmp/source.rgba" <<'JS'
const fs=require("fs"),L=require("./web/lipmotion.js"),f=L.fixture(),w=3840,h=2160,a=Buffer.alloc(w*h*4);
for(let i=0;i<a.length;i+=4){a[i]=72;a[i+1]=78;a[i+2]=84;a[i+3]=255;}
for(let y=0;y<f.h;y++)a.set(f.src.subarray(y*f.w*4,(y+1)*f.w*4),((980+y)*w+1760)*4);
fs.writeFileSync(process.argv[2],a);
JS
ffmpeg -hide_banner -loglevel error -f rawvideo -pixel_format rgba -video_size 3840x2160 -framerate 4 -i "$tmp/source.rgba" -f lavfi -i 'sine=frequency=440:sample_rate=44100:duration=1' -vf 'loop=3:size=1:start=0' -frames:v 4 -c:v libx264 -profile:v high -preset ultrafast -threads 2 -pix_fmt yuv420p -bf 0 -g 4 -crf 18 -c:a aac -b:a 64k -t 1 -movflags +faststart -y "$tmp/fixture.mp4"
python - "$tmp/fixture.mp4" <<'PY'
import base64,sys
s=base64.b64encode(open(sys.argv[1],"rb").read()).decode()
region={"x":(1760+.24*320)/3840,"y":(980+.3*200)/2160,"w":.52*320/3840,"h":.4*200/2160}
import json
open("web/pro-fixture.js","w").write('/* Original synthetic 4K 1 s fixture; no personal media. */\n(function(root){const v={base64:"'+s+'",region:'+json.dumps(region,separators=(',',':'))+'};if(typeof module!=="undefined"&&module.exports)module.exports=v;else root.MeydenProFixture=v;})(globalThis);\n')
PY

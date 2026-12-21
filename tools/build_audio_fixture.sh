#!/usr/bin/env bash
# Generates the original synthetic fixture used by Audio V1 self-tests.
set -euo pipefail
cd "$(dirname "$0")/.."
f="$(mktemp --suffix=.mp4)"
trap 'rm -f "$f"' EXIT
ffmpeg -v error -f lavfi -i 'color=c=black:s=32x32:r=5:d=1.6' -f lavfi -i 'aevalsrc=if(between(t\,0.3\,1.1)\,0.3*sin(2*PI*440*t)\,0):s=44100:d=1.6' -c:v libx264 -pix_fmt yuv420p -c:a aac -b:a 48k -shortest -movflags +faststart "$f" -y
python - "$f" <<'PY'
from pathlib import Path
import base64,sys
s=base64.b64encode(Path(sys.argv[1]).read_bytes()).decode()
Path("web/audio-test-fixture.js").write_text('/* Original synthetic black image + 440 Hz test tone and silence. No user media. */\n(function(root){const fixture="'+s+'";if(typeof module!=="undefined"&&module.exports)module.exports=fixture;else root.MeydenAudioFixture=fixture;})(globalThis);\n')
PY

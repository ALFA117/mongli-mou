#!/bin/zsh
# Recorrido cinematográfico de Mongli.mou: imágenes locales con FLUX.2 Klein, profundidad y cámara 2.5D.
set -e
R=${0:A:h:h:h}  # raíz del repo (este script vive en arte/<carpeta>/)
S=${SCROLL_CINE_SCRIPTS:-$HOME/.claude/skills/scroll-cine/scripts}
PY=~/.cache/mflux-venv/bin/python
D=$R/arte/cine
P=$R/public/cine
mkdir -p $D/raw $P
STYLE="cinematic film still, lush tropical rainforest, deep emerald greens with warm banana-yellow glowing light, volumetric mist, 35mm anamorphic lens, shallow depth of field, rich detail, no text, no letters, no logos, no people"
typeset -A PR MOV FZ SEED
PR[hero]="view from a high jungle branch at dusk, a glowing banana-yellow fruit hanging on a vine very close in the foreground, layered giant trees in the middle, misty mountain ridges fading in the background, $STYLE"
PR[e1]="ancient knotted jungle vines and old rusty iron chains hanging very close in the foreground, tangled dark tree trunks in the middle, a faint warm light glowing far in the background, $STYLE"
PR[e2]="a single monkey hand print pressed into wet green moss on an ancient stone slab carved with geometric glyphs glowing soft yellow in the foreground, ferns in the middle, overgrown temple ruins fading in the background, $STYLE"
PR[e3]="a long rope suspension bridge with wooden planks starting in the foreground and crossing a deep misty jungle canyon, a waterfall in the middle, golden hour sun behind mountains in the background, $STYLE"
PR[e4]="night sky full of stars above the rainforest canopy, glowing yellow fireflies connected by thin light lines like a constellation network, silhouetted palm leaves in the foreground, dark canopy in the middle, milky way in the background, $STYLE"
PR[e5]="a huge bunch of ripe glowing yellow bananas hanging from a banana plant at sunrise with dew drops, large banana leaves very close in the foreground, the bunch in the middle, warm light rays through mist in the background, $STYLE"
MOV=(hero x e1 acercar e2 bajar e3 acercar e4 orbitar e5 alejar)
FZ=(hero x e1 1.1 e2 0.9 e3 1.2 e4 0.9 e5 1.0)
SEED=(hero 117 e1 2201 e2 3302 e3 4403 e4 5504 e5 6605)
for k in hero e1 e2 e3 e4 e5; do
  echo "== imagen $k $(date +%T)"
  $S/imagen.sh $D/raw/$k.png 1344 768 ${SEED[$k]} "${PR[$k]}"
  [[ -f $D/raw/${k}_depth.png ]] || $PY $S/profundidad.py $D/raw/$k.png
done
# hero: imagen fija + profundidad
$PY - <<PYEOF
from PIL import Image
Image.open("$D/raw/hero.png").convert("RGB").resize((1600,914), Image.LANCZOS).save("$P/hero.webp", quality=80)
Image.open("$D/raw/hero_depth.png").convert("L").resize((800,457), Image.BICUBIC).save("$P/hero_depth.png", optimize=True)
PYEOF
for k in e1 e2 e3 e4 e5; do
  echo "== camara $k ${MOV[$k]} $(date +%T)"
  rm -rf $P/$k $P/${k}_movil
  $PY $S/camara.py $D/raw/$k.png $D/raw/${k}_depth.png $P/$k --mov ${MOV[$k]} --fuerza ${FZ[$k]} --cuadros 96 --ancho 1600 --calidad 72
  $PY $S/camara.py $D/raw/$k.png $D/raw/${k}_depth.png $P/${k}_movil --mov ${MOV[$k]} --fuerza ${FZ[$k]} --cuadros 72 --ancho 900 --calidad 72
  mkdir -p $D/previews && mv -f $P/$k/preview.mp4 $D/previews/$k.mp4 2>/dev/null || true
  rm -f $P/${k}_movil/preview.mp4 $P/$k/*.json $P/${k}_movil/*.json 2>/dev/null || true
done
du -sh $P; echo LISTO

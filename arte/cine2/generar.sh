#!/bin/zsh
# Recorrido v2: imágenes locales con FLUX.2 Klein 4B a 1920x1088 (escritorio) y 1088x1920 (celular) + profundidad.
set -e
S=/Users/alfa/.claude/skills/scroll-cine/scripts
PY=~/.cache/mflux-venv/bin/python
D=/Users/alfa/Documents/personal/mongli-mou/arte/cine2/raw
mkdir -p $D
STYLE="ultra detailed, crisp focus, high dynamic range, professional cinematic color grading, emerald green and warm banana-gold palette, volumetric light, shot on ARRI Alexa with 35mm anamorphic lens, award-winning nature photography, no text, no letters, no logos, no people"
typeset -A PR
PR[hero]="cinematic wide shot from a high rainforest branch at blue hour, a single ripe banana glowing warm yellow hanging on a vine in sharp focus in the foreground, giant kapok trees in the middle ground, layers of mist and distant mountain ridges in the background, fireflies, $STYLE"
PR[e1]="dark ancient rainforest interior, thick knotted lianas and heavy old rusted iron chains hanging close to the camera in the foreground, massive moss-covered tree trunks in the middle ground, a single shaft of warm golden light breaking through the mist far in the background, $STYLE"
PR[e2]="close low angle of an ancient carved stone altar in the rainforest with a monkey hand print pressed into soft moss at its center, geometric glyphs carved around it glowing soft banana-yellow light, ferns in the middle ground, overgrown temple ruins and god rays in the background, $STYLE"
PR[e3]="a long rope and wooden plank suspension bridge starting at the bottom of the frame and crossing a deep misty rainforest canyon, a tall waterfall in the middle ground, golden hour sun rays behind layered mountains in the background, $STYLE"
PR[e4]="night sky full of stars and the milky way above the rainforest canopy, glowing golden fireflies connected by thin luminous lines forming a constellation network, silhouetted palm leaves close in the foreground, dark misty canopy in the middle ground, $STYLE"
PR[e5]="a huge bunch of ripe yellow bananas with dew drops hanging from a banana plant at sunrise, large glossy banana leaves very close in the foreground, the bunch sharp in the middle ground, warm god rays through morning mist in the background, $STYLE"
PR[e6]="hidden cave behind a rainforest waterfall glowing with warm golden light from within, wet mossy rocks and hanging roots in the foreground, a curtain of falling water in the middle ground, a calm glowing chamber in the background, $STYLE"
gen() { # salida ancho alto semilla prompt
  [[ -f $1 ]] && return 0
  ~/.cache/mflux-venv/bin/mflux-generate-flux2 --model flux2-klein-4b --quantize 4 --low-ram \
    --width $2 --height $3 --steps 4 --seed $4 --prompt "$5" --output $1 >/dev/null 2>&1
  echo "ok $1 $(date +%T)"
}
[[ -f /Users/alfa/Documents/personal/mongli-mou/arte/cine2/raw/prueba.png && ! -f $D/hero_a.png ]] && cp /Users/alfa/Documents/personal/mongli-mou/arte/cine2/raw/prueba.png $D/hero_a.png
i=0
for k in hero e1 e2 e3 e4 e5 e6; do
  i=$((i+1))
  gen $D/${k}_a.png 1920 1088 $((1000+i*7)) "${PR[$k]}"
  gen $D/${k}_b.png 1920 1088 $((2000+i*13)) "${PR[$k]}"
  gen $D/${k}_m.png 1088 1920 $((3000+i*17)) "vertical composition, ${PR[$k]}"
done
for f in $D/*_[abm].png; do [[ -f ${f%.png}_depth.png ]] || $PY $S/profundidad.py $f >/dev/null 2>&1; done
echo LISTO $(date +%T)

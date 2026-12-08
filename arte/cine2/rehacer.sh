#!/bin/zsh
# Segunda tanda: rehace la piedra (sin pseudo-letras) y el hero vertical.
set -e
R=${0:A:h:h:h}  # raíz del repo (este script vive en arte/<carpeta>/)
S=${SCROLL_CINE_SCRIPTS:-$HOME/.claude/skills/scroll-cine/scripts}
PY=~/.cache/mflux-venv/bin/python
D=$R/arte/cine2/raw
STYLE="ultra detailed, crisp focus, high dynamic range, professional cinematic color grading, emerald green and warm banana-gold palette, volumetric light, shot on ARRI Alexa with 35mm anamorphic lens, award-winning nature photography, no text, no letters, no writing, no inscriptions, no logos, no people"
E2="low angle close-up of an ancient round stone disc lying on the rainforest floor, at its center a clear deep monkey hand print with five fingers pressed into soft green moss, the stone rim decorated only with abstract geometric spiral and step-fret patterns inlaid with glowing banana-gold light, ferns in the middle ground, overgrown temple ruins and god rays in the background, $STYLE"
HERO="vertical composition, cinematic shot from a high rainforest branch at blue hour, one single ripe banana, one fruit only, glowing warm yellow, hanging alone from a thin vine in sharp focus in the center of the frame, giant kapok trees in the middle ground, layers of mist and distant mountain ridges in the background, fireflies, $STYLE"
gen() { [[ -f $1 ]] && return 0
  ~/.cache/mflux-venv/bin/mflux-generate-flux2 --model flux2-klein-4b --quantize 4 --low-ram --width $2 --height $3 --steps 4 --seed $4 --prompt "$5" --output $1 >/dev/null 2>&1
  echo "ok $1 $(date +%T)"; }
gen $D/e2_c.png 1920 1088 4101 "$E2"
gen $D/e2_d.png 1920 1088 4202 "$E2"
gen $D/e2_m2.png 1088 1920 4303 "vertical composition, $E2"
gen $D/hero_m2.png 1088 1920 4404 "$HERO"
gen $D/hero_m3.png 1088 1920 4505 "$HERO"
echo LISTO2 $(date +%T)

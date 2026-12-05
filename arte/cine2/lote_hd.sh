#!/bin/zsh
# Pasada de nitidez a 2560 px de las tomas elegidas + mapas de profundidad sobre la versión final.
cd /Users/alfa/Documents/personal/mongli-mou/arte/cine2
S=/Users/alfa/.claude/skills/scroll-cine/scripts
PY=~/.cache/mflux-venv/bin/python
typeset -A H=( hero hero_b e1 e1_b e2 e2_d e3 e3_b e4 e4_b e5 e5_b e6 e6_a )
typeset -A V=( hero hero_m2 e1 e1_m e2 e2_m2 e3 e3_m e4 e4_m e5 e5_m e6 e6_m )
for k in hero e1 e2 e3 e4 e5 e6; do
  ./nitidez.sh raw/${H[$k]}.png hd/$k.png 2560 1456 0.75 777 || [[ -f hd/$k.png ]] || echo "FALLO hd/$k.png"
  ./nitidez.sh raw/${V[$k]}.png hd/${k}_m.png 1456 2560 0.75 777 || [[ -f hd/${k}_m.png ]] || echo "FALLO hd/${k}_m.png"
  rm -f hd/*_lz.png
done
for f in hd/*.png; do [[ $f == *_depth.png ]] && continue; [[ -f ${f%.png}_depth.png ]] || $PY $S/profundidad.py $f >/dev/null 2>&1 || echo "FALLO prof $f"; done
echo LISTO_HD $(date +%T)

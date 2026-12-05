#!/bin/zsh
# Pasada de nitidez: agranda con Lanczos y deja que FLUX.2 (8 bits) redibuje el detalle fino
# sin mover la composición (img2img que arranca tarde: solo los últimos pasos).
# Uso: nitidez.sh <entrada.png> <salida.png> <ancho> <alto> [fuerza] [semilla]
set -e
IN=$1; OUT=$2; W=$3; H=$4; F=${5:-0.75}; SEED=${6:-777}
[[ -f $OUT ]] && exit 0
PY=~/.cache/mflux-venv/bin/python
TMP=${OUT:r}_lz.png
$PY -I -c "import sys;from PIL import Image;Image.open(sys.argv[1]).convert('RGB').resize((int(sys.argv[3]),int(sys.argv[4])),Image.LANCZOS).save(sys.argv[2])" $IN $TMP $W $H
P="same scene, ultra detailed, razor sharp focus, fine natural texture, crisp leaves and stone detail, high dynamic range, professional cinematic color grading, emerald green and warm banana-gold palette, no text, no letters, no logos, no people"
~/.cache/mflux-venv/bin/mflux-generate-flux2 --model flux2-klein-4b --quantize 8 --low-ram --width $W --height $H --steps 8 --seed $SEED --image-path $TMP --image-strength $F --prompt "$P" --output $OUT >/dev/null 2>&1
rm -f $TMP
echo "ok $OUT $(date +%T)"

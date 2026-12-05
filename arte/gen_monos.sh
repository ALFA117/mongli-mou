#!/bin/bash
# Genera las imágenes de marca de Mongli con FLUX.2 Klein local, una a la vez.
OUT=/Users/alfa/Documents/personal/mongli-mou/arte/raw
BIN=~/.cache/mflux-venv/bin/mflux-generate-flux2
STYLE="cute original monkey mascot character, glossy 3D vinyl toy, soft rounded shapes, warm chocolate brown fur, cream colored face and belly, big friendly eyes, banana yellow and deep jungle green accents, soft studio lighting, high detail, centered, full body visible with small margin, simple solid flat magenta background #FF00FF, no text, no logos, no letters"
gen () { # id seed prompt
  [ -f "$OUT/$1-$2.png" ] && return
  $BIN --model flux2-klein-4b --quantize 4 --low-ram --width 1024 --height 1024 --steps 4 --seed $2 \
    --prompt "$3, $STYLE" --output "$OUT/$1-$2.png" >> "$OUT/log.txt" 2>&1
  echo "$(date +%T) listo $1-$2" >> "$OUT/progreso.txt"
}
gen mascota 11 "a monkey waving hello with one hand and holding a ripe banana in the other, wearing a small jungle green hoodie"
gen mascota 23 "a monkey waving hello with one hand and holding a ripe banana in the other, wearing a small jungle green hoodie"
gen dev 7 "a monkey sitting cross-legged typing on a small laptop, wearing headphones, focused and happy"
gen rampa 5 "a monkey carrying a big glowing golden coin across a small wooden rope bridge"
gen escudo 3 "a monkey proudly holding a round shield with a banana emblem, protective guardian pose"
gen dormido 9 "a monkey sleeping curled up on a pile of bananas, peaceful, zzz bubble without letters"
gen bananas 4 "a neat bunch of five shiny ripe bananas tied with a jungle green ribbon, no monkey"
gen cohete 12 "a monkey riding a small banana shaped rocket, joyful, speed lines"
gen dev 31 "a monkey sitting cross-legged typing on a small laptop, wearing headphones, focused and happy"
echo FIN >> "$OUT/progreso.txt"

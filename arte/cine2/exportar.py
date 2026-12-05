"""Exporta las tomas HD a public/cine/v2: WebP de 2560 px (escritorio) y 1456x2560 (celular),
y mapas de profundidad a la mitad de resolución en PNG de 8 bits en gris.
Uso: ~/.cache/mflux-venv/bin/python -I exportar.py"""
from pathlib import Path
from PIL import Image

HD = Path(__file__).resolve().parent / "hd"
OUT = Path(__file__).resolve().parents[2] / "public" / "cine" / "v2"
OUT.mkdir(parents=True, exist_ok=True)
total = 0
for k in ["hero", "e1", "e2", "e3", "e4", "e5", "e6"]:
    for suf in ["", "_m"]:
        im = Image.open(HD / f"{k}{suf}.png").convert("RGB")
        dst = OUT / f"{k}{suf}.webp"
        im.save(dst, "WEBP", quality=84, method=6)
        dep = Image.open(HD / f"{k}{suf}_depth.png").convert("L")
        dep = dep.resize((im.width // 2, im.height // 2), Image.LANCZOS)
        ddst = OUT / f"{k}{suf}_depth.png"
        dep.save(ddst, optimize=True)
        for p in (dst, ddst):
            total += p.stat().st_size
            print(f"{p.name:22s} {Image.open(p).size} {p.stat().st_size // 1024} KB")
print(f"TOTAL {total / 1048576:.1f} MB")

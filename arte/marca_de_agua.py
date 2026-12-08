#!/usr/bin/env python3
"""Marca de agua de las ilustraciones de Mongli (public/brand/mono-*.webp).

Lee los originales sin marca de arte/brand-original/ y escribe en public/brand/ la misma imagen con una
línea discreta abajo: «mongli-mou.vercel.app · Telegram @alfa_edg · @Onii_Diego». En la página casi no se
nota (las imágenes se dibujan a ~200 px), pero queda en cualquier copia descargada.

Uso: python3 arte/marca_de_agua.py   (desde la raíz del repo)
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

RAIZ = Path(__file__).resolve().parent.parent
ORIG = RAIZ / "arte" / "brand-original"
DEST = RAIZ / "public" / "brand"
TEXTO = "mongli-mou.vercel.app · Telegram @alfa_edg · @Onii_Diego"
FUENTE = "/System/Library/Fonts/Helvetica.ttc"


def marcar(src: Path, dst: Path) -> None:
    im = Image.open(src).convert("RGBA")
    w, h = im.size
    tam = max(12, round(w * 0.032))
    fuente = ImageFont.truetype(FUENTE, tam)
    capa = Image.new("RGBA", im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(capa)
    caja = d.textbbox((0, 0), TEXTO, font=fuente)
    while caja[2] - caja[0] > w * 0.94 and tam > 9:
        tam -= 1
        fuente = ImageFont.truetype(FUENTE, tam)
        caja = d.textbbox((0, 0), TEXTO, font=fuente)
    x = (w - (caja[2] - caja[0])) // 2
    y = h - (caja[3] - caja[1]) - round(h * 0.012) - 2
    # Contorno oscuro + texto crema semitransparente: se lee sobre fondo claro y oscuro.
    for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        d.text((x + dx, y + dy), TEXTO, font=fuente, fill=(11, 14, 10, 150))
    d.text((x, y), TEXTO, font=fuente, fill=(250, 247, 238, 200))
    Image.alpha_composite(im, capa).save(dst, "WEBP", quality=90, method=6)


if __name__ == "__main__":
    for src in sorted(ORIG.glob("mono-*.webp")):
        marcar(src, DEST / src.name)
        print("marcada", src.name)

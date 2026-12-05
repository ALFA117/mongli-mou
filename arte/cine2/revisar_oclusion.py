"""Compara la oclusión de títulos y de Mongli con la profundidad vieja (respaldo_v2_q84) y la nueva
(public/cine/v2). Umbraliza cada mapa en el `d` del título y de Mongli, mide qué fracción de la caja
del título cambia y guarda {salida}/ritmo-img-oclusion-{id}.jpg (viejo | nuevo, h arriba y v abajo).
Uso: ~/.cache/mflux-venv/bin/python -I arte/cine2/revisar_oclusion.py <carpeta_salida>
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

BASE = Path(__file__).resolve().parent
VIEJO = BASE / "respaldo_v2_q84"
NUEVO = BASE.parents[1] / "public" / "cine" / "v2"
SAL = Path(sys.argv[1]) if len(sys.argv) > 1 else BASE

# Datos copiados de src/components/cine/escenas.ts (caja del título en pantalla y d de Mongli).
ROT = {
    "hero": (0.5, {"h": (0.5, 0.36, 0.62, 0.26), "v": (0.5, 0.2, 0.86, 0.14)}),
    "e1": (0.5, {"h": (0.5, 0.36, 0.66, 0.26), "v": (0.5, 0.24, 0.86, 0.14)}),
    "e2": (0.28, {"h": (0.5, 0.33, 0.7, 0.24), "v": (0.5, 0.36, 0.88, 0.12)}),
    "e3": (0.13, {"h": (0.55, 0.49, 0.68, 0.26), "v": (0.5, 0.3, 0.86, 0.14)}),
    "e4": (0.2, {"h": (0.5, 0.42, 0.72, 0.28), "v": (0.5, 0.29, 0.86, 0.14)}),
    "e5": (0.4, {"h": (0.18, 0.36, 0.28, 0.3), "v": (0.5, 0.17, 0.62, 0.14)}),
    "e6": (0.12, {"h": (0.5, 0.4, 0.62, 0.26), "v": (0.58, 0.26, 0.68, 0.14)}),
}
D_TIT_V = {"e5": 0.7}
MON = {"hero": {"h": 0.7, "v": 0.62}, "e1": {"h": 0.6, "v": 0.6}, "e5": {"h": 0.5, "v": 0.86}}
VIEW = {"h": (1440, 900), "v": (390, 844)}  # pantallas de referencia (cover)
try:
    F = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 18)
except OSError:
    F = ImageFont.load_default()


def caja_img(box, iw, ih, ori):
    vw, vh = VIEW[ori]
    s = max(vw / iw, vh / ih)
    ox, oy = (iw * s - vw) / 2, (ih * s - vh) / 2
    x, y, w, h = box
    x0, x1 = (x - w / 2) * vw, (x + w / 2) * vw
    y0, y1 = (y - h / 2) * vh, (y + h / 2) * vh
    f = lambda px, o: (px + o) / s
    return [int(f(x0, ox)), int(f(y0, oy)), int(f(x1, ox)), int(f(y1, oy))]


def panel(img, dep, d_t, d_m, box, etiqueta):
    base = np.asarray(img.convert("RGB"), np.float32) * 0.45
    mt = dep > d_t * 255
    out = base.copy()
    out[mt] = out[mt] * 0.4 + np.array([255, 70, 60]) * 0.6
    if d_m is not None:
        mm = dep > d_m * 255
        edge = mm ^ np.roll(mm, 1, 0) | mm ^ np.roll(mm, 1, 1)
        out[edge] = [80, 230, 255]
    im = Image.fromarray(out.clip(0, 255).astype(np.uint8))
    dr = ImageDraw.Draw(im)
    dr.rectangle(box, outline=(255, 230, 120), width=2)
    dr.text((8, 6), etiqueta, fill=(255, 255, 255), font=F)
    return im


def main():
    filas = []
    for iid, (d, cajas) in ROT.items():
        paneles = []
        for ori, suf in (("h", ""), ("v", "_m")):
            viejo = np.asarray(Image.open(VIEJO / f"{iid}{suf}_depth.png").convert("L"), np.float32)
            nuevo = np.asarray(Image.open(NUEVO / f"{iid}{suf}_depth.png").convert("L"), np.float32)
            ih, iw = viejo.shape
            img = Image.open(NUEVO / f"{iid}{suf}.webp").resize((iw, ih), Image.LANCZOS)
            d_t = D_TIT_V.get(iid, d) if ori == "v" else d
            d_m = MON.get(iid, {}).get(ori)
            b = caja_img(cajas[ori], iw, ih, ori)
            b = [max(0, b[0]), max(0, b[1]), min(iw, b[2]), min(ih, b[3])]
            sl = (slice(b[1], b[3]), slice(b[0], b[2]))
            cambio = float(np.mean((viejo[sl] > d_t * 255) != (nuevo[sl] > d_t * 255)))
            glob = float(np.mean((viejo > d_t * 255) != (nuevo > d_t * 255)))
            cm = None
            if d_m is not None:
                cm = float(np.mean((viejo > d_m * 255) != (nuevo > d_m * 255)))
            filas.append((iid + suf, d_t, cambio, glob, d_m, cm))
            paneles.append((panel(img, viejo, d_t, d_m, b, f"{iid}{suf} VIEJA  d={d_t}"),
                            panel(img, nuevo, d_t, d_m, b, f"{iid}{suf} NUEVA  caja {cambio * 100:.1f}%")))
        # lienzo: h arriba (viejo|nuevo), v abajo escalado a la misma altura
        h_old, h_new = paneles[0]
        v_old, v_new = paneles[1]
        esc = h_old.height / v_old.height * 1.4
        v_old = v_old.resize((int(v_old.width * esc), int(v_old.height * esc)), Image.LANCZOS)
        v_new = v_new.resize(v_old.size, Image.LANCZOS)
        W = max(h_old.width * 2, v_old.width * 2) + 6
        H = h_old.height + v_old.height + 6
        lienzo = Image.new("RGB", (W, H), (20, 20, 20))
        lienzo.paste(h_old, (0, 0)); lienzo.paste(h_new, (h_old.width + 6, 0))
        lienzo.paste(v_old, (0, h_old.height + 6)); lienzo.paste(v_new, (v_old.width + 6, h_old.height + 6))
        dst = SAL / f"ritmo-img-oclusion-{iid}.jpg"
        lienzo.save(dst, quality=88)
    print(f"{'id':8s} {'d tít':>5s} {'caja':>6s} {'imagen':>7s} {'d Mon':>5s} {'Mongli':>7s}")
    for iid, d_t, c, g, d_m, cm in filas:
        mon = f"{d_m:5.2f} {cm * 100:6.1f}%" if d_m is not None else "    —       —"
        marca = "  <-- >3%" if c > 0.03 else ""
        print(f"{iid:8s} {d_t:5.2f} {c * 100:5.1f}% {g * 100:6.1f}% {mon}{marca}")


if __name__ == "__main__":
    main()
